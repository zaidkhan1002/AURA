# AURA — System Architecture

## 1. High-Level Architecture

AURA is organized into three cooperating runtime tiers backed by a unified relational database and an event-driven domain pipeline:

```text
+-----------------------------------------------------------------------------+
|                        FRONTEND TIER (React + Vite + TS)                    |
|  [Citizen App]            [Command Centre]             [Field Response App] |
|  - Report & Attach        - Verification & AI Triage   - Assigned Tasks     |
|  - Offline Sync Queue     - Event Graph & Risk Alerts  - Route & Navigation |
|  - Tracking Timeline      - Road Closures & Routing    - Progress & Field   |
|                           - Resource Dispatch & Sim      Condition Reports  |
+----------------------+------------------------------+-----------------------+
                       | REST (/api/v1) + WebSocket (/ws)
                       v
+-----------------------------------------------------------------------------+
|                 BACKEND TIER (Node.js + TypeScript + Express)               |
|                                                                             |
|  Auth / RBAC / Validation / Idempotency / Centralized Error & Audit         |
|                                                                             |
|  Services:                                                                  |
|   UserService | IncidentService | NotificationService | SynchronizationSvc  |
|   ResourceService | AssignmentService | RoadNetworkService                  |
|   EventGraphService | RiskService | SimulationService                       |
|                                                                             |
|  DomainEventBus  --->  Downstream Engines (Graph -> Risk -> Routing -> Alloc)|
|                  --->  WebSocket Hub (Real-time UI Push)                    |
+----------------------+------------------------------+-----------------------+
                       |                              | HTTP REST (/ai/v1)
                       v                              v
+----------------------------------+   +--------------------------------------+
|   SHARED DATABASE (SQLite/PG)    |   |  AI SERVICE (Python + FastAPI)       |
|   20 Core Models + Migrations    |   |  - Incident Classifier & Extractor   |
|   Strict Foreign Keys & Audit    |   |  - Uncertainty & Verification Flag   |
+----------------------------------+   |  - Duplicate & Related Detector      |
                                       +--------------------------------------+
```

---

## 2. Role-Based Access Boundaries

| Role | Permitted Interfaces | Core Capabilities |
|---|---|---|
| `CITIZEN` | Citizen App | Submit incident reports (online/offline), upload attachments, view own submitted reports & public tracking status |
| `OPERATOR` | Command Centre | Review reports, run/inspect AI analysis, verify/reject/reopen incidents, confirm duplicate relations, update road closures, run risk & simulation scenarios |
| `DISPATCHER` | Command Centre | Review resource recommendations, approve/reject assignments, monitor active field teams & route recalculations |
| `FIELD_RESPONDER` | Field Response App | View approved assignments & routes, accept/reject tasks, submit progress updates, report field road/incident observations, toggle resource availability |
| `ADMIN` | All Interfaces | User management, full audit inspection, seed/system administration |

---

## 3. Architectural Guarantees

1. **No Business Logic in Controllers or Frontend**: Route handlers perform request parsing/validation and delegate immediately to services. Frontend components render backend-computed scores, routes, and graph chains.
2. **State Machine Enforcement**: `IncidentService` enforces allowed state transitions (`SUBMITTED -> UNDER_VERIFICATION -> VERIFIED -> ASSIGNED -> IN_PROGRESS -> RESOLVED`, plus `REJECTED` and `REOPENED` paths) with role validation, `StatusHistory`, and `AuditLog`.
3. **Graceful Degradation**:
   - If the Python AI service is unreachable, incidents are still persisted and queued/flagged `AI_UNAVAILABLE` for manual operator review.
   - If no alternative route exists, routing returns an explicit `NO_ROUTE_FOUND` assessment rather than crashing or fabricating a path.
   - If no suitable resource is available, allocation returns an explicit shortage recommendation.
4. **Isolated Simulation**: `SimulationService` snapshots current operational state into `SimulationScenario` + in-memory graph/network clones and stores outputs in `SimulationResult` without touching live operational tables.
