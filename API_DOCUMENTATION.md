# AURA — API Documentation

All backend endpoints are versioned under `/api/v1` and return JSON envelopes:
- Success: `{ "success": true, "data": ..., "meta": ... }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

All AI service endpoints are versioned under `/ai/v1`.

---

## 1. Backend REST Endpoints (`/api/v1`)

### Health & Docs
- `GET /api/v1/health` — Backend, DB, and AI-service health check
- `GET /api/v1/docs` — OpenAPI/endpoint specification JSON

### Auth & Users
- `POST /api/v1/auth/register` — Register citizen account
- `POST /api/v1/auth/login` — Authenticate and receive JWT + user profile
- `GET /api/v1/auth/me` — Current authenticated user profile
- `GET /api/v1/users` — List users (`ADMIN` / `OPERATOR`)

### Incidents & Lifecycle
- `POST /api/v1/incidents` — Submit incident report (supports `multipart/form-data` or JSON + `Idempotency-Key`)
- `GET /api/v1/incidents` — List incidents (filtered by role: Citizens see own/public summary; Operators/Dispatchers see full details)
- `GET /api/v1/incidents/:id` — Full incident bundle (incident, original reports, attachments, AI analyses, relations, status history, assignments, risk assessments)
- `PATCH /api/v1/incidents/:id/transition` — Execute validated state machine transition (`SUBMITTED` -> `UNDER_VERIFICATION` -> `VERIFIED` -> `ASSIGNED` -> `IN_PROGRESS` -> `RESOLVED`, plus `REJECTED`, `REOPENED`)
- `GET /api/v1/incidents/:id/duplicates` — Retrieve duplicate candidates for review
- `POST /api/v1/incidents/:id/relations` — Confirm/reject duplicate or related incident link (`OPERATOR`)
- `POST /api/v1/incidents/:id/analyze` — Trigger or re-run Python AI analysis (`OPERATOR`)

### Event Graph & Risk
- `GET /api/v1/graph` — Current dynamic event graph (`nodes`, `edges`)
- `GET /api/v1/graph/entity/:entityId/chain` — Inspect full upstream/downstream relationship chain for an entity
- `GET /api/v1/risks` — List cascade risk assessments & alerts
- `POST /api/v1/risks/evaluate` — Trigger risk evaluation for an incident/node (`OPERATOR`)

### Road Network & Routing
- `GET /api/v1/roads` — List all road segments and current statuses
- `PATCH /api/v1/roads/:id/status` — Update road closure/condition (`OPERATOR` or verified `FIELD_RESPONDER` observation)
- `POST /api/v1/routes/calculate` — Calculate path (`BFS`, `DFS`, `DIJKSTRA`, `ASTAR`, plus alternatives) using live road network state
- `GET /api/v1/routes` — List recent `RouteCalculation` records

### Facilities, Resources & Assignments
- `GET /api/v1/facilities` — List hospitals, shelters, civic infrastructure
- `GET /api/v1/resources` — List emergency resources & availability
- `PATCH /api/v1/resources/:id/status` — Update resource status (`DISPATCHER` / assigned `FIELD_RESPONDER`)
- `POST /api/v1/assignments/recommend/:incidentId` — Generate ranked resource + route recommendations (`OPERATOR` / `DISPATCHER`)
- `GET /api/v1/assignments` — List assignments (filtered for `FIELD_RESPONDER` to own assignments)
- `POST /api/v1/assignments/:id/approve` — Approve recommended assignment (`DISPATCHER` / `OPERATOR`)
- `POST /api/v1/assignments/:id/reject` — Reject recommended assignment (`DISPATCHER` / `OPERATOR`)
- `PATCH /api/v1/assignments/:id/respond` — Field team accepts/rejects/updates progress (`FIELD_RESPONDER`)

### Simulation
- `GET /api/v1/simulations` — List saved scenarios & results
- `POST /api/v1/simulations` — Create scenario snapshot + apply hypothetical events + run isolated graph/risk/routing/allocation comparison (`OPERATOR`)
- `POST /api/v1/simulations/:id/reset` — Reset scenario to baseline

### Notifications, Sync & Audit
- `GET /api/v1/notifications` — List notifications for current user/role
- `PATCH /api/v1/notifications/:id/read` — Mark notification read
- `POST /api/v1/sync/batch` — Synchronize offline-queued citizen/field records idempotently
- `GET /api/v1/audit` — Query audit trail (`OPERATOR` / `DISPATCHER` / `ADMIN`)

### WebSocket (`/ws`)
- Authenticated via `?token=<jwt>`
- Emits typed real-time events: `INCIDENT_CREATED`, `INCIDENT_UPDATED`, `AI_ANALYSIS_COMPLETED`, `GRAPH_UPDATED`, `RISK_ALERT_CREATED`, `ROAD_STATUS_CHANGED`, `ROUTE_RECALCULATED`, `ASSIGNMENT_UPDATED`, `NOTIFICATION_CREATED`.

---

## 2. Python AI Service Endpoints (`/ai/v1`)

- `GET /ai/v1/health` — AI service health check
- `POST /ai/v1/analyze` — Input: `{ incidentId, category, description, severity, latitude, longitude, reportedAt }`; Output: `{ incidentId, predictedCategory, predictedSeverity, confidence, needsHumanVerification, extractedEntities, summary, modelVersion }`
- `POST /ai/v1/duplicates` — Input: `{ targetIncident, candidateIncidents, nearbyInfrastructure }`; Output: `{ incidentId, matches: [{ candidateIncidentId, similarityScore, spatialDistanceKm, timeDeltaMinutes, textSimilarity, categoryMatch, sharedInfrastructure, reason }] }`
