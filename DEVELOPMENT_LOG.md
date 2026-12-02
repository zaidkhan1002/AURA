# AURA — Development Log

## Session 1 — 2026-12-03

### Completed
- **Step 0 (Project Inspection & Planning)**: Inspected empty greenfield workspace and created all architecture, database, API, event, plan, and test docs.
- **Step 1 (Common Data Model)**: Defined all 20 Prisma models (`User`, `Incident`, `IncidentReport`, `IncidentAttachment`, `IncidentAnalysis`, `IncidentRelation`, `RoadSegment`, `Facility`, `Resource`, `Assignment`, `EventGraphNode`, `EventGraphEdge`, `RiskAssessment`, `RouteCalculation`, `Notification`, `StatusHistory`, `SimulationScenario`, `SimulationResult`, `SyncRecord`, `AuditLog`), applied migration `20261202191315_init`, and built deterministic seed (`backend/prisma/seed.ts`).
- **Step 2 (Backend Foundation)**: Built Express `/api/v1` API, JWT + RBAC middleware, Zod validation, Multer uploads, centralized error handler, `DomainEventBus`, WebSocket `/ws` hub, and all 10 modular domain services + `AuditService` + `AIServiceClient`.
- **Step 3 (Frontend Foundation)**: Built React + TypeScript + Vite + Tailwind SPA with JWT auth, role-based route protection (`CITIZEN` -> `/citizen`, `OPERATOR`/`DISPATCHER` -> `/command`, `FIELD_RESPONDER` -> `/field`), WebSocket live sync hook, and `CityTopologyMap`.
- **Steps 4–5 (Citizen Reporting & Lifecycle State Machine)**: Wired citizen multipart reporting, tracking IDs, strict incident state transitions, `StatusHistory`, and `AuditLog`.
- **Steps 6–7 (Python AI Service & Duplicate Detection)**: Built FastAPI + scikit-learn `ai-service` (`/ai/v1/analyze`, `/ai/v1/duplicates`) with TF-IDF classification, road-obstruction entity extraction, uncertainty flagging, and multi-factor duplicate scoring with operator review.
- **Steps 8–11 (Graph, Cascade Risk, Road Routing, Resource Allocation)**: Connected `DomainEventBus` handlers linking verified incidents and road closures -> `EventGraphService` -> `RiskService` -> `RoadNetworkService` (`BFS`, `DFS`, `Dijkstra`, `A*`, alternatives) -> `AssignmentService` (ranked recommendations, human dispatch approval, active route recalculation).
- **Steps 12–15 (Simulation, Offline Sync, Operational Portals)**: Implemented isolated `SimulationService`, offline localStorage queue + `/api/v1/sync/batch` idempotent sync, unified Command Centre, and Field Response terminal.
- **Step 16 (E2E Flood Scenario & Failure Testing)**: Verified the 18-step flood cascade scenario, failure-mode tests, and live multi-role browser walkthrough.

### APIs Added
- Backend REST (`/api/v1/*`) + WebSocket (`/ws`) as documented in `API_DOCUMENTATION.md`
- Python AI Service (`/ai/v1/health`, `/ai/v1/analyze`, `/ai/v1/duplicates`)

### Database Changes
- Initialized SQLite database (`backend/prisma/dev.db`) via Prisma migration `20261202191315_init` across all 20 models.

- **Milestone 9 / Native Mobile App**: Added data-grounded `AssistantService` (`/api/v1/assistant/query`), `Floyd-Warshall` all-pairs routing matrix (`/api/v1/routes/matrix`), single-origin SPA serving in `backend/src/app.ts`, and Capacitor Android native project (`frontend/android/`) compiling `app-debug.apk`.

### Tested
- `ai-service`: 5/5 pytest tests passed (including `ACCIDENT` and `CIVIC_INFRASTRUCTURE` classification).
- `backend`: 28/28 Vitest tests passed (8 suites) with live Python AI service running on port 8001, covering Flood 18-step E2E, Fire/Accident/Medical/Civic E2E, Public SOS (no registration) + offline SOS sync, JPEG EXIF / MP4 Video / Text auto-location extraction, dynamic traffic load, 50-concurrent-SOS burst load test (1.13s, zero errors), `429` rate limiter, Floyd-Warshall matrix, AURA Assistant, Simulation engine reuse, `AI_UNAVAILABLE` fallback, and `503 DATABASE_UNAVAILABLE` error mapping.
- `frontend` & `android`: `tsc -b && vite build` passed; `npx cap sync android` + `.\gradlew.bat assembleDebug` built `frontend/android/app/build/outputs/apk/debug/app-debug.apk` cleanly.

### Remaining / Next Step
- All Steps 0–16 are implemented and verified. Ready for user evaluation or extension.
