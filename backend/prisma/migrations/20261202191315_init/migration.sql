-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'CITIZEN',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source" TEXT NOT NULL DEFAULT 'SYSTEM',
    "phone" TEXT,
    "unitCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "trackingCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "address" TEXT,
    "source" TEXT NOT NULL DEFAULT 'CITIZEN_APP',
    "createdById" TEXT NOT NULL,
    "verifiedById" TEXT,
    "verifiedAt" DATETIME,
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Incident_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Incident_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IncidentReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "incidentId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "rawCategory" TEXT NOT NULL,
    "rawDescription" TEXT NOT NULL,
    "rawSeverity" TEXT NOT NULL,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "address" TEXT,
    "reportedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "source" TEXT NOT NULL DEFAULT 'CITIZEN_APP',
    "clientLocalId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IncidentReport_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IncidentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IncidentAttachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "incidentId" TEXT NOT NULL,
    "reportId" TEXT,
    "uploadedById" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "checksum" TEXT,
    "status" TEXT NOT NULL DEFAULT 'STORED',
    "source" TEXT NOT NULL DEFAULT 'CITIZEN_APP',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IncidentAttachment_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IncidentAttachment_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "IncidentReport" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IncidentAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IncidentAnalysis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "incidentId" TEXT NOT NULL,
    "predictedCategory" TEXT NOT NULL,
    "predictedSeverity" TEXT NOT NULL,
    "confidence" REAL NOT NULL,
    "needsHumanVerification" BOOLEAN NOT NULL DEFAULT true,
    "extractedEntitiesJson" TEXT NOT NULL DEFAULT '{}',
    "summary" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "source" TEXT NOT NULL DEFAULT 'PYTHON_AI_SERVICE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IncidentAnalysis_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IncidentRelation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceIncidentId" TEXT NOT NULL,
    "targetIncidentId" TEXT NOT NULL,
    "relationType" TEXT NOT NULL,
    "similarityScore" REAL NOT NULL,
    "reason" TEXT NOT NULL,
    "reviewStatus" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source" TEXT NOT NULL DEFAULT 'AI_DUPLICATE_DETECTOR',
    "reviewedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IncidentRelation_sourceIncidentId_fkey" FOREIGN KEY ("sourceIncidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IncidentRelation_targetIncidentId_fkey" FOREIGN KEY ("targetIncidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IncidentRelation_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RoadSegment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fromNodeCode" TEXT NOT NULL,
    "toNodeCode" TEXT NOT NULL,
    "fromLat" REAL NOT NULL,
    "fromLng" REAL NOT NULL,
    "toLat" REAL NOT NULL,
    "toLng" REAL NOT NULL,
    "distanceKm" REAL NOT NULL,
    "baseTravelMinutes" REAL NOT NULL,
    "trafficFactor" REAL NOT NULL DEFAULT 1.0,
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "accessibility" TEXT NOT NULL DEFAULT 'FULL',
    "closureStatus" TEXT NOT NULL DEFAULT 'OPEN',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source" TEXT NOT NULL DEFAULT 'ROAD_NETWORK_REGISTRY',
    "updatedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RoadSegment_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Facility" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "facilityType" TEXT NOT NULL,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "nearestNode" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 100,
    "status" TEXT NOT NULL DEFAULT 'OPERATIONAL',
    "source" TEXT NOT NULL DEFAULT 'FACILITY_REGISTRY',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Resource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "capabilitiesJson" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "nearestNode" TEXT NOT NULL,
    "facilityId" TEXT,
    "assignedTeamUserId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'RESOURCE_REGISTRY',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Resource_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Resource_assignedTeamUserId_fkey" FOREIGN KEY ("assignedTeamUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "incidentId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "responderId" TEXT,
    "approvedById" TEXT,
    "routeCalculationId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RECOMMENDED',
    "priorityScore" REAL NOT NULL DEFAULT 0.0,
    "estimatedArrivalMinutes" REAL,
    "notes" TEXT,
    "source" TEXT NOT NULL DEFAULT 'ALLOCATION_ENGINE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Assignment_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Assignment_responderId_fkey" FOREIGN KEY ("responderId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Assignment_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Assignment_routeCalculationId_fkey" FOREIGN KEY ("routeCalculationId") REFERENCES "RouteCalculation" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EventGraphNode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nodeKey" TEXT NOT NULL,
    "nodeType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "metadataJson" TEXT NOT NULL DEFAULT '{}',
    "source" TEXT NOT NULL DEFAULT 'EVENT_GRAPH_ENGINE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "EventGraphEdge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fromNodeId" TEXT NOT NULL,
    "toNodeId" TEXT NOT NULL,
    "edgeType" TEXT NOT NULL,
    "weight" REAL NOT NULL DEFAULT 1.0,
    "confidence" REAL NOT NULL DEFAULT 1.0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "evidence" TEXT,
    "source" TEXT NOT NULL DEFAULT 'EVENT_GRAPH_ENGINE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventGraphEdge_fromNodeId_fkey" FOREIGN KEY ("fromNodeId") REFERENCES "EventGraphNode" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EventGraphEdge_toNodeId_fkey" FOREIGN KEY ("toNodeId") REFERENCES "EventGraphNode" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RiskAssessment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "triggerEventType" TEXT NOT NULL,
    "triggerEntityId" TEXT NOT NULL,
    "incidentId" TEXT,
    "targetNodeId" TEXT,
    "targetEntityType" TEXT NOT NULL,
    "targetEntityId" TEXT NOT NULL,
    "riskScore" REAL NOT NULL,
    "confidence" REAL NOT NULL,
    "isInferred" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT NOT NULL,
    "evidenceJson" TEXT NOT NULL DEFAULT '[]',
    "recommendedAction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source" TEXT NOT NULL DEFAULT 'RISK_CASCADE_ENGINE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RiskAssessment_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RiskAssessment_targetNodeId_fkey" FOREIGN KEY ("targetNodeId") REFERENCES "EventGraphNode" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RouteCalculation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "algorithm" TEXT NOT NULL,
    "originLat" REAL NOT NULL,
    "originLng" REAL NOT NULL,
    "destLat" REAL NOT NULL,
    "destLng" REAL NOT NULL,
    "startNodeCode" TEXT NOT NULL,
    "endNodeCode" TEXT NOT NULL,
    "pathNodesJson" TEXT NOT NULL DEFAULT '[]',
    "segmentIdsJson" TEXT NOT NULL DEFAULT '[]',
    "totalDistanceKm" REAL NOT NULL,
    "estimatedMinutes" REAL NOT NULL,
    "isEstimated" BOOLEAN NOT NULL DEFAULT true,
    "isAlternative" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'COMPUTED',
    "assignmentId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'ROUTING_ENGINE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RouteCalculation_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recipientUserId" TEXT,
    "recipientRole" TEXT,
    "incidentId" TEXT,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'UNREAD',
    "source" TEXT NOT NULL DEFAULT 'NOTIFICATION_SERVICE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Notification_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StatusHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "incidentId" TEXT,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECORDED',
    "changedById" TEXT,
    "reason" TEXT,
    "source" TEXT NOT NULL DEFAULT 'STATE_MACHINE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StatusHistory_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StatusHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SimulationScenario" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "baselineSnapshotJson" TEXT NOT NULL DEFAULT '{}',
    "hypotheticalEventsJson" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'READY',
    "source" TEXT NOT NULL DEFAULT 'SIMULATION_SANDBOX',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SimulationScenario_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SimulationResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "scenarioId" TEXT NOT NULL,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "affectedEntitiesJson" TEXT NOT NULL DEFAULT '[]',
    "routeChangesJson" TEXT NOT NULL DEFAULT '[]',
    "resourceShortagesJson" TEXT NOT NULL DEFAULT '[]',
    "baselineMetricsJson" TEXT NOT NULL DEFAULT '{}',
    "simulatedMetricsJson" TEXT NOT NULL DEFAULT '{}',
    "summary" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "source" TEXT NOT NULL DEFAULT 'SIMULATION_SANDBOX',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SimulationResult_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "SimulationScenario" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "idempotencyKey" TEXT NOT NULL,
    "clientLocalId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "serverEntityId" TEXT,
    "payloadHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "conflictDetails" TEXT,
    "source" TEXT NOT NULL DEFAULT 'OFFLINE_SYNC',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "incidentId" TEXT,
    "beforeJson" TEXT,
    "afterJson" TEXT,
    "ipAddress" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RECORDED',
    "source" TEXT NOT NULL DEFAULT 'AUDIT_LOGGER',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Incident_trackingCode_key" ON "Incident"("trackingCode");

-- CreateIndex
CREATE INDEX "Incident_status_idx" ON "Incident"("status");

-- CreateIndex
CREATE INDEX "Incident_category_idx" ON "Incident"("category");

-- CreateIndex
CREATE INDEX "Incident_createdById_idx" ON "Incident"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "IncidentReport_idempotencyKey_key" ON "IncidentReport"("idempotencyKey");

-- CreateIndex
CREATE INDEX "IncidentReport_incidentId_idx" ON "IncidentReport"("incidentId");

-- CreateIndex
CREATE INDEX "IncidentReport_reporterId_idx" ON "IncidentReport"("reporterId");

-- CreateIndex
CREATE INDEX "IncidentAttachment_incidentId_idx" ON "IncidentAttachment"("incidentId");

-- CreateIndex
CREATE INDEX "IncidentAnalysis_incidentId_idx" ON "IncidentAnalysis"("incidentId");

-- CreateIndex
CREATE INDEX "IncidentRelation_sourceIncidentId_idx" ON "IncidentRelation"("sourceIncidentId");

-- CreateIndex
CREATE INDEX "IncidentRelation_targetIncidentId_idx" ON "IncidentRelation"("targetIncidentId");

-- CreateIndex
CREATE UNIQUE INDEX "IncidentRelation_sourceIncidentId_targetIncidentId_relationType_key" ON "IncidentRelation"("sourceIncidentId", "targetIncidentId", "relationType");

-- CreateIndex
CREATE UNIQUE INDEX "RoadSegment_code_key" ON "RoadSegment"("code");

-- CreateIndex
CREATE INDEX "RoadSegment_closureStatus_idx" ON "RoadSegment"("closureStatus");

-- CreateIndex
CREATE INDEX "RoadSegment_fromNodeCode_toNodeCode_idx" ON "RoadSegment"("fromNodeCode", "toNodeCode");

-- CreateIndex
CREATE UNIQUE INDEX "Facility_code_key" ON "Facility"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Resource_code_key" ON "Resource"("code");

-- CreateIndex
CREATE INDEX "Resource_status_idx" ON "Resource"("status");

-- CreateIndex
CREATE INDEX "Assignment_incidentId_idx" ON "Assignment"("incidentId");

-- CreateIndex
CREATE INDEX "Assignment_status_idx" ON "Assignment"("status");

-- CreateIndex
CREATE INDEX "Assignment_responderId_idx" ON "Assignment"("responderId");

-- CreateIndex
CREATE UNIQUE INDEX "EventGraphNode_nodeKey_key" ON "EventGraphNode"("nodeKey");

-- CreateIndex
CREATE INDEX "EventGraphNode_nodeType_entityId_idx" ON "EventGraphNode"("nodeType", "entityId");

-- CreateIndex
CREATE INDEX "EventGraphEdge_fromNodeId_idx" ON "EventGraphEdge"("fromNodeId");

-- CreateIndex
CREATE INDEX "EventGraphEdge_toNodeId_idx" ON "EventGraphEdge"("toNodeId");

-- CreateIndex
CREATE UNIQUE INDEX "EventGraphEdge_fromNodeId_toNodeId_edgeType_key" ON "EventGraphEdge"("fromNodeId", "toNodeId", "edgeType");

-- CreateIndex
CREATE INDEX "RiskAssessment_incidentId_idx" ON "RiskAssessment"("incidentId");

-- CreateIndex
CREATE INDEX "RiskAssessment_status_idx" ON "RiskAssessment"("status");

-- CreateIndex
CREATE INDEX "RouteCalculation_assignmentId_idx" ON "RouteCalculation"("assignmentId");

-- CreateIndex
CREATE INDEX "Notification_recipientUserId_status_idx" ON "Notification"("recipientUserId", "status");

-- CreateIndex
CREATE INDEX "Notification_recipientRole_status_idx" ON "Notification"("recipientRole", "status");

-- CreateIndex
CREATE INDEX "StatusHistory_entityType_entityId_idx" ON "StatusHistory"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "StatusHistory_incidentId_idx" ON "StatusHistory"("incidentId");

-- CreateIndex
CREATE INDEX "SimulationResult_scenarioId_idx" ON "SimulationResult"("scenarioId");

-- CreateIndex
CREATE UNIQUE INDEX "SyncRecord_idempotencyKey_key" ON "SyncRecord"("idempotencyKey");

-- CreateIndex
CREATE INDEX "SyncRecord_userId_clientLocalId_idx" ON "SyncRecord"("userId", "clientLocalId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_incidentId_idx" ON "AuditLog"("incidentId");
