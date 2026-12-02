# AURA — Feature Status Tracker

Allowed statuses:
`Not started` | `In development` | `Implemented` | `Integration pending` | `Testing` | `Verified` | `Blocked`

| Step | Feature | Status | Notes |
|---|---|---|---|
| 0 | Project Inspection & Planning Documentation | Verified | Workspace inspected; architecture, DB, API, event, plan, and test docs created |
| 1 | Common Data Model (20 Entities, Migrations, Seed) | Verified | All 20 Prisma models migrated, seeded, and verified via DB & API acceptance tests |
| 2 | Backend Foundation (Auth, RBAC, 10 Services, WS, Docs) | Verified | Express `/api/v1`, JWT/RBAC, Zod validation, Multer uploads, WS hub, and all 10 domain services verified |
| 3 | Frontend Foundation (Shell, Auth, 3 Role Portals) | Verified | React/Vite SPA with JWT auth, role-based route guards, and Citizen/Command/Field portals verified in browser |
| 4 | Citizen Reporting -> Backend -> DB -> Command Centre | Verified | Multipart reporting, tracking code, DB persistence, and live Command Centre delivery verified |
| 5 | Incident Verification & State Machine | Verified | Strict state machine transitions, role validation, StatusHistory, and AuditLog verified |
| 6 | AI Incident Understanding (Python Service Integration) | Verified | FastAPI `/ai/v1/analyze` integrated with graceful fallback and separate `IncidentAnalysis` storage |
| 7 | Duplicate & Related Incident Detection | Verified | Multi-factor duplicate scoring (spatial, temporal, TF-IDF text, category, shared infra) + operator review |
| 8 | Dynamic Event Graph | Verified | `EventGraphNode`/`EventGraphEdge` sync on verified incidents, relations, and road closures + chain inspection |
| 9 | Risk & Cascade Analysis Engine | Verified | Graph-driven cascade scoring with explicit `isInferred` flags, evidence chains, and notifications |
| 10 | Road Network & Routing Engine (BFS/DFS/Dijkstra/A*) | Verified | BFS, DFS, Dijkstra, A*, alternative routes, and dynamic recalculation on road closure verified |
| 11 | Emergency Resource Allocation & Dispatch Approval | Verified | Capability + routed ETA ranking, human-approved dispatch, and Field Response receipt verified |
| 12 | Disaster Simulation Sandbox | Verified | Isolated snapshot simulation reusing graph/routing/allocation logic without altering live tables |
| 13 | Offline-First Reporting & Idempotent Sync | Verified | Local offline queue, idempotency keys, payload-hash conflict detection, and batch sync verified |
| 14 | Command Centre Full Integration | Verified | All operational panels connected to live backend APIs & WebSocket updates (browser verified) |
| 15 | Field Response Full Integration | Verified | Approved assignments, routes, field actions, and road observation pipeline verified |
| 16 | End-to-End Flood Scenario & Failure Tests | Verified | 18-step Flood E2E test + failure resilience tests + live multi-role browser check passed |
