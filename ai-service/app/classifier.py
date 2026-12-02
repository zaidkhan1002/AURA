from __future__ import annotations

import re
from typing import Any
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

MODEL_VERSION = "aura-nlp-tfidf-v1.0"

CATEGORY_PROTOTYPES: dict[str, list[str]] = {
    "FLOOD": [
        "flooding water rising submerged road river overflow storm drain impassable street",
        "flash flood waterlogged arterial highway drainage blocked deep water vehicles stranded",
        "heavy rain floodwaters blocking access road near hospital bridge",
    ],
    "FIRE": [
        "fire smoke flames burning building warehouse explosion sparks",
        "wildfire brush fire spreading near highway power lines",
    ],
    "ROAD_COLLAPSE": [
        "sinkhole road collapse pavement caved in bridge crack highway damaged",
        "fallen tree debris blocking road lane obstruction traffic halted",
    ],
    "POWER_OUTAGE": [
        "power outage blackout transformer exploded downed power lines electricity out",
        "substation failure dark street traffic lights out",
    ],
    "MEDICAL": [
        "injured people trapped ambulance needed medical emergency casualties",
        "cardiac trauma patient evacuation hospital transport urgent",
    ],
    "LANDSLIDE": [
        "landslide mudslide rocks falling slope collapse blocking mountain road",
        "soil erosion boulders obstructing highway corridor",
    ],
    "ACCIDENT": [
        "traffic accident vehicle collision car crash overturned truck blocking lane injured",
        "multi vehicle pileup highway crash emergency responders needed road blocked",
    ],
    "CIVIC_INFRASTRUCTURE": [
        "broken water main pipe burst sewage leak streetlight failure manhole open civic complaint",
        "damaged sidewalk drainage grate clogged civic infrastructure repair needed",
    ],
}

ROAD_KEYWORDS = {
    "road", "highway", "hwy", "street", "arterial", "corridor", "lane", "bridge",
    "route", "intersection", "blocked", "impassable", "submerged", "obstruction", "closed",
    "crash", "collision", "pileup",
}

HAZARD_TERMS = {
    "flood", "flooding", "water", "fire", "smoke", "flames", "collapse", "sinkhole",
    "landslide", "mudslide", "power", "outage", "transformer", "debris", "trapped", "injured",
    "accident", "crash", "collision", "leak", "burst", "sewage",
}

INFRA_TERMS = {
    "road", "highway", "arterial", "bridge", "hospital", "shelter", "substation",
    "depot", "corridor", "route", "drain", "tunnel", "main", "pipe", "streetlight",
}

URGENCY_TERMS = {
    "critical", "urgent", "trapped", "rising", "rapidly", "stranded", "impassable",
    "emergency", "explosion", "casualties", "severe",
}


class IncidentClassifier:
    def __init__(self) -> None:
        self._labels: list[str] = []
        self._docs: list[str] = []
        for cat, samples in CATEGORY_PROTOTYPES.items():
            for sample in samples:
                self._labels.append(cat)
                self._docs.append(sample)
        self._vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
        self._matrix = self._vectorizer.fit_transform(self._docs)

    def analyze(
        self,
        incident_id: str,
        user_category: str,
        description: str,
        user_severity: str,
    ) -> dict[str, Any]:
        text_lower = description.lower()
        tokens = set(re.findall(r"[a-z0-9_]+", text_lower))

        query_vec = self._vectorizer.transform([text_lower])
        sims = cosine_similarity(query_vec, self._matrix)[0]

        best_by_cat: dict[str, float] = {}
        for idx, score in enumerate(sims):
            cat = self._labels[idx]
            best_by_cat[cat] = max(best_by_cat.get(cat, 0.0), float(score))

        ranked = sorted(best_by_cat.items(), key=lambda x: x[1], reverse=True)
        top_cat, top_sim = ranked[0] if ranked else ("OTHER", 0.0)
        second_sim = ranked[1][1] if len(ranked) > 1 else 0.0

        # Combine semantic prototype similarity with explicit domain cues
        if top_sim < 0.05:
            predicted_category = user_category.upper()
            confidence = 0.42
        else:
            predicted_category = top_cat
            margin = max(0.0, top_sim - second_sim)
            confidence = min(0.96, round(0.55 + top_sim * 0.45 + margin * 0.25, 2))

        hazards = sorted(tokens.intersection(HAZARD_TERMS))
        infra = sorted(tokens.intersection(INFRA_TERMS))
        urgency = sorted(tokens.intersection(URGENCY_TERMS))

        road_obstruction_likely = bool(
            tokens.intersection(ROAD_KEYWORDS)
            and predicted_category in {"FLOOD", "ROAD_COLLAPSE", "LANDSLIDE", "FIRE", "ACCIDENT"}
        )

        # Estimate severity from urgency indicators + category + user input
        if len(urgency) >= 2 or "trapped" in tokens or "casualties" in tokens:
            predicted_severity = "CRITICAL"
        elif len(urgency) == 1 or road_obstruction_likely:
            predicted_severity = "HIGH"
        else:
            predicted_severity = user_severity.upper() if user_severity else "MEDIUM"

        disagreement = predicted_category != user_category.upper()
        too_short = len(description.strip()) < 25
        needs_human_verification = bool(
            confidence < 0.78 or disagreement or too_short
        )

        summary = (
            f"AI classified as {predicted_category} ({predicted_severity}, "
            f"conf={confidence:.2f}). "
            + (
                "Possible road obstruction detected. "
                if road_obstruction_likely
                else ""
            )
            + (
                "Flagged for human verification."
                if needs_human_verification
                else "High confidence match."
            )
        )

        return {
            "incidentId": incident_id,
            "predictedCategory": predicted_category,
            "predictedSeverity": predicted_severity,
            "confidence": confidence,
            "needsHumanVerification": needs_human_verification,
            "extractedEntities": {
                "hazards": hazards,
                "infrastructureMentions": infra,
                "urgencyIndicators": urgency,
                "roadObstructionLikely": road_obstruction_likely,
            },
            "summary": summary,
            "modelVersion": MODEL_VERSION,
        }


classifier = IncidentClassifier()
