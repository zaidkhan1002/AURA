# AURA — Database Design

## 1. Conventions

- Every model uses a **UUID string** primary key (`id`), `createdAt`, `updatedAt`, `status` (where applicable), `source` / provenance, and explicit foreign keys.
- **Consistent Incident ID**: `Incident.id` is generated once on creation and referenced across `IncidentReport`, `IncidentAttachment`, `IncidentAnalysis`, `IncidentRelation`, `Assignment`, `StatusHistory`, `EventGraphNode`, `RiskAssessment`, `SyncRecord`, and `AuditLog`.
- Engine: SQLite (with `PRAGMA foreign_keys = ON`) via Prisma ORM for zero-friction local/test execution, schema-compatible with PostgreSQL via `DATABASE_URL`.

---

## 2. Core Data Models (20 Entities)

| # | Model | Purpose & Key Fields | Key Relationships |
|---|---|---|---|
| 1 | `User` | System accounts (`id`, `email`, `passwordHash`, `name`, `role`, `status`, `source`) | Has many `IncidentReport`, `Assignment` (approver/responder), `Notification`, `AuditLog` |
| 2 | `Incident` | Canonical verified/operational incident state (`id`, `trackingCode`, `title`, `category`, `severity`, `status`, `latitude`, `longitude`, `address`, `source`, `createdById`, `verifiedById`) | Central hub linked to reports, attachments, analyses, relations, assignments, history, audit |
| 3 | `IncidentReport` | Immutable original submission (`id`, `incidentId`, `reporterId`, `rawCategory`, `rawDescription`, `rawSeverity`, `latitude`, `longitude`, `reportedAt`, `source`, `clientLocalId`, `idempotencyKey`) | Belongs to `Incident`, `User` |
| 4 | `IncidentAttachment` | Uploaded evidence files (`id`, `incidentId`, `reportId`, `uploadedById`, `fileName`, `mimeType`, `sizeBytes`, `storagePath`, `checksum`, `status`, `source`) | Belongs to `Incident`, `IncidentReport` |
| 5 | `IncidentAnalysis` | Python AI output (`id`, `incidentId`, `predictedCategory`, `predictedSeverity`, `confidence`, `needsHumanVerification`, `extractedEntitiesJson`, `summary`, `modelVersion`, `status`, `source`) | Belongs to `Incident` |
| 6 | `IncidentRelation` | Confirmed/suggested links (`id`, `sourceIncidentId`, `targetIncidentId`, `relationType`, `similarityScore`, `reason`, `reviewStatus`, `reviewedById`, `source`) | Self-referential many-to-many on `Incident` |
| 7 | `RoadSegment` | Road graph edge (`id`, `code`, `name`, `fromNodeCode`, `toNodeCode`, `fromLat`, `fromLng`, `toLat`, `toLng`, `distanceKm`, `baseTravelMinutes`, `trafficFactor`, `condition`, `accessibility`, `closureStatus`, `status`, `source`, `updatedById`) | Referenced by `EventGraphNode`, `RouteCalculation` |
| 8 | `Facility` | Critical infrastructure (`id`, `code`, `name`, `facilityType` [HOSPITAL/SHELTER/CIVIC/INFRASTRUCTURE], `latitude`, `longitude`, `capacity`, `status`, `source`) | Referenced by `EventGraphNode`, `RiskAssessment` |
| 9 | `Resource` | Emergency units (`id`, `code`, `name`, `resourceType`, `capabilitiesJson`, `status` [AVAILABLE/RESERVED/DISPATCHED/OFFLINE], `latitude`, `longitude`, `assignedTeamUserId`, `facilityId`, `source`) | Linked to `Facility`, `User`, `Assignment` |
| 10 | `Assignment` | Dispatch task (`id`, `incidentId`, `resourceId`, `responderId`, `approvedById`, `routeCalculationId`, `status` [RECOMMENDED/APPROVED/REJECTED/ACCEPTED/EN_ROUTE/ON_SITE/COMPLETED/CANCELLED], `priorityScore`, `estimatedArrivalMinutes`, `notes`, `source`) | Links `Incident`, `Resource`, `User`, `RouteCalculation` |
| 11 | `EventGraphNode` | Dynamic graph vertex (`id`, `nodeKey`, `nodeType` [INCIDENT/ROAD/HOSPITAL/SHELTER/RESOURCE/INFRASTRUCTURE/CIVIC], `entityId`, `label`, `status`, `metadataJson`, `source`) | Connects via `EventGraphEdge` |
| 12 | `EventGraphEdge` | Dynamic graph edge (`id`, `fromNodeId`, `toNodeId`, `edgeType` [AFFECTS/BLOCKS/CONNECTED_TO/LOCATED_NEAR/ASSIGNED_TO/SERVES/REQUIRES_ACCESS_TO], `weight`, `confidence`, `status`, `evidence`, `source`) | Links two `EventGraphNode`s |
| 13 | `RiskAssessment` | Cascade impact record (`id`, `triggerEventType`, `triggerEntityId`, `incidentId`, `targetNodeId`, `targetEntityType`, `targetEntityId`, `riskScore`, `confidence`, `isInferred`, `reason`, `evidenceJson`, `recommendedAction`, `status`, `source`) | Links `Incident`, `EventGraphNode` |
| 14 | `RouteCalculation` | Computed path & metrics (`id`, `algorithm` [BFS/DFS/DIJKSTRA/ASTAR], `originLat`, `originLng`, `destLat`, `destLng`, `startNodeCode`, `endNodeCode`, `pathNodesJson`, `segmentIdsJson`, `totalDistanceKm`, `estimatedMinutes`, `isEstimated`, `isAlternative`, `status`, `assignmentId`, `source`) | Linked to `Assignment` |
| 15 | `Notification` | Targeted alerts (`id`, `recipientUserId`, `recipientRole`, `incidentId`, `type`, `severity`, `title`, `message`, `payloadJson`, `status` [UNREAD/READ/ACKNOWLEDGED], `source`) | Belongs to `User` / `Incident` |
| 16 | `StatusHistory` | Immutable state transition log (`id`, `entityType`, `entityId`, `incidentId`, `fromStatus`, `toStatus`, `changedById`, `reason`, `source`) | Belongs to `Incident`, `User` |
| 17 | `SimulationScenario` | Isolated what-if config (`id`, `name`, `description`, `createdById`, `baselineSnapshotJson`, `hypotheticalEventsJson`, `status`, `source`) | Has many `SimulationResult` |
| 18 | `SimulationResult` | Simulated outputs (`id`, `scenarioId`, `isSimulated`, `affectedEntitiesJson`, `routeChangesJson`, `resourceShortagesJson`, `baselineMetricsJson`, `simulatedMetricsJson`, `summary`, `status`, `source`) | Belongs to `SimulationScenario` |
| 19 | `SyncRecord` | Offline idempotency & sync log (`id`, `idempotencyKey`, `clientLocalId`, `userId`, `entityType`, `serverEntityId`, `payloadHash`, `status` [PENDING/SYNCED/CONFLICT/FAILED], `conflictDetails`, `source`) | Links client local ID to server entity |
| 20 | `AuditLog` | Compliance & trace log (`id`, `actorId`, `actorRole`, `action`, `entityType`, `entityId`, `incidentId`, `beforeJson`, `afterJson`, `ipAddress`, `status`, `source`) | Belongs to `User` / `Incident` |
