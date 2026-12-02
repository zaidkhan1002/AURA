export interface OfflineQueueItem {
  clientLocalId: string;
  idempotencyKey: string;
  entityType: 'INCIDENT_REPORT' | 'ASSIGNMENT_UPDATE';
  channel?: 'PUBLIC_SOS' | 'CITIZEN_AUTH' | 'FIELD_AUTH';
  payload: Record<string, unknown>;
  createdAt: string;
  status: 'PENDING' | 'SYNCED' | 'CONFLICT' | 'FAILED';
  serverEntityId?: string;
  trackingCode?: string;
  errorMessage?: string;
}

const QUEUE_KEY = 'aura_offline_sync_queue';
const FORCE_OFFLINE_KEY = 'aura_force_offline_mode';
const CACHED_FACILITIES_KEY = 'aura_cached_facilities';

export function getOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineQueueItem[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
}

export function enqueueOfflineItem(
  entityType: 'INCIDENT_REPORT' | 'ASSIGNMENT_UPDATE',
  payload: Record<string, unknown>,
  channel: 'PUBLIC_SOS' | 'CITIZEN_AUTH' | 'FIELD_AUTH' = 'CITIZEN_AUTH'
): OfflineQueueItem {
  const item: OfflineQueueItem = {
    clientLocalId: `LOCAL-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    idempotencyKey: crypto.randomUUID(),
    entityType,
    channel,
    payload,
    createdAt: new Date().toISOString(),
    status: 'PENDING',
  };
  const queue = getOfflineQueue();
  queue.unshift(item);
  saveOfflineQueue(queue);
  return item;
}

export function saveCachedFacilities(facilities: unknown[]) {
  try {
    localStorage.setItem(CACHED_FACILITIES_KEY, JSON.stringify(facilities));
  } catch {
    // Ignore storage quota issues
  }
}

export function getCachedFacilities<T = Record<string, unknown>>(): T[] {
  try {
    const raw = localStorage.getItem(CACHED_FACILITIES_KEY);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

export function isNetworkFailure(err: unknown): boolean {
  if (!navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed');
}

export function getSimulatedOfflineMode(): boolean {
  return localStorage.getItem(FORCE_OFFLINE_KEY) === 'true';
}

export function setSimulatedOfflineMode(enabled: boolean) {
  localStorage.setItem(FORCE_OFFLINE_KEY, enabled ? 'true' : 'false');
}

export function isAppOnline(): boolean {
  return navigator.onLine && !getSimulatedOfflineMode();
}
