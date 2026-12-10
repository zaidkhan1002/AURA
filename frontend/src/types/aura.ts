export type UserRole = 'CITIZEN' | 'OPERATOR' | 'DISPATCHER' | 'FIELD_RESPONDER' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone?: string | null;
  unitCode?: string | null;
}

export type IncidentStatus =
  | 'SUBMITTED'
  | 'UNDER_VERIFICATION'
  | 'VERIFIED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'REJECTED'
  | 'REOPENED';

export interface IncidentReportRecord {
  id: string;
  incidentId: string;
  rawCategory: string;
  rawDescription: string;
  rawSeverity: string;
  latitude: number;
  longitude: number;
  address?: string | null;
  reportedAt: string;
  source: string;
  clientLocalId?: string | null;
}

export interface IncidentAnalysisRecord {
  id: string;
  incidentId: string;
  predictedCategory: string;
  predictedSeverity: string;
  confidence: number;
  needsHumanVerification: boolean;
  extractedEntitiesJson: string;
  summary: string;
  modelVersion: string;
  status: string;
  source: string;
  createdAt: string;
}

export interface IncidentAttachmentRecord {
  id: string;
  incidentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  checksum?: string | null;
  createdAt: string;
}

export interface StatusHistoryRecord {
  id: string;
  entityType: string;
  entityId: string;
  incidentId?: string | null;
  fromStatus?: string | null;
  toStatus: string;
  reason?: string | null;
  source: string;
  createdAt: string;
  changedBy?: { id: string; name: string; role: string } | null;
}

export interface IncidentRelationRecord {
  id: string;
  sourceIncidentId: string;
  targetIncidentId: string;
  relationType: string;
  similarityScore: number;
  reason: string;
  reviewStatus: string;
  source: string;
  sourceIncident?: { id: string; trackingCode: string; title: string; category: string; description?: string; status: string };
  targetIncident?: { id: string; trackingCode: string; title: string; category: string; description?: string; status: string };
}

export interface IncidentRecord {
  id: string;
  trackingCode: string;
  title: string;
  category: string;
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: IncidentStatus;
  latitude: number;
  longitude: number;
  address?: string | null;
  source: string;
  createdById: string;
  verifiedById?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: { id: string; name: string; email: string; role: string };
  verifiedBy?: { id: string; name: string; role: string } | null;
  reports?: IncidentReportRecord[];
  attachments?: IncidentAttachmentRecord[];
  analyses?: IncidentAnalysisRecord[];
  sourceRelations?: IncidentRelationRecord[];
  targetRelations?: IncidentRelationRecord[];
  statusHistory?: StatusHistoryRecord[];
  assignments?: AssignmentRecord[];
  riskAssessments?: RiskAssessmentRecord[];
}

export interface RoadSegmentRecord {
  id: string;
  code: string;
  name: string;
  fromNodeCode: string;
  toNodeCode: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  distanceKm: number;
  baseTravelMinutes: number;
  trafficFactor: number;
  condition: 'GOOD' | 'FLOODED' | 'DAMAGED' | 'OBSTRUCTED';
  accessibility: 'FULL' | 'RESTRICTED' | 'EMERGENCY_ONLY' | 'BLOCKED';
  closureStatus: 'OPEN' | 'PARTIAL' | 'CLOSED';
  source: string;
  updatedAt: string;
}

export interface FacilityRecord {
  id: string;
  code: string;
  name: string;
  facilityType: string;
  latitude: number;
  longitude: number;
  nearestNode: string;
  capacity: number;
  status: string;
  distanceKm?: number;
}

export interface HelplineRecord {
  id: string;
  number: string;
  label: string;
  category: string;
}

export interface StorageDiagnostics {
  engine: string;
  location: string;
  isDockerPostgres: boolean;
  uploadDir: string;
  aiServiceUrl: string;
  redisConfigured: boolean;
  counts: {
    users: number;
    incidents: number;
    reports: number;
    attachments: number;
    roads: number;
    facilities: number;
    resources: number;
    assignments: number;
    auditLogs: number;
  };
}

export interface ResourceRecord {
  id: string;
  code: string;
  name: string;
  resourceType: string;
  capabilitiesJson: string;
  status: 'AVAILABLE' | 'RESERVED' | 'DISPATCHED' | 'OFFLINE';
  latitude: number;
  longitude: number;
  nearestNode: string;
  facility?: FacilityRecord | null;
  assignedTeamUser?: { id: string; name: string; email: string; unitCode?: string | null } | null;
}

export interface RouteCalculationRecord {
  id: string;
  algorithm: 'BFS' | 'DFS' | 'DIJKSTRA' | 'ASTAR';
  startNodeCode: string;
  endNodeCode: string;
  pathNodesJson: string;
  segmentIdsJson: string;
  totalDistanceKm: number;
  estimatedMinutes: number;
  isEstimated: boolean;
  isAlternative: boolean;
  status: string;
  createdAt: string;
}

export interface AssignmentRecord {
  id: string;
  incidentId: string;
  resourceId: string;
  responderId?: string | null;
  status: string;
  priorityScore: number;
  estimatedArrivalMinutes?: number | null;
  notes?: string | null;
  source: string;
  createdAt: string;
  incident?: IncidentRecord;
  resource?: ResourceRecord;
  routeCalculation?: RouteCalculationRecord | null;
  responder?: { id: string; name: string; unitCode?: string | null } | null;
}

export interface EventGraphNodeRecord {
  id: string;
  nodeKey: string;
  nodeType: string;
  entityId: string;
  label: string;
  status: string;
  metadataJson: string;
}

export interface EventGraphEdgeRecord {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  edgeType: string;
  weight: number;
  confidence: number;
  status: string;
  evidence?: string | null;
  fromNode?: EventGraphNodeRecord;
  toNode?: EventGraphNodeRecord;
}

export interface RiskAssessmentRecord {
  id: string;
  triggerEventType: string;
  triggerEntityId: string;
  incidentId?: string | null;
  targetEntityType: string;
  targetEntityId: string;
  riskScore: number;
  confidence: number;
  isInferred: boolean;
  reason: string;
  evidenceJson: string;
  recommendedAction: string;
  status: string;
  createdAt: string;
  incident?: { id: string; trackingCode: string; title: string; severity: string; status: string } | null;
  targetNode?: EventGraphNodeRecord | null;
}

export interface NotificationRecord {
  id: string;
  type: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  status: string;
  incidentId?: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  incidentId?: string | null;
  beforeJson?: string | null;
  afterJson?: string | null;
  createdAt: string;
  actor?: { id: string; name: string; email: string; role: string } | null;
}

export interface SimulationScenarioRecord {
  id: string;
  name: string;
  description: string;
  status: string;
  hypotheticalEventsJson: string;
  createdAt: string;
  results: Array<{
    id: string;
    isSimulated: boolean;
    affectedEntitiesJson: string;
    routeChangesJson: string;
    resourceShortagesJson: string;
    baselineMetricsJson: string;
    simulatedMetricsJson: string;
    summary: string;
    createdAt: string;
  }>;
}
