import { getPrisma } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { domainEventBus } from '../events/domainEventBus';
import { auditService } from './AuditService';
import { notificationService } from './NotificationService';
import { roadNetworkService } from './RoadNetworkService';

export const CATEGORY_CAPABILITIES: Record<string, string[]> = {
  FLOOD: ['FLOOD', 'WATER_RESCUE', 'EVACUATION', 'DEBRIS_CLEARING'],
  FIRE: ['FIRE', 'RESCUE', 'EVACUATION', 'TRAUMA'],
  ACCIDENT: ['ACCIDENT', 'TRAUMA', 'RESCUE', 'EVACUATION', 'MEDICAL'],
  ROAD_COLLAPSE: ['ROAD_COLLAPSE', 'DEBRIS_CLEARING'],
  POWER_OUTAGE: ['POWER_OUTAGE'],
  MEDICAL: ['MEDICAL', 'TRAUMA', 'EVACUATION'],
  LANDSLIDE: ['LANDSLIDE', 'DEBRIS_CLEARING', 'EVACUATION'],
  CIVIC_INFRASTRUCTURE: ['CIVIC_INFRASTRUCTURE', 'DEBRIS_CLEARING', 'POWER_OUTAGE'],
  OTHER: ['EVACUATION', 'DEBRIS_CLEARING'],
};

export function scoreResourceCandidate(
  incidentCategory: string,
  incidentSeverity: string,
  resourceCapabilities: string[],
  estimatedMinutes: number,
  routeFound: boolean
): { capabilityMatches: string[]; priorityScore: number } | null {
  const requiredCaps = CATEGORY_CAPABILITIES[incidentCategory] || ['EVACUATION'];
  const matches = resourceCapabilities.filter((c) => requiredCaps.includes(c));
  if (matches.length === 0) return null;

  const travelPenalty = routeFound ? estimatedMinutes * 2 : 80;
  const capabilityBonus = matches.length * 30;
  const severityBoost =
    incidentSeverity === 'CRITICAL' ? 25 : incidentSeverity === 'HIGH' ? 15 : 5;
  const priorityScore = Number(Math.max(1, 100 + capabilityBonus + severityBoost - travelPenalty).toFixed(1));
  return { capabilityMatches: matches, priorityScore };
}

export class AssignmentService {
  async listAssignments(actor: AuthPayload) {
    const prisma = getPrisma();
    const where: Record<string, unknown> = {};
    if (actor.role === 'FIELD_RESPONDER') {
      where.responderId = actor.userId;
      where.status = { notIn: ['RECOMMENDED'] }; // Field teams only see approved/dispatched assignments
    }

    return prisma.assignment.findMany({
      where,
      include: {
        incident: true,
        resource: true,
        routeCalculation: true,
        responder: { select: { id: true, name: true, email: true, unitCode: true } },
        approvedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async recommendForIncident(incidentId: string, actor: AuthPayload) {
    const prisma = getPrisma();
    const incident = await prisma.incident.findUnique({ where: { id: incidentId } });
    if (!incident) {
      throw new AppError(404, 'INCIDENT_NOT_FOUND', `Incident ${incidentId} not found`);
    }

    if (!['VERIFIED', 'ASSIGNED', 'IN_PROGRESS', 'REOPENED'].includes(incident.status)) {
      throw new AppError(
        400,
        'INCIDENT_NOT_VERIFIED',
        `Incident must be VERIFIED before resource recommendation (current: ${incident.status})`
      );
    }

    const requiredCaps = CATEGORY_CAPABILITIES[incident.category] || ['EVACUATION'];
    const availableResources = await prisma.resource.findMany({
      where: { status: 'AVAILABLE' },
      include: { assignedTeamUser: true },
    });

    if (availableResources.length === 0) {
      return {
        incidentId,
        shortage: true,
        reason: 'NO_AVAILABLE_RESOURCES',
        recommendations: [],
      };
    }

    const destNode = await roadNetworkService.findNearestNode(incident.latitude, incident.longitude);
    const ranked: Array<{
      resource: (typeof availableResources)[number];
      capabilityMatches: string[];
      score: number;
      route: Awaited<ReturnType<typeof roadNetworkService.calculateRoute>>;
    }> = [];

    for (const resource of availableResources) {
      const caps: string[] = JSON.parse(resource.capabilitiesJson || '[]');
      const routeResult = await roadNetworkService.calculateRoute({
        startNodeCode: resource.nearestNode,
        endNodeCode: destNode.nodeCode,
        originLat: resource.latitude,
        originLng: resource.longitude,
        destLat: incident.latitude,
        destLng: incident.longitude,
        algorithm: 'ASTAR',
        includeAlternatives: false,
        persist: true,
      });

      const scored = scoreResourceCandidate(
        incident.category,
        incident.severity,
        caps,
        routeResult.primary.estimatedMinutes,
        routeResult.primary.found
      );
      if (!scored) continue;

      ranked.push({
        resource,
        capabilityMatches: scored.capabilityMatches,
        score: scored.priorityScore,
        route: routeResult,
      });
    }

    ranked.sort((a, b) => b.score - a.score);

    if (ranked.length === 0) {
      return {
        incidentId,
        shortage: true,
        reason: `No AVAILABLE resources possess capabilities for ${incident.category} (${requiredCaps.join(', ')})`,
        recommendations: [],
      };
    }

    const createdRecommendations = [];
    for (const item of ranked) {
      const assignment = await prisma.assignment.create({
        data: {
          incidentId: incident.id,
          resourceId: item.resource.id,
          responderId: item.resource.assignedTeamUserId,
          routeCalculationId: item.route.persistedRoute?.id ?? null,
          status: 'RECOMMENDED',
          priorityScore: item.score,
          estimatedArrivalMinutes: item.route.primary.found ? item.route.primary.estimatedMinutes : null,
          notes: `Matched capabilities: ${item.capabilityMatches.join(', ')}${
            item.route.primary.found
              ? ` | Route: ${item.route.primary.pathNodes.join(' -> ')} (${item.route.primary.estimatedMinutes} min est.)`
              : ' | WARNING: NO_ROUTE_FOUND'
          }`,
          source: 'ALLOCATION_ENGINE',
        },
        include: {
          resource: true,
          routeCalculation: true,
          responder: { select: { id: true, name: true, unitCode: true } },
        },
      });

      if (item.route.persistedRoute) {
        await prisma.routeCalculation.update({
          where: { id: item.route.persistedRoute.id },
          data: { assignmentId: assignment.id },
        });
      }

      createdRecommendations.push(assignment);
    }

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'ASSIGNMENTS_RECOMMENDED',
      entityType: 'INCIDENT',
      entityId: incidentId,
      incidentId,
      after: { count: createdRecommendations.length, topResource: ranked[0].resource.code },
      source: 'ASSIGNMENT_SERVICE',
    });

    await domainEventBus.publish(
      'ASSIGNMENT_RECOMMENDED',
      { incidentId, recommendations: createdRecommendations },
      { actorId: actor.userId, incidentId }
    );

    return {
      incidentId,
      shortage: false,
      recommendations: createdRecommendations,
    };
  }

  async approveAssignment(assignmentId: string, actor: AuthPayload, notes?: string) {
    const prisma = getPrisma();
    const existing = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { incident: true, resource: true, routeCalculation: true },
    });
    if (!existing) {
      throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', `Assignment ${assignmentId} not found`);
    }
    if (existing.status !== 'RECOMMENDED') {
      throw new AppError(400, 'INVALID_ASSIGNMENT_STATE', `Only RECOMMENDED assignments can be approved (current: ${existing.status})`);
    }
    if (existing.resource.status !== 'AVAILABLE') {
      throw new AppError(409, 'RESOURCE_NOT_AVAILABLE', `Resource ${existing.resource.code} is currently ${existing.resource.status}`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.update({
        where: { id: assignmentId },
        data: {
          status: 'APPROVED',
          approvedById: actor.userId,
          notes: notes ? `${existing.notes || ''} | Approval note: ${notes}` : existing.notes,
        },
        include: {
          incident: true,
          resource: true,
          routeCalculation: true,
          responder: { select: { id: true, name: true, unitCode: true } },
        },
      });

      await tx.resource.update({
        where: { id: existing.resourceId },
        data: { status: 'RESERVED' },
      });

      // Transition Incident to ASSIGNED if it was VERIFIED
      if (existing.incident.status === 'VERIFIED' || existing.incident.status === 'REOPENED') {
        await tx.incident.update({
          where: { id: existing.incidentId },
          data: { status: 'ASSIGNED' },
        });
        await tx.statusHistory.create({
          data: {
            entityType: 'INCIDENT',
            entityId: existing.incidentId,
            incidentId: existing.incidentId,
            fromStatus: existing.incident.status,
            toStatus: 'ASSIGNED',
            changedById: actor.userId,
            reason: `Approved resource ${existing.resource.code}`,
            source: 'ASSIGNMENT_SERVICE',
          },
        });
      }

      await tx.statusHistory.create({
        data: {
          entityType: 'ASSIGNMENT',
          entityId: assignmentId,
          incidentId: existing.incidentId,
          fromStatus: 'RECOMMENDED',
          toStatus: 'APPROVED',
          changedById: actor.userId,
          reason: notes ?? 'Approved by dispatcher',
          source: 'ASSIGNMENT_SERVICE',
        },
      });

      return assignment;
    });

    // Link resource -> incident in EventGraph
    const [resNode, incNode] = await Promise.all([
      prisma.eventGraphNode.findUnique({ where: { nodeKey: `RESOURCE:${existing.resource.code}` } }),
      prisma.eventGraphNode.findUnique({ where: { nodeKey: `INCIDENT:${existing.incidentId}` } }),
    ]);
    if (resNode && incNode) {
      await prisma.eventGraphEdge.upsert({
        where: {
          fromNodeId_toNodeId_edgeType: {
            fromNodeId: resNode.id,
            toNodeId: incNode.id,
            edgeType: 'ASSIGNED_TO',
          },
        },
        update: { status: 'ACTIVE', evidence: `Dispatched to ${existing.incident.trackingCode}` },
        create: {
          fromNodeId: resNode.id,
          toNodeId: incNode.id,
          edgeType: 'ASSIGNED_TO',
          weight: 1.0,
          confidence: 1.0,
          status: 'ACTIVE',
          evidence: `Dispatched to ${existing.incident.trackingCode}`,
          source: 'ASSIGNMENT_SERVICE',
        },
      });
    }

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'ASSIGNMENT_APPROVED',
      entityType: 'ASSIGNMENT',
      entityId: assignmentId,
      incidentId: existing.incidentId,
      before: { status: 'RECOMMENDED' },
      after: { status: 'APPROVED', resourceCode: existing.resource.code },
      source: 'ASSIGNMENT_SERVICE',
    });

    if (existing.responderId) {
      await notificationService.create({
        recipientUserId: existing.responderId,
        incidentId: existing.incidentId,
        type: 'ASSIGNMENT_APPROVED',
        severity: 'WARNING',
        title: `New Dispatch Assignment: ${existing.incident.trackingCode}`,
        message: `Assigned ${existing.resource.name} to ${existing.incident.title}. Please accept or reject.`,
        payload: { assignmentId, incidentId: existing.incidentId },
        source: 'ASSIGNMENT_SERVICE',
      });
    }

    await domainEventBus.publish(
      'ASSIGNMENT_APPROVED',
      { assignment: updated },
      { actorId: actor.userId, incidentId: existing.incidentId }
    );

    return updated;
  }

  async rejectAssignment(assignmentId: string, actor: AuthPayload, reason?: string) {
    const prisma = getPrisma();
    const existing = await prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!existing) {
      throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', `Assignment ${assignmentId} not found`);
    }

    const updated = await prisma.assignment.update({
      where: { id: assignmentId },
      data: {
        status: 'REJECTED',
        notes: reason ? `${existing.notes || ''} | Rejected: ${reason}` : existing.notes,
      },
      include: { incident: true, resource: true, routeCalculation: true },
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'ASSIGNMENT_REJECTED',
      entityType: 'ASSIGNMENT',
      entityId: assignmentId,
      incidentId: existing.incidentId,
      before: { status: existing.status },
      after: { status: 'REJECTED', reason },
      source: 'ASSIGNMENT_SERVICE',
    });

    return updated;
  }

  async respondToAssignment(
    assignmentId: string,
    actor: AuthPayload,
    action: 'ACCEPT' | 'REJECT' | 'EN_ROUTE' | 'ON_SITE' | 'COMPLETE',
    notes?: string
  ) {
    const prisma = getPrisma();
    const existing = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { incident: true, resource: true },
    });
    if (!existing) {
      throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', `Assignment ${assignmentId} not found`);
    }

    if (actor.role === 'FIELD_RESPONDER' && existing.responderId !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only respond to your own assignments');
    }

    const mapActionToStatus: Record<typeof action, { assignmentStatus: string; resourceStatus: string; incidentStatus?: string }> = {
      ACCEPT: { assignmentStatus: 'ACCEPTED', resourceStatus: 'DISPATCHED', incidentStatus: 'IN_PROGRESS' },
      REJECT: { assignmentStatus: 'REJECTED', resourceStatus: 'AVAILABLE' },
      EN_ROUTE: { assignmentStatus: 'EN_ROUTE', resourceStatus: 'DISPATCHED', incidentStatus: 'IN_PROGRESS' },
      ON_SITE: { assignmentStatus: 'ON_SITE', resourceStatus: 'DISPATCHED', incidentStatus: 'IN_PROGRESS' },
      COMPLETE: { assignmentStatus: 'COMPLETED', resourceStatus: 'AVAILABLE' },
    };

    const next = mapActionToStatus[action];

    const updated = await prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.update({
        where: { id: assignmentId },
        data: {
          status: next.assignmentStatus,
          notes: notes ? `${existing.notes || ''} | [${action}] ${notes}` : existing.notes,
        },
        include: {
          incident: true,
          resource: true,
          routeCalculation: true,
          responder: { select: { id: true, name: true, unitCode: true } },
        },
      });

      await tx.resource.update({
        where: { id: existing.resourceId },
        data: { status: next.resourceStatus },
      });

      await tx.statusHistory.create({
        data: {
          entityType: 'ASSIGNMENT',
          entityId: assignmentId,
          incidentId: existing.incidentId,
          fromStatus: existing.status,
          toStatus: next.assignmentStatus,
          changedById: actor.userId,
          reason: notes ?? `Field responder action: ${action}`,
          source: 'FIELD_APP',
        },
      });

      if (
        next.incidentStatus === 'IN_PROGRESS' &&
        (existing.incident.status === 'ASSIGNED' || existing.incident.status === 'VERIFIED')
      ) {
        await tx.incident.update({
          where: { id: existing.incidentId },
          data: { status: 'IN_PROGRESS' },
        });
        await tx.statusHistory.create({
          data: {
            entityType: 'INCIDENT',
            entityId: existing.incidentId,
            incidentId: existing.incidentId,
            fromStatus: existing.incident.status,
            toStatus: 'IN_PROGRESS',
            changedById: actor.userId,
            reason: `Field unit ${existing.resource.code} ${action}`,
            source: 'FIELD_APP',
          },
        });
      }

      return assignment;
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: `ASSIGNMENT_${action}`,
      entityType: 'ASSIGNMENT',
      entityId: assignmentId,
      incidentId: existing.incidentId,
      before: { status: existing.status },
      after: { status: next.assignmentStatus, notes },
      source: 'FIELD_APP',
    });

    await notificationService.create({
      recipientRole: 'DISPATCHER',
      incidentId: existing.incidentId,
      type: 'ASSIGNMENT_UPDATED',
      severity: action === 'REJECT' ? 'WARNING' : 'INFO',
      title: `Field Update: ${existing.resource.code} (${next.assignmentStatus})`,
      message: notes || `Unit ${existing.resource.code} marked ${next.assignmentStatus} for ${existing.incident.trackingCode}`,
      payload: { assignmentId, status: next.assignmentStatus },
      source: 'FIELD_APP',
    });

    await domainEventBus.publish(
      'ASSIGNMENT_UPDATED',
      { assignment: updated, action },
      { actorId: actor.userId, incidentId: existing.incidentId }
    );

    return updated;
  }

  async recalculateAffectedRoutes(changedRoadId: string) {
    const prisma = getPrisma();
    const changedRoad = await prisma.roadSegment.findUnique({ where: { id: changedRoadId } });
    if (!changedRoad) return [];

    const activeAssignments = await prisma.assignment.findMany({
      where: { status: { in: ['APPROVED', 'ACCEPTED', 'EN_ROUTE', 'ON_SITE'] } },
      include: { incident: true, resource: true, routeCalculation: true },
    });

    const recalculated: Array<{ assignmentId: string; found: boolean; newMinutes: number | null }> = [];

    for (const assignment of activeAssignments) {
      const prevRoute = assignment.routeCalculation;
      const segIds: string[] = prevRoute ? JSON.parse(prevRoute.segmentIdsJson || '[]') : [];
      const reverseCode = changedRoad.code.endsWith('_REV')
        ? changedRoad.code.replace(/_REV$/, '')
        : `${changedRoad.code}_REV`;
      const reverseSeg = await prisma.roadSegment.findUnique({ where: { code: reverseCode } });

      const usesRoad =
        segIds.includes(changedRoad.id) || (reverseSeg ? segIds.includes(reverseSeg.id) : false);

      if (!usesRoad && prevRoute) continue;

      const destNode = await roadNetworkService.findNearestNode(
        assignment.incident.latitude,
        assignment.incident.longitude
      );

      const nextRoute = await roadNetworkService.calculateRoute({
        startNodeCode: assignment.resource.nearestNode,
        endNodeCode: destNode.nodeCode,
        originLat: assignment.resource.latitude,
        originLng: assignment.resource.longitude,
        destLat: assignment.incident.latitude,
        destLng: assignment.incident.longitude,
        algorithm: 'ASTAR',
        assignmentId: assignment.id,
        persist: true,
      });

      if (prevRoute) {
        await prisma.routeCalculation.update({
          where: { id: prevRoute.id },
          data: { status: 'SUPERSEDED' },
        });
      }

      await prisma.assignment.update({
        where: { id: assignment.id },
        data: {
          routeCalculationId: nextRoute.persistedRoute?.id ?? null,
          estimatedArrivalMinutes: nextRoute.primary.found ? nextRoute.primary.estimatedMinutes : null,
          notes: `${assignment.notes || ''} | Route recalculated due to ${changedRoad.code} (${changedRoad.closureStatus})`,
        },
      });

      await notificationService.create({
        recipientRole: 'DISPATCHER',
        recipientUserId: assignment.responderId,
        incidentId: assignment.incidentId,
        type: 'ROUTE_RECALCULATED',
        severity: nextRoute.primary.found ? 'WARNING' : 'CRITICAL',
        title: nextRoute.primary.found
          ? `Route Recalculated for ${assignment.resource.code}`
          : `NO ALTERNATIVE ROUTE for ${assignment.resource.code}`,
        message: nextRoute.primary.found
          ? `New path due to ${changedRoad.code} ${changedRoad.closureStatus}: ${nextRoute.primary.pathNodes.join(' -> ')} (${nextRoute.primary.estimatedMinutes} min est.)`
          : `Road ${changedRoad.code} closure severed all routes to ${assignment.incident.trackingCode}. Manual intervention required.`,
        payload: { assignmentId: assignment.id, route: nextRoute.primary },
        source: 'ASSIGNMENT_SERVICE',
      });

      await domainEventBus.publish(
        'ROUTE_RECALCULATED',
        { assignmentId: assignment.id, incidentId: assignment.incidentId, route: nextRoute.primary },
        { incidentId: assignment.incidentId }
      );

      recalculated.push({
        assignmentId: assignment.id,
        found: nextRoute.primary.found,
        newMinutes: nextRoute.primary.found ? nextRoute.primary.estimatedMinutes : null,
      });
    }

    return recalculated;
  }
}

export const assignmentService = new AssignmentService();
