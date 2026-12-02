# AURA — Testing Strategy

## 1. Testing Pyramid

1. **Unit Tests (`backend/tests/unit`, `ai-service/tests`)**:
   - Incident state machine transitions (valid, invalid, unauthorized role rejections)
   - Graph algorithms: BFS, DFS, Dijkstra, A*, alternative path finder, dynamic edge weight updates
   - Risk score calculation & cascade traversal
   - Resource allocation ranking & capability filtering
   - AI classification, entity extraction, uncertainty thresholds, and duplicate scoring
2. **Database & Service Integration Tests (`backend/tests/integration`)**:
   - Isolated SQLite test database per test suite with `PRAGMA foreign_keys = ON`
   - CRUD + FK integrity across all 20 models
   - Transaction & idempotency verification (`SyncRecord` + `Idempotency-Key`)
   - Simulation isolation check (confirm zero mutation of live operational tables)
3. **API & RBAC Contract Tests**:
   - Verify every endpoint rejects unauthenticated (401) and unauthorized role (403) requests
   - Verify validation errors (400) on malformed coordinates, invalid transitions, missing fields
4. **Full End-to-End Integration Scenario (Step 16)**:
   - Execute the complete 18-step **Flooding Near a Major Road** scenario from citizen submission through AI triage, duplicate check, operator verification, event graph update, cascade risk alert, road closure, route recalculation, resource recommendation & approval, field team acceptance & progress updates, resolution, and full audit trail verification.
5. **Failure & Resilience Tests (Step 16)**:
   - AI service unavailable -> incident preserved, flagged for manual review
   - Database connection error -> graceful 503 error response without unhandled crash
   - No suitable resource available -> explicit shortage status, zero crash
   - No alternative route exists -> explicit `NO_ROUTE_FOUND`, assignment flagged
   - Conflicting incident reports -> preserved independently, flagged for operator review
   - Offline citizen/field device -> local queue + idempotent sync upon reconnect
   - Duplicate API submission -> idempotency key returns original record without duplication

## 2. Verification Gate Rule

A feature is marked **Verified** in `FEATURE_STATUS.md` only after automated tests (and, for UI steps, live frontend-to-backend checks) pass after the final edit without skipped assertions.
