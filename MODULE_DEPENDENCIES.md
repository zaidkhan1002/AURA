# AURA — Module Dependencies & Build Order

## 1. Dependency Graph

```text
[Step 1: Shared Data Models & DB (20 Entities + Migrations + Seed)]
        |
        +------------------------------+
        v                              v
[Step 2: Backend Foundation]     [Step 6: Python AI Service]
  - Config, Auth, RBAC, Errors     (depends on Step 1 schemas & Step 4 reports)
  - 10 Domain Services
  - DomainEventBus + WS Hub
        |
        v
[Step 3: Frontend Foundation]
  - Shell, Auth, API Client, Role Portals
        |
        v
[Step 4: Citizen Reporting -> Backend -> DB -> Command Centre]
        |
        v
[Step 5: Incident Verification & State Machine]
        |
        +------------------------------+
        v                              v
[Step 6: AI Incident Analysis]   [Step 8: Dynamic Event Graph]
        |                              |
        v                              +--------------------+
[Step 7: Duplicate Detection]          |                    |
        |                              v                    v
        +----------------------> [Step 9: Risk & Cascade]  [Step 10: Road Network & Routing]
                                       |                    |
                                       +---------+----------+
                                                 |
                                                 v
                                  [Step 11: Emergency Resource Allocation]
                                                 |
                                                 v
                                  [Step 12: Disaster Simulation Sandbox]
                                                 |
        +----------------------------------------+
        v
[Step 13: Offline-First Reporting & Field Sync]
        |
        +--------------------+
        v                    v
[Step 14: Command Centre]  [Step 15: Field Response App]
        |                    |
        +---------+----------+
                  v
[Step 16: End-to-End Integration & Failure Testing]
```

---

## 2. Strict Build Sequence (1–16)

| Order | Step | Prerequisites | Acceptance Gate |
|---|---|---|---|
| 1 | Common Data Model & DB | Step 0 | Create & retrieve an `Incident` via backend API/DB with all 20 tables migrated & seeded |
| 2 | Backend Foundation | Step 1 | Authenticated users perform permitted ops; unauthorized requests return 401/403 |
| 3 | Frontend Foundation | Step 2 | Users log in and access only their role-permitted portal |
| 4 | Citizen Reporting Pipeline | Steps 2, 3 | Submitted citizen report persists in DB and appears in Command Centre with matching Incident ID |
| 5 | Verification & State Machine | Step 4 | Every state transition is role-checked, validated, recorded in `StatusHistory` & `AuditLog`, and pushed via WS |
| 6 | AI Incident Understanding | Step 5 | Submitted incident triggers Python AI analysis saved to `IncidentAnalysis` under same Incident ID |
| 7 | Duplicate & Related Detection | Step 6 | Candidate matches shown with score/reason; operator confirmation creates `IncidentRelation` & updates graph |
| 8 | Dynamic Event Graph | Steps 5, 7 | Verified incident updates `EventGraphNode`/`EventGraphEdge`; full chain inspectable |
| 9 | Risk & Cascade Analysis | Step 8 | Road closure or verified incident triggers cascade `RiskAssessment` + `Notification` alerts |
| 10 | Road Network & Routing | Steps 8, 9 | BFS, DFS, Dijkstra, A*, alternatives; closing a road updates routes and triggers recalculation |
| 11 | Resource Allocation | Steps 10, 9 | Operator approves ranked recommendation; Field App receives `Assignment`; road closure triggers ETA alert |
| 12 | Disaster Simulation | Steps 8–11 | Simulated flood changes simulated routes/allocations without modifying live records |
| 13 | Offline-First Sync | Steps 4, 11 | Disconnected citizen/field submissions queue locally and sync idempotently on reconnect |
| 14 | Command Centre Integration | Steps 4–13 | Unified operational dashboard displays live synchronized state across all engines |
| 15 | Field Response Integration | Steps 11, 13 | Field teams receive assignments, accept/reject, update progress, and submit field road observations |
| 16 | E2E & Failure Testing | Steps 1–15 | Complete 18-step flood scenario + 7 failure scenarios pass automated & live verification |
