from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/ai/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "UP"


def test_analyze_flood_road_obstruction():
    res = client.post(
        "/ai/v1/analyze",
        json={
            "incidentId": "inc-123",
            "category": "FLOOD",
            "description": "Severe flooding water rising rapidly across Riverfront Arterial road blocking vehicles near hospital.",
            "severity": "HIGH",
            "latitude": 37.7742,
            "longitude": -122.419,
            "reportedAt": "2026-12-03T00:00:00Z",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["incidentId"] == "inc-123"
    assert data["predictedCategory"] == "FLOOD"
    assert data["extractedEntities"]["roadObstructionLikely"] is True
    assert data["confidence"] > 0.5


def test_analyze_uncertain_short_report_flags_human_verification():
    res = client.post(
        "/ai/v1/analyze",
        json={
            "incidentId": "inc-uncertain",
            "category": "OTHER",
            "description": "Something strange happened.",
            "severity": "LOW",
            "latitude": 37.7742,
            "longitude": -122.419,
            "reportedAt": "2026-12-03T00:00:00Z",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["needsHumanVerification"] is True


def test_duplicate_detection_multifactor():
    res = client.post(
        "/ai/v1/duplicates",
        json={
            "targetIncident": {
                "incidentId": "inc-a",
                "category": "FLOOD",
                "description": "Flooding water blocking Riverfront Arterial Hwy near Central Crossing",
                "latitude": 37.7742,
                "longitude": -122.4192,
                "reportedAt": "2026-12-03T00:10:00Z",
            },
            "candidateIncidents": [
                {
                    "incidentId": "inc-b",
                    "category": "FLOOD",
                    "description": "Deep flood water on Riverfront Arterial Hwy near Central Crossing",
                    "latitude": 37.7743,
                    "longitude": -122.4190,
                    "reportedAt": "2026-12-03T00:05:00Z",
                },
                {
                    "incidentId": "inc-far",
                    "category": "FIRE",
                    "description": "Small brush fire at South Harbor park",
                    "latitude": 37.7670,
                    "longitude": -122.4140,
                    "reportedAt": "2026-12-03T00:00:00Z",
                },
            ],
            "nearbyInfrastructure": [
                {"code": "ROAD_104", "name": "Riverfront Arterial Hwy", "latitude": 37.7745, "longitude": -122.4185}
            ],
        },
    )
    assert res.status_code == 200
    matches = res.json()["matches"]
    assert len(matches) >= 1
    assert matches[0]["candidateIncidentId"] == "inc-b"
    assert matches[0]["similarityScore"] >= 0.7
    assert "ROAD_104" in matches[0]["sharedInfrastructure"]


def test_analyze_accident_and_civic_infrastructure():
    acc = client.post(
        "/ai/v1/analyze",
        json={
            "incidentId": "inc-acc",
            "category": "ACCIDENT",
            "description": "Multi vehicle collision car crash overturned truck blocking highway lane with trapped passengers.",
            "severity": "HIGH",
            "latitude": 37.775,
            "longitude": -122.415,
            "reportedAt": "2026-12-03T00:00:00Z",
        },
    )
    assert acc.status_code == 200
    assert acc.json()["predictedCategory"] == "ACCIDENT"
    assert acc.json()["extractedEntities"]["roadObstructionLikely"] is True

    civic = client.post(
        "/ai/v1/analyze",
        json={
            "incidentId": "inc-civic",
            "category": "CIVIC_INFRASTRUCTURE",
            "description": "Broken water main pipe burst and streetlight failure near civic plaza drainage grate.",
            "severity": "MEDIUM",
            "latitude": 37.781,
            "longitude": -122.420,
            "reportedAt": "2026-12-03T00:00:00Z",
        },
    )
    assert civic.status_code == 200
    assert civic.json()["predictedCategory"] == "CIVIC_INFRASTRUCTURE"
