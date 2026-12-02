import { logger } from '../config/logger';

export type DomainEventType =
  | 'INCIDENT_CREATED'
  | 'INCIDENT_STATUS_CHANGED'
  | 'AI_ANALYSIS_COMPLETED'
  | 'INCIDENT_RELATION_CREATED'
  | 'GRAPH_UPDATED'
  | 'RISK_ALERT_CREATED'
  | 'ROAD_STATUS_CHANGED'
  | 'ROUTE_RECALCULATED'
  | 'ASSIGNMENT_RECOMMENDED'
  | 'ASSIGNMENT_APPROVED'
  | 'ASSIGNMENT_UPDATED'
  | 'NOTIFICATION_CREATED'
  | 'SYNC_COMPLETED';

export interface DomainEvent<T = Record<string, unknown>> {
  type: DomainEventType;
  timestamp: string;
  actorId?: string;
  incidentId?: string;
  payload: T;
}

type EventHandler = (event: DomainEvent) => void | Promise<void>;

class DomainEventBus {
  private handlers = new Map<DomainEventType | '*', EventHandler[]>();

  subscribe(eventType: DomainEventType | '*', handler: EventHandler): () => void {
    const existing = this.handlers.get(eventType) || [];
    existing.push(handler);
    this.handlers.set(eventType, existing);

    return () => {
      const list = this.handlers.get(eventType) || [];
      this.handlers.set(
        eventType,
        list.filter((h) => h !== handler)
      );
    };
  }

  async publish<T = Record<string, unknown>>(
    type: DomainEventType,
    payload: T,
    meta?: { actorId?: string; incidentId?: string }
  ): Promise<void> {
    const event: DomainEvent<T> = {
      type,
      timestamp: new Date().toISOString(),
      actorId: meta?.actorId,
      incidentId: meta?.incidentId,
      payload,
    };

    const specific = this.handlers.get(type) || [];
    const wildcard = this.handlers.get('*') || [];
    const allHandlers = [...specific, ...wildcard];

    for (const handler of allHandlers) {
      try {
        await handler(event as DomainEvent);
      } catch (err) {
        logger.error('DomainEventBus handler failed', {
          eventType: type,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  clearAllHandlers() {
    this.handlers.clear();
  }
}

export const domainEventBus = new DomainEventBus();
