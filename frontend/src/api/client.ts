import type {
  AuthUser,
  IncidentRecord,
  IncidentStatus,
  RoadSegmentRecord,
  FacilityRecord,
  ResourceRecord,
  AssignmentRecord,
  EventGraphNodeRecord,
  EventGraphEdgeRecord,
  RiskAssessmentRecord,
  NotificationRecord,
  AuditLogRecord,
  SimulationScenarioRecord,
  IncidentRelationRecord,
  HelplineRecord,
  StorageDiagnostics,
  UserRole,
} from '../types/aura';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const TOKEN_KEY = 'aura_jwt_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getApiOrigin(): string {
  const override = localStorage.getItem('aura_server_url');
  if (override) return override.replace(/\/$/, '');
  const envUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (envUrl) return envUrl.replace(/\/$/, '');
  // Inside Capacitor Android WebView, localhost refers to the device itself; default to Emulator host bridge 10.0.2.2:4000
  const isCapacitorNative = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
  if (isCapacitorNative) return 'http://10.0.2.2:4000';
  return '';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${getApiOrigin()}/api/v1${path}`, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({
    success: false,
    error: { code: 'INVALID_RESPONSE', message: `HTTP ${res.status}` },
  }));

  if (!res.ok || !payload.success) {
    throw new ApiError(
      res.status,
      payload?.error?.code || 'REQUEST_FAILED',
      payload?.error?.message || `Request failed with status ${res.status}`,
      payload?.error?.details
    );
  }

  return payload.data as T;
}

export const api = {
  health: () =>
    request<{
      service: string;
      status: string;
      database: string;
      aiService: string;
      storage?: { engine: string; location: string; isDockerPostgres: boolean };
    }>('/health'),

  getStorageInfo: () => request<StorageDiagnostics>('/system/storage'),

  listPublicFacilities: (lat?: number, lng?: number) => {
    const qs = lat !== undefined && lng !== undefined ? `?lat=${lat}&lng=${lng}` : '';
    return request<FacilityRecord[]>(`/public/facilities${qs}`);
  },

  listHelplines: () => request<HelplineRecord[]>('/public/helplines'),

  sendPublicSos: (formData: FormData, idempotencyKey?: string) =>
    request<{
      id: string;
      trackingCode: string;
      status: string;
      category: string;
      severity: string;
      createdAt: string;
    }>('/public/sos', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: formData,
    }),

  syncPublicSosBatch: (
    items: Array<{
      idempotencyKey: string;
      clientLocalId: string;
      entityType: 'INCIDENT_REPORT';
      payload: Record<string, unknown>;
    }>
  ) =>
    request<{
      results: Array<{
        clientLocalId: string;
        idempotencyKey: string;
        status: 'SYNCED' | 'CONFLICT' | 'FAILED';
        serverEntityId?: string;
        trackingCode?: string;
        conflictDetails?: string;
      }>;
    }>('/public/sos/sync', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  trackPublicSos: (trackingCode: string) =>
    request<{
      id: string;
      trackingCode: string;
      title: string;
      category: string;
      severity: string;
      status: IncidentStatus;
      address?: string | null;
      createdAt: string;
      statusHistory: Array<{ id: string; toStatus: string; reason?: string | null; createdAt: string }>;
      assignments: Array<{
        id: string;
        status: string;
        estimatedArrivalMinutes?: number | null;
        resource?: { name: string; resourceType: string } | null;
      }>;
    }>(`/public/track/${encodeURIComponent(trackingCode)}`),

  login: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (input: { email: string; password: string; name: string; phone?: string }) =>
    request<{ token: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  me: () => request<AuthUser>('/auth/me'),

  listUsers: () =>
    request<Array<AuthUser & { status: string; createdAt: string }>>('/users'),

  createUser: (body: {
    email: string;
    password: string;
    name: string;
    role: UserRole;
    phone?: string;
    unitCode?: string;
  }) =>
    request<AuthUser & { status: string; createdAt: string }>('/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateUser: (
    userId: string,
    body: { role?: UserRole; status?: 'ACTIVE' | 'SUSPENDED'; name?: string; phone?: string; unitCode?: string }
  ) =>
    request<AuthUser & { status: string; createdAt: string }>(`/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  addIncidentNote: (incidentId: string, note: string) =>
    request<IncidentRecord>(`/incidents/${incidentId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  listIncidents: (params?: { status?: string; category?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.category) qs.set('category', params.category);
    const q = qs.toString();
    return request<IncidentRecord[]>(`/incidents${q ? `?${q}` : ''}`);
  },

  getIncident: (id: string) => request<IncidentRecord>(`/incidents/${id}`),

  createIncident: (formData: FormData, idempotencyKey?: string) =>
    request<IncidentRecord>('/incidents', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: formData,
    }),

  transitionIncident: (
    id: string,
    body: {
      status: IncidentStatus;
      reason?: string;
      verifiedCategory?: string;
      verifiedSeverity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    }
  ) =>
    request<IncidentRecord>(`/incidents/${id}/transition`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  analyzeIncident: (id: string) =>
    request<{ analysis: unknown; duplicateCandidates: unknown[] }>(`/incidents/${id}/analyze`, {
      method: 'POST',
    }),

  getDuplicates: (id: string) => request<IncidentRelationRecord[]>(`/incidents/${id}/duplicates`),

  reviewRelation: (
    incidentId: string,
    body: {
      targetIncidentId: string;
      relationType: 'CONFIRMED_DUPLICATE' | 'RELATED_CASCADE' | 'RELATED_PROXIMITY';
      reviewStatus: 'CONFIRMED' | 'REJECTED';
      reason?: string;
    }
  ) =>
    request<IncidentRelationRecord>(`/incidents/${incidentId}/relations`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getGraph: () => request<{ nodes: EventGraphNodeRecord[]; edges: EventGraphEdgeRecord[] }>('/graph'),

  getEntityChain: (entityId: string) =>
    request<{ root: EventGraphNodeRecord | null; nodes: EventGraphNodeRecord[]; edges: EventGraphEdgeRecord[]; chains: string[][] }>(
      `/graph/entity/${entityId}/chain`
    ),

  listRisks: () => request<RiskAssessmentRecord[]>('/risks'),

  listRoads: () => request<RoadSegmentRecord[]>('/roads'),

  applyTrafficLoad: (updates: Array<{ roadId: string; trafficFactor: number }>) =>
    request<RoadSegmentRecord[]>('/roads/traffic-load', {
      method: 'POST',
      body: JSON.stringify({ updates }),
    }),

  listRoutes: () =>
    request<
      Array<{
        id: string;
        algorithm: string;
        startNodeCode: string;
        endNodeCode: string;
        pathNodesJson: string;
        totalDistanceKm: number;
        estimatedMinutes: number;
        status: string;
        createdAt: string;
      }>
    >('/routes'),

  updateRoadStatus: (
    roadId: string,
    body: {
      closureStatus?: 'OPEN' | 'PARTIAL' | 'CLOSED';
      condition?: 'GOOD' | 'FLOODED' | 'DAMAGED' | 'OBSTRUCTED';
      reason?: string;
      incidentId?: string;
    }
  ) =>
    request<RoadSegmentRecord>(`/roads/${roadId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  calculateRoute: (body: {
    startNodeCode?: string;
    endNodeCode?: string;
    algorithm?: 'BFS' | 'DFS' | 'DIJKSTRA' | 'ASTAR';
    includeAlternatives?: boolean;
  }) =>
    request<{
      primary: {
        algorithm: string;
        startNodeCode: string;
        endNodeCode: string;
        pathNodes: string[];
        segmentCodes: string[];
        totalDistanceKm: number;
        estimatedMinutes: number;
        found: boolean;
      };
      alternatives: Array<{
        pathNodes: string[];
        segmentCodes: string[];
        totalDistanceKm: number;
        estimatedMinutes: number;
      }>;
      label: string;
    }>('/routes/calculate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listFacilities: () => request<FacilityRecord[]>('/facilities'),

  listResources: () => request<ResourceRecord[]>('/resources'),

  updateResourceStatus: (resourceId: string, status: 'AVAILABLE' | 'RESERVED' | 'DISPATCHED' | 'OFFLINE') =>
    request<ResourceRecord>(`/resources/${resourceId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  listAssignments: () => request<AssignmentRecord[]>('/assignments'),

  recommendAssignments: (incidentId: string) =>
    request<{ incidentId: string; shortage: boolean; reason?: string; recommendations: AssignmentRecord[] }>(
      `/assignments/recommend/${incidentId}`,
      { method: 'POST' }
    ),

  approveAssignment: (assignmentId: string, notes?: string) =>
    request<AssignmentRecord>(`/assignments/${assignmentId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),

  rejectAssignment: (assignmentId: string, reason?: string) =>
    request<AssignmentRecord>(`/assignments/${assignmentId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  respondToAssignment: (
    assignmentId: string,
    action: 'ACCEPT' | 'REJECT' | 'EN_ROUTE' | 'ON_SITE' | 'COMPLETE',
    notes?: string
  ) =>
    request<AssignmentRecord>(`/assignments/${assignmentId}/respond`, {
      method: 'PATCH',
      body: JSON.stringify({ action, notes }),
    }),

  listSimulations: () => request<SimulationScenarioRecord[]>('/simulations'),

  runSimulation: (body: {
    name: string;
    description: string;
    hypotheticalEvents: Array<{
      type: 'ROAD_CLOSURE' | 'FLOOD_INCIDENT' | 'RESOURCE_UNAVAILABLE';
      roadCode?: string;
      resourceCode?: string;
      severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    }>;
  }) =>
    request<{ scenario: SimulationScenarioRecord; result: SimulationScenarioRecord['results'][0] }>('/simulations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resetSimulation: (id: string) =>
    request<SimulationScenarioRecord>(`/simulations/${id}/reset`, { method: 'POST' }),

  listNotifications: () => request<NotificationRecord[]>('/notifications'),

  markNotificationRead: (id: string) =>
    request<NotificationRecord>(`/notifications/${id}/read`, { method: 'PATCH' }),

  syncBatch: (items: Array<{ idempotencyKey: string; clientLocalId: string; entityType: 'INCIDENT_REPORT' | 'ASSIGNMENT_UPDATE'; payload: Record<string, unknown> }>) =>
    request<{
      results: Array<{
        clientLocalId: string;
        idempotencyKey: string;
        status: 'SYNCED' | 'CONFLICT' | 'FAILED';
        serverEntityId?: string;
        trackingCode?: string;
        conflictDetails?: string;
      }>;
    }>('/sync/batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  listAudit: (incidentId?: string) =>
    request<AuditLogRecord[]>(`/audit${incidentId ? `?incidentId=${incidentId}` : ''}`),

  getFloydWarshallMatrix: () =>
    request<{
      algorithm: string;
      isEstimated: boolean;
      nodes: string[];
      matrix: Array<{ fromNode: string; distancesMinutes: Record<string, number | null> }>;
    }>('/routes/matrix'),

  queryAssistant: (question: string) =>
    request<{
      question: string;
      answer: string;
      citations: Array<{ type: string; id: string; label: string }>;
      factsVsEstimatesNote: string;
      generatedAt: string;
    }>('/assistant/query', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
};
