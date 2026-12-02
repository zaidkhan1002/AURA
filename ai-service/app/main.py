from __future__ import annotations

from fastapi import FastAPI
from pydantic import BaseModel, Field
from .classifier import classifier
from .duplicate import detect_duplicates

app = FastAPI(
    title="AURA Python AI Service",
    version="1.0.0",
    description="Incident NLP classification, entity extraction, uncertainty estimation, and duplicate detection",
)


class AnalyzeRequest(BaseModel):
    incidentId: str
    category: str
    description: str
    severity: str = "MEDIUM"
    latitude: float
    longitude: float
    reportedAt: str


class DuplicateIncidentInput(BaseModel):
    incidentId: str
    category: str
    description: str
    latitude: float
    longitude: float
    reportedAt: str


class InfrastructureInput(BaseModel):
    code: str
    name: str
    latitude: float
    longitude: float


class DuplicateRequest(BaseModel):
    targetIncident: DuplicateIncidentInput
    candidateIncidents: list[DuplicateIncidentInput] = Field(default_factory=list)
    nearbyInfrastructure: list[InfrastructureInput] = Field(default_factory=list)


@app.get("/ai/v1/health")
def health():
    return {"status": "UP", "service": "aura-ai-service", "version": "1.0.0"}


@app.post("/ai/v1/analyze")
def analyze_incident(payload: AnalyzeRequest):
    return classifier.analyze(
        incident_id=payload.incidentId,
        user_category=payload.category,
        description=payload.description,
        user_severity=payload.severity,
    )


@app.post("/ai/v1/duplicates")
def find_duplicates(payload: DuplicateRequest):
    matches = detect_duplicates(
        target=payload.targetIncident.model_dump(),
        candidates=[c.model_dump() for c in payload.candidateIncidents],
        nearby_infrastructure=[i.model_dump() for i in payload.nearbyInfrastructure],
    )
    return {
        "incidentId": payload.targetIncident.incidentId,
        "matches": matches,
    }
