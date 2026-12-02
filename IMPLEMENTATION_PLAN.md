# AURA — Implementation Plan

## Execution Methodology

Each step follows the mandatory 14-point execution loop:
1. Define objective
2. Verify prerequisites
3. Identify input data
4. Define business logic
5. Define database changes
6. Define API contracts
7. Implement backend
8. Implement frontend connection
9. Integrate events & downstream modules
10. Write automated tests
11. Run tests and verify pass
12. Debug and fix issues
13. Update documentation (`API_DOCUMENTATION.md`, `DATABASE_DESIGN.md`, `DEVELOPMENT_LOG.md`)
14. Update `FEATURE_STATUS.md` and `TESTING_RESULTS.md`

---

## Step-by-Step Plan

### Phase 1: Foundation (Steps 1–3)
- **Step 1 — Common Data Model**: Initialize `backend/` with TypeScript + Prisma + SQLite (`PRAGMA foreign_keys = ON`). Define all 20 models with UUID primary keys, timestamps, status, provenance, ownership FKs, migrations, and deterministic seed data (users across all roles, city road intersections & segments, hospitals, shelters, emergency resources).
- **Step 2 — Backend Foundation**: Build Express app with `/api/v1` router, JWT auth, RBAC middleware, Zod validation, Multer file upload storage, centralized error handler, structured logger, Swagger/OpenAPI JSON endpoint, `DomainEventBus`, WebSocket server, and the 10 modular services.
- **Step 3 — Frontend Foundation**: Initialize `frontend/` with React, TypeScript, Vite, Tailwind, typed API client, WebSocket hook, Auth context, and role-gated shells for Citizen App, Command Centre, and Field Response App.

### Phase 2: Core Incident Lifecycle (Steps 4–5)
- **Step 4 — Citizen Reporting**: Build citizen submission form (category, description, GPS/manual coordinates, severity, attachment, timestamp) -> `POST /api/v1/incidents` -> creates `Incident` + `IncidentReport` + `IncidentAttachment` + `StatusHistory` + `AuditLog` -> emits `INCIDENT_CREATED` -> live update in Command Centre.
- **Step 5 — Incident State Machine**: Implement strict transition matrix (`SUBMITTED`, `UNDER_VERIFICATION`, `VERIFIED`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `REJECTED`, `REOPENED`), role checks, history/audit persistence, and Command Centre verification controls.

### Phase 3: AI & Correlation (Steps 6–7)
- **Step 6 — Python AI Service**: Initialize `ai-service/` (FastAPI + scikit-learn). Implement `/ai/v1/analyze` for category classification, infrastructure/hazard keyword extraction, confidence scoring, and uncertainty flag. Integrate `AIServiceClient` in backend with graceful fallback.
- **Step 7 — Duplicate Detection**: Implement `/ai/v1/duplicates` using geographic distance (Haversine), time delta, TF-IDF cosine similarity, category match, and shared nearby infrastructure. Surface candidates in Command Centre; operator confirmation creates `IncidentRelation` and updates the Event Graph.

### Phase 4: Intelligence, Routing & Allocation (Steps 8–11)
- **Step 8 — Event Graph**: Implement `EventGraphService` syncing `Incident`, `RoadSegment`, `Facility`, `Resource` into `EventGraphNode` and `EventGraphEdge` (`AFFECTS`, `BLOCKS`, `CONNECTED_TO`, `LOCATED_NEAR`, `ASSIGNED_TO`, `SERVES`, `REQUIRES_ACCESS_TO`) with graph traversal & interactive UI inspector.
- **Step 9 — Risk & Cascade Engine**: Implement `RiskService` consuming graph events (`GRAPH_UPDATED`, `ROAD_STATUS_CHANGED`, `INCIDENT_VERIFIED`) to traverse impacted nodes, score severity × confidence × criticality, persist `RiskAssessment` + `Notification`, and explicitly label inferred vs confirmed impacts.
- **Step 10 — Road Network & Routing**: Implement `RoadNetworkService` with vertex/edge graph, BFS, DFS, Dijkstra, A*, K-alternative paths, and dynamic weights. Closing a road updates `RoadSegment`, updates `EventGraphEdge`, recalculates affected `Assignment` routes (`RouteCalculation`), and alerts Command Centre.
- **Step 11 — Emergency Resource Allocation**: Implement `AssignmentService` + `ResourceService` scoring available resources by capability match and routed travel time. Operator approval creates `Assignment`, updates `Resource`, notifies Field App, and monitors route changes.

### Phase 5: Simulation, Offline & Full Portal Polish (Steps 12–16)
- **Step 12 — Disaster Simulation**: Implement `SimulationService` cloning operational graph/road/resource state into isolated `SimulationScenario` + `SimulationResult` runs, displaying baseline vs simulated metrics clearly marked as `[SIMULATED]`.
- **Step 13 — Offline-First Sync**: Implement IndexedDB/localStorage pending queues in Citizen and Field portals with local UUIDs, attachment preservation, connectivity detection, idempotency keys (`Idempotency-Key` header + `SyncRecord`), and conflict handling.
- **Step 14 & 15 — Complete Operational Portals**: Wire every Command Centre panel and Field Response workflow end-to-end with zero frontend business-logic duplication.
- **Step 16 — E2E Flood Scenario & Failure Suite**: Run full 18-step flood cascade test and 7 failure-mode tests.
