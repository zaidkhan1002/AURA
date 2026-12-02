from __future__ import annotations

import math
from datetime import datetime
from typing import Any
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2) ** 2
    )
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def parse_iso(ts: str) -> datetime:
    cleaned = ts.replace("Z", "+00:00")
    return datetime.fromisoformat(cleaned)


def detect_duplicates(
    target: dict[str, Any],
    candidates: list[dict[str, Any]],
    nearby_infrastructure: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    if not candidates:
        return []

    target_desc = target["description"]
    cand_descs = [c["description"] for c in candidates]

    vectorizer = TfidfVectorizer(stop_words="english")
    try:
        matrix = vectorizer.fit_transform([target_desc] + cand_descs)
        text_sims = cosine_similarity(matrix[0:1], matrix[1:])[0]
    except ValueError:
        text_sims = [0.0 for _ in candidates]

    target_time = parse_iso(target["reportedAt"])
    target_infra = {
        inf["code"]
        for inf in nearby_infrastructure
        if haversine_km(target["latitude"], target["longitude"], inf["latitude"], inf["longitude"]) <= 1.0
    }

    matches: list[dict[str, Any]] = []
    for idx, cand in enumerate(candidates):
        dist_km = haversine_km(
            target["latitude"], target["longitude"], cand["latitude"], cand["longitude"]
        )
        cand_time = parse_iso(cand["reportedAt"])
        delta_minutes = abs((target_time - cand_time).total_seconds()) / 60.0
        cat_match = target["category"].upper() == cand["category"].upper()
        text_sim = float(text_sims[idx])

        cand_infra = {
            inf["code"]
            for inf in nearby_infrastructure
            if haversine_km(cand["latitude"], cand["longitude"], inf["latitude"], inf["longitude"]) <= 1.0
        }
        shared_infra = sorted(target_infra.intersection(cand_infra))

        # Weighted multi-factor duplicate score
        spatial_score = max(0.0, 1.0 - (dist_km / 2.5))        # 1.0 at 0km -> 0 at 2.5km
        temporal_score = max(0.0, 1.0 - (delta_minutes / 180.0))  # 1.0 at 0m -> 0 at 3h
        category_score = 1.0 if cat_match else 0.0
        infra_score = 1.0 if shared_infra else 0.0

        similarity = (
            0.30 * spatial_score
            + 0.15 * temporal_score
            + 0.30 * text_sim
            + 0.15 * category_score
            + 0.10 * infra_score
        )
        similarity = round(min(0.99, max(0.0, similarity)), 2)

        if similarity >= 0.40:
            reasons: list[str] = [
                f"{dist_km:.2f} km apart",
                f"{int(delta_minutes)} min apart",
                f"text similarity {text_sim:.2f}",
            ]
            if cat_match:
                reasons.append(f"same category ({target['category']})")
            if shared_infra:
                reasons.append(f"shared nearby infrastructure ({', '.join(shared_infra[:3])})")

            matches.append(
                {
                    "candidateIncidentId": cand["incidentId"],
                    "similarityScore": similarity,
                    "spatialDistanceKm": round(dist_km, 2),
                    "timeDeltaMinutes": int(round(delta_minutes)),
                    "textSimilarity": round(text_sim, 2),
                    "categoryMatch": cat_match,
                    "sharedInfrastructure": shared_infra,
                    "reason": "; ".join(reasons),
                }
            )

    matches.sort(key=lambda m: m["similarityScore"], reverse=True)
    return matches
