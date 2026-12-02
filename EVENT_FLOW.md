# AURA — Event Flow Architecture

## End-to-End Operational Event Pipeline

AURA uses an in-process typed `DomainEventBus` synchronized with persistent database writes and a WebSocket broadcaster so that every state change ripples reliably across dependent engines.

```text
[1] Citizen / Field Submits Report (Online or via Sync Batch)
      |
      v
[IncidentService.createIncident]
  - Persists Incident, IncidentReport, IncidentAttachment, StatusHistory, AuditLog
  - Emits: INCIDENT_CREATED
      |
      +---> [WebSocket] -> Command Centre receives new incident immediately
      +---> [AIServiceClient] -> Calls Python /ai/v1/analyze & /ai/v1/duplicates
                |
                v
          Stores IncidentAnalysis + Candidate Relations (same incidentId)
          Emits: AI_ANALYSIS_COMPLETED
                |
                v
          [WebSocket] -> Command Centre shows AI interpretation & duplicate suggestions

[2] Operator Verifies Incident (or Confirms Duplicate Relation)
      |
      v
[IncidentService.transitionIncident(..., "VERIFIED")]
  - Validates state machine & RBAC
  - Updates Incident, appends StatusHistory & AuditLog
  - Emits: INCIDENT_VERIFIED
      |
      v
[EventGraphService]
  - Creates/updates EventGraphNode (Incident) & EventGraphEdges (AFFECTS, LOCATED_NEAR, ...)
  - Emits: GRAPH_UPDATED
      |
      v
[RiskService]
  - Traverses affected graph nodes & infrastructure dependencies
  - Computes explainable RiskAssessments (explicitly marked inferred vs confirmed)
  - Emits: RISK_ALERT_CREATED -> [NotificationService] -> [WebSocket] Command Centre

[3] Operator / Verified Field Observation Closes a Road
      |
      v
[RoadNetworkService.updateRoadStatus(..., "CLOSED")]
  - Updates RoadSegment, AuditLog, StatusHistory
  - Emits: ROAD_STATUS_CHANGED
      |
      +---> [EventGraphService] -> Updates BLOCKS / REDUCES_ACCESS_TO edges -> GRAPH_UPDATED -> [RiskService]
      +---> [RoutingEngine] -> Recalculates active Assignment routes -> RouteCalculation
                |
                v
          Emits: ROUTE_RECALCULATED -> [AssignmentService] -> Alerts Dispatcher if ETA/path impacted

[4] Dispatcher Approves Resource Assignment
      |
      v
[AssignmentService.approveAssignment]
  - Reserves/dispatches Resource, links RouteCalculation, creates Notification
  - Emits: ASSIGNMENT_APPROVED -> [WebSocket] -> Field App receives task + route

[5] Field Team Accepts, Updates Progress, Resolves
      |
      v
[AssignmentService.respondToAssignment] / [IncidentService.transitionIncident]
  - Updates Assignment, Resource availability, Incident status, AuditLog
  - Emits: ASSIGNMENT_UPDATED / INCIDENT_UPDATED -> [WebSocket] -> Command Centre & Citizen App
```
