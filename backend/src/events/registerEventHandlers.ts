import { domainEventBus } from './domainEventBus';
import { eventGraphService } from '../services/EventGraphService';
import { riskService } from '../services/RiskService';
import { assignmentService } from '../services/AssignmentService';

let registered = false;

export function registerEventHandlers() {
  if (registered) return;
  registered = true;

  // When an incident becomes VERIFIED, synchronize it into the Event Graph
  domainEventBus.subscribe('INCIDENT_STATUS_CHANGED', async (event) => {
    const payload = event.payload as {
      incident: { id: string };
      toStatus: string;
    };
    if (payload.toStatus === 'VERIFIED') {
      await eventGraphService.syncIncidentToGraph(payload.incident.id, event.actorId);
    }
  });

  // When an incident relation (duplicate/cascade) is confirmed, sync into Event Graph
  domainEventBus.subscribe('INCIDENT_RELATION_CREATED', async (event) => {
    const payload = event.payload as {
      sourceIncidentId: string;
      targetIncidentId: string;
      relationType: string;
      similarityScore: number;
    };
    await eventGraphService.linkIncidentRelationInGraph(
      payload.sourceIncidentId,
      payload.targetIncidentId,
      payload.relationType,
      payload.similarityScore
    );
  });

  // When a road status changes, update Event Graph & recalculate affected active assignments
  domainEventBus.subscribe('ROAD_STATUS_CHANGED', async (event) => {
    const payload = event.payload as {
      road: { id: string; closureStatus: string };
      incidentId?: string;
    };
    await eventGraphService.syncRoadClosureToGraph(
      payload.road.id,
      payload.road.closureStatus,
      payload.incidentId,
      event.actorId
    );
    await assignmentService.recalculateAffectedRoutes(payload.road.id);
  });

  // Whenever the Event Graph updates, run cascade risk analysis
  domainEventBus.subscribe('GRAPH_UPDATED', async (event) => {
    const payload = event.payload as {
      trigger: string;
      incidentId?: string;
      roadId?: string;
      roadNodeKey?: string;
    };
    const triggerEntityId = payload.incidentId || payload.roadId;
    if (!triggerEntityId) return;

    await riskService.evaluateCascadeForTrigger({
      triggerEventType: payload.trigger,
      triggerEntityId,
      incidentId: payload.incidentId,
      startNodeKey: payload.roadNodeKey || (payload.incidentId ? `INCIDENT:${payload.incidentId}` : undefined),
    });
  });
}

export function resetEventHandlersRegistration() {
  registered = false;
  domainEventBus.clearAllHandlers();
}
