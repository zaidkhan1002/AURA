import crypto from 'crypto';
import { getPrisma } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload, UserRole } from '../middleware/auth';
import { domainEventBus } from '../events/domainEventBus';
import { auditService } from './AuditService';
import { notificationService } from './NotificationService';
import { computeFileChecksum } from '../config/upload';
import { aiServiceClient } from './AIServiceClient';
import { haversineKm } from './RoadNetworkService';

export type IncidentStatus =
  | 'SUBMITTED'
  | 'UNDER_VERIFICATION'
  | 'VERIFIED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'REJECTED'
  | 'REOPENED';

const ALLOWED_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  SUBMITTED: ['UNDER_VERIFICATION', 'VERIFIED', 'REJECTED'],
  UNDER_VERIFICATION: ['VERIFIED', 'REJECTED'],
  VERIFIED: ['ASSIGNED', 'IN_PROGRESS', 'REJECTED'],
  ASSIGNED: ['IN_PROGRESS', 'VERIFIED', 'REJECTED'],
  IN_PROGRESS: ['RESOLVED', 'ASSIGNED'],
  RESOLVED: ['REOPENED'],
  REJECTED: ['REOPENED'],
  REOPENED: ['UNDER_VERIFICATION', 'VERIFIED', 'REJECTED'],
};

const TRANSITION_ROLES: Record<IncidentStatus, UserRole[]> = {
  SUBMITTED: ['CITIZEN', 'OPERATOR', 'FIELD_RESPONDER'],
  UNDER_VERIFICATION: ['OPERATOR'],
  VERIFIED: ['OPERATOR'],
  ASSIGNED: ['OPERATOR', 'DISPATCHER'],
  IN_PROGRESS: ['OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'],
  RESOLVED: ['OPERATOR', 'DISPATCHER'],
  REJECTED: ['OPERATOR'],
  REOPENED: ['OPERATOR'],
};

export interface CreateIncidentInput {
  title?: string;
  category: string;
  description: string;
  severity?: string;
  latitude: number;
  longitude: number;
  address?: string;
  reportedAt?: string;
  clientLocalId?: string;
  idempotencyKey?: string;
  source?: string;
  attachments?: Array<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storagePath: string;
  }>;
}

export class IncidentService {
  private generateTrackingCode(): string {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `AURA-${suffix}`;
  }

  async createIncident(input: CreateIncidentInput, actor: AuthPayload, ipAddress?: string) {
    const prisma = getPrisma();

    // Validate coordinates
    if (
      !Number.isFinite(input.latitude) ||
      !Number.isFinite(input.longitude) ||
      input.latitude < -90 ||
      input.latitude > 90 ||
      input.longitude < -180 ||
      input.longitude > 180
    ) {
      throw new AppError(400, 'INVALID_COORDINATES', 'Coordinates must be valid latitude [-90,90] and longitude [-180,180]');
    }

    // Idempotency check (Step 13 & Step 16 duplicate API submission)
    if (input.idempotencyKey) {
      const existingReport = await prisma.incidentReport.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { incident: true },
      });
      if (existingReport) {
        const existingFull = await this.getIncidentById(existingReport.incidentId, actor);
        return { incident: existingFull, deduplicated: true };
      }
    }

    const trackingCode = this.generateTrackingCode();
    const severity = (input.severity || 'MEDIUM').toUpperCase();
    const category = input.category.toUpperCase();
    const title =
      input.title?.trim() ||
      `${category.replace(/_/g, ' ')} Incident near ${input.address || `${input.latitude.toFixed(4)}, ${input.longitude.toFixed(4)}`}`;
    const source = input.source || (actor.role === 'FIELD_RESPONDER' ? 'FIELD_APP' : 'CITIZEN_APP');
    const reportedAt = input.reportedAt ? new Date(input.reportedAt) : new Date();

    const preparedAttachments = (input.attachments || []).map((att) => {
      let checksum: string | null = null;
      try {
        checksum = computeFileChecksum(att.storagePath);
      } catch {
        checksum = null;
      }
      return {
        uploadedById: actor.userId,
        fileName: att.fileName,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        storagePath: att.storagePath,
        checksum,
        status: 'STORED',
        source,
      };
    });

    const createdIncident = await prisma.incident.create({
      data: {
        trackingCode,
        title,
        category,
        description: input.description,
        severity,
        status: 'SUBMITTED',
        latitude: input.latitude,
        longitude: input.longitude,
        address: input.address ?? null,
        source,
        createdById: actor.userId,
        reports: {
          create: {
            reporterId: actor.userId,
            rawCategory: category,
            rawDescription: input.description,
            rawSeverity: severity,
            latitude: input.latitude,
            longitude: input.longitude,
            address: input.address ?? null,
            reportedAt,
            status: 'RECEIVED',
            source,
            clientLocalId: input.clientLocalId ?? null,
            idempotencyKey: input.idempotencyKey ?? null,
          },
        },
        ...(preparedAttachments.length > 0
          ? {
              attachments: {
                create: preparedAttachments,
              },
            }
          : {}),
        statusHistory: {
          create: {
            entityType: 'INCIDENT',
            entityId: trackingCode,
            fromStatus: null,
            toStatus: 'SUBMITTED',
            changedById: actor.userId,
            reason: 'Initial incident submission',
            source,
          },
        },
      },
      include: { reports: true, attachments: true },
    });

    // Keep StatusHistory.entityId aligned with Incident.id
    await prisma.statusHistory.updateMany({
      where: { incidentId: createdIncident.id, entityId: trackingCode },
      data: { entityId: createdIncident.id },
    });

    if (createdIncident.attachments.length > 0 && createdIncident.reports[0]) {
      await prisma.incidentAttachment.updateMany({
        where: { incidentId: createdIncident.id },
        data: { reportId: createdIncident.reports[0].id },
      });
    }

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'INCIDENT_CREATED',
      entityType: 'INCIDENT',
      entityId: createdIncident.id,
      incidentId: createdIncident.id,
      after: {
        id: createdIncident.id,
        trackingCode: createdIncident.trackingCode,
        category: createdIncident.category,
        severity: createdIncident.severity,
        status: createdIncident.status,
      },
      ipAddress,
      source: 'INCIDENT_SERVICE',
    });

    await notificationService.create({
      recipientRole: 'OPERATOR',
      incidentId: createdIncident.id,
      type: 'INCIDENT_CREATED',
      severity: severity === 'CRITICAL' || severity === 'HIGH' ? 'WARNING' : 'INFO',
      title: `New Incident ${createdIncident.trackingCode}`,
      message: `${createdIncident.category} reported (${severity}): ${createdIncident.title}`,
      payload: { incidentId: createdIncident.id, trackingCode: createdIncident.trackingCode },
      source: 'INCIDENT_SERVICE',
    });

    await domainEventBus.publish(
      'INCIDENT_CREATED',
      {
        incident: createdIncident,
        createdById: actor.userId,
      },
      { actorId: actor.userId, incidentId: createdIncident.id }
    );

    // Run AI analysis & duplicate check synchronously-safe with graceful fallback
    await this.runAIAnalysis(createdIncident.id);
    await this.detectCandidateDuplicates(createdIncident.id);

    const fullIncident = await this.getIncidentById(createdIncident.id, actor);
    return { incident: fullIncident, deduplicated: false };
  }

  async runAIAnalysis(incidentId: string) {
    const prisma = getPrisma();
    const incident = await prisma.incident.findUnique({
      where: { id: incidentId },
      include: { reports: { orderBy: { createdAt: 'asc' }, take: 1 } },
    });
    if (!incident) {
      throw new AppError(404, 'INCIDENT_NOT_FOUND', `Incident ${incidentId} not found`);
    }

    const report = incident.reports[0];
    const aiResp = await aiServiceClient.analyzeIncident({
      incidentId: incident.id,
      category: report?.rawCategory || incident.category,
      description: report?.rawDescription || incident.description,
      severity: report?.rawSeverity || incident.severity,
      latitude: incident.latitude,
      longitude: incident.longitude,
      reportedAt: (report?.reportedAt || incident.createdAt).toISOString(),
    });

    if (!aiResp) {
      // Graceful degradation when Python AI service is offline
      const fallbackAnalysis = await prisma.incidentAnalysis.create({
        data: {
          incidentId: incident.id,
          predictedCategory: incident.category,
          predictedSeverity: incident.severity,
          confidence: 0.0,
          needsHumanVerification: true,
          extractedEntitiesJson: JSON.stringify({
            hazards: [],
            infrastructureMentions: [],
            urgencyIndicators: [],
            roadObstructionLikely: false,
            fallbackReason: 'AI_SERVICE_UNAVAILABLE',
          }),
          summary: 'AI service unavailable at submission time; manual operator verification required.',
          modelVersion: 'fallback-v1',
          status: 'AI_UNAVAILABLE',
          source: 'BACKEND_FALLBACK',
        },
      });
      return fallbackAnalysis;
    }

    const analysis = await prisma.incidentAnalysis.create({
      data: {
        incidentId: incident.id,
        predictedCategory: aiResp.predictedCategory,
        predictedSeverity: aiResp.predictedSeverity,
        confidence: aiResp.confidence,
        needsHumanVerification: aiResp.needsHumanVerification,
        extractedEntitiesJson: JSON.stringify(aiResp.extractedEntities),
        summary: aiResp.summary,
        modelVersion: aiResp.modelVersion,
        status: 'COMPLETED',
        source: 'PYTHON_AI_SERVICE',
      },
    });

    await domainEventBus.publish(
      'AI_ANALYSIS_COMPLETED',
      { incidentId: incident.id, analysis },
      { incidentId: incident.id }
    );

    return analysis;
  }

  async detectCandidateDuplicates(incidentId: string) {
    const prisma = getPrisma();
    const target = await prisma.incident.findUnique({ where: { id: incidentId } });
    if (!target) return [];

    const others = await prisma.incident.findMany({
      where: {
        id: { not: incidentId },
        status: { notIn: ['REJECTED'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    if (others.length === 0) return [];

    const [facilities, roads] = await Promise.all([
      prisma.facility.findMany(),
      prisma.roadSegment.findMany(),
    ]);

    const nearbyInfrastructure = [
      ...facilities.map((f) => ({ code: f.code, name: f.name, latitude: f.latitude, longitude: f.longitude })),
      ...roads
        .filter((r) => !r.code.endsWith('_REV'))
        .map((r) => ({
          code: r.code,
          name: r.name,
          latitude: (r.fromLat + r.toLat) / 2,
          longitude: (r.fromLng + r.toLng) / 2,
        })),
    ];

    const matches = await aiServiceClient.detectDuplicates(
      {
        incidentId: target.id,
        category: target.category,
        description: target.description,
        latitude: target.latitude,
        longitude: target.longitude,
        reportedAt: target.createdAt.toISOString(),
      },
      others.map((o) => ({
        incidentId: o.id,
        category: o.category,
        description: o.description,
        latitude: o.latitude,
        longitude: o.longitude,
        reportedAt: o.createdAt.toISOString(),
      })),
      nearbyInfrastructure
    );

    const effectiveMatches =
      matches ??
      others
        .map((o) => {
          const dist = haversineKm(target.latitude, target.longitude, o.latitude, o.longitude);
          const sameCat = target.category === o.category;
          const score = Number(Math.max(0, (sameCat ? 0.45 : 0.1) + Math.max(0, 0.55 - dist * 0.2)).toFixed(2));
          return {
            candidateIncidentId: o.id,
            similarityScore: score,
            spatialDistanceKm: Number(dist.toFixed(2)),
            timeDeltaMinutes: Math.round(Math.abs(target.createdAt.getTime() - o.createdAt.getTime()) / 60000),
            textSimilarity: 0,
            categoryMatch: sameCat,
            sharedInfrastructure: [],
            reason: `Spatial fallback match (${dist.toFixed(2)} km apart, sameCategory=${sameCat})`,
          };
        })
        .filter((m) => m.similarityScore >= 0.45);

    const createdRelations = [];
    for (const m of effectiveMatches) {
      if (m.similarityScore < 0.4) continue;
      const relation = await prisma.incidentRelation.upsert({
        where: {
          sourceIncidentId_targetIncidentId_relationType: {
            sourceIncidentId: target.id,
            targetIncidentId: m.candidateIncidentId,
            relationType: 'POTENTIAL_DUPLICATE',
          },
        },
        update: {
          similarityScore: m.similarityScore,
          reason: m.reason,
        },
        create: {
          sourceIncidentId: target.id,
          targetIncidentId: m.candidateIncidentId,
          relationType: 'POTENTIAL_DUPLICATE',
          similarityScore: m.similarityScore,
          reason: m.reason,
          reviewStatus: 'PENDING_REVIEW',
          status: 'ACTIVE',
          source: matches ? 'AI_DUPLICATE_DETECTOR' : 'SPATIAL_FALLBACK_DETECTOR',
        },
      });
      createdRelations.push(relation);
    }

    return createdRelations;
  }

  async listDuplicateCandidates(incidentId: string) {
    const prisma = getPrisma();
    return prisma.incidentRelation.findMany({
      where: {
        OR: [{ sourceIncidentId: incidentId }, { targetIncidentId: incidentId }],
      },
      include: {
        sourceIncident: { select: { id: true, trackingCode: true, title: true, category: true, description: true, status: true, createdAt: true } },
        targetIncident: { select: { id: true, trackingCode: true, title: true, category: true, description: true, status: true, createdAt: true } },
        reviewedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { similarityScore: 'desc' },
    });
  }

  async confirmOrRejectRelation(
    incidentId: string,
    input: {
      targetIncidentId: string;
      relationType: 'CONFIRMED_DUPLICATE' | 'RELATED_CASCADE' | 'RELATED_PROXIMITY';
      reviewStatus: 'CONFIRMED' | 'REJECTED';
      reason?: string;
    },
    actor: AuthPayload
  ) {
    const prisma = getPrisma();
    const [src, tgt] = await Promise.all([
      prisma.incident.findUnique({ where: { id: incidentId } }),
      prisma.incident.findUnique({ where: { id: input.targetIncidentId } }),
    ]);

    if (!src || !tgt) {
      throw new AppError(404, 'INCIDENT_NOT_FOUND', 'One or both incidents not found');
    }

    const relation = await prisma.incidentRelation.upsert({
      where: {
        sourceIncidentId_targetIncidentId_relationType: {
          sourceIncidentId: incidentId,
          targetIncidentId: input.targetIncidentId,
          relationType: input.relationType,
        },
      },
      update: {
        reviewStatus: input.reviewStatus,
        reviewedById: actor.userId,
        reason: input.reason ?? `Operator ${input.reviewStatus} relation`,
      },
      create: {
        sourceIncidentId: incidentId,
        targetIncidentId: input.targetIncidentId,
        relationType: input.relationType,
        similarityScore: 0.9,
        reason: input.reason ?? `Operator ${input.reviewStatus} relation`,
        reviewStatus: input.reviewStatus,
        reviewedById: actor.userId,
        status: 'ACTIVE',
        source: 'OPERATOR_REVIEW',
      },
    });

    // Also mark any PENDING POTENTIAL_DUPLICATE between these two as reviewed
    await prisma.incidentRelation.updateMany({
      where: {
        sourceIncidentId: incidentId,
        targetIncidentId: input.targetIncidentId,
        relationType: 'POTENTIAL_DUPLICATE',
      },
      data: {
        reviewStatus: input.reviewStatus,
        reviewedById: actor.userId,
      },
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: `INCIDENT_RELATION_${input.reviewStatus}`,
      entityType: 'INCIDENT_RELATION',
      entityId: relation.id,
      incidentId,
      after: relation,
      source: 'INCIDENT_SERVICE',
    });

    if (input.reviewStatus === 'CONFIRMED') {
      await notificationService.create({
        recipientRole: 'OPERATOR',
        incidentId,
        type: 'INCIDENT_RELATION_CONFIRMED',
        severity: 'INFO',
        title: `Confirmed ${input.relationType}: ${src.trackingCode} <-> ${tgt.trackingCode}`,
        message: 'Both original reports remain preserved; linked in Dynamic Event Graph.',
        source: 'INCIDENT_SERVICE',
      });

      await domainEventBus.publish(
        'INCIDENT_RELATION_CREATED',
        {
          sourceIncidentId: incidentId,
          targetIncidentId: input.targetIncidentId,
          relationType: input.relationType,
          similarityScore: relation.similarityScore,
        },
        { actorId: actor.userId, incidentId }
      );
    }

    return relation;
  }

  async listIncidents(actor: AuthPayload, filters?: { status?: string; category?: string }) {
    const prisma = getPrisma();
    const where: Record<string, unknown> = {};
    if (filters?.status) where.status = filters.status;
    if (filters?.category) where.category = filters.category;

    // Citizens only see incidents they submitted
    if (actor.role === 'CITIZEN') {
      where.createdById = actor.userId;
    }

    return prisma.incident.findMany({
      where,
      include: {
        createdBy: { select: { id: true, name: true, email: true, role: true } },
        verifiedBy: { select: { id: true, name: true, role: true } },
        analyses: { orderBy: { createdAt: 'desc' }, take: 1 },
        attachments: true,
        _count: {
          select: {
            reports: true,
            assignments: true,
            riskAssessments: true,
            sourceRelations: true,
            targetRelations: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getIncidentById(id: string, actor: AuthPayload) {
    const prisma = getPrisma();
    const incident = await prisma.incident.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true, email: true, role: true } },
        verifiedBy: { select: { id: true, name: true, role: true } },
        reports: { orderBy: { createdAt: 'asc' } },
        attachments: true,
        analyses: { orderBy: { createdAt: 'desc' } },
        sourceRelations: {
          include: {
            targetIncident: { select: { id: true, trackingCode: true, title: true, category: true, status: true } },
          },
        },
        targetRelations: {
          include: {
            sourceIncident: { select: { id: true, trackingCode: true, title: true, category: true, status: true } },
          },
        },
        statusHistory: {
          include: { changedBy: { select: { id: true, name: true, role: true } } },
          orderBy: { createdAt: 'asc' },
        },
        assignments: {
          include: {
            resource: true,
            routeCalculation: true,
            responder: { select: { id: true, name: true, unitCode: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        riskAssessments: { orderBy: { riskScore: 'desc' } },
      },
    });

    if (!incident) {
      throw new AppError(404, 'INCIDENT_NOT_FOUND', `Incident ${id} was not found`);
    }

    if (actor.role === 'CITIZEN' && incident.createdById !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'Citizens can only inspect their own submitted incidents');
    }

    return incident;
  }

  async getPublicTrackingByCode(trackingCode: string) {
    const prisma = getPrisma();
    const normalized = trackingCode.trim().toUpperCase();
    const incident = await prisma.incident.findUnique({
      where: { trackingCode: normalized },
      select: {
        id: true,
        trackingCode: true,
        title: true,
        category: true,
        severity: true,
        status: true,
        address: true,
        createdAt: true,
        updatedAt: true,
        statusHistory: {
          select: {
            id: true,
            toStatus: true,
            reason: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        assignments: {
          where: { status: { in: ['APPROVED', 'ACCEPTED', 'EN_ROUTE', 'ON_SITE', 'COMPLETED'] } },
          select: {
            id: true,
            status: true,
            estimatedArrivalMinutes: true,
            resource: { select: { name: true, resourceType: true } },
          },
        },
      },
    });

    if (!incident) {
      throw new AppError(404, 'TRACKING_NOT_FOUND', `No SOS or incident found for code ${normalized}`);
    }
    return incident;
  }

  async transitionStatus(
    id: string,
    targetStatus: IncidentStatus,
    actor: AuthPayload,
    options?: {
      reason?: string;
      verifiedCategory?: string;
      verifiedSeverity?: string;
      ipAddress?: string;
    }
  ) {
    const prisma = getPrisma();
    const existing = await prisma.incident.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'INCIDENT_NOT_FOUND', `Incident ${id} was not found`);
    }

    const currentStatus = existing.status as IncidentStatus;
    const allowedNext = ALLOWED_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(targetStatus)) {
      throw new AppError(
        400,
        'INVALID_STATE_TRANSITION',
        `Cannot transition incident from '${currentStatus}' to '${targetStatus}'. Allowed: ${allowedNext.join(', ') || 'none'}`
      );
    }

    const permittedRoles = TRANSITION_ROLES[targetStatus] || [];
    if (actor.role !== 'ADMIN' && !permittedRoles.includes(actor.role)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        `Role '${actor.role}' is not permitted to transition incident to '${targetStatus}'`
      );
    }

    const updateData: Record<string, unknown> = {
      status: targetStatus,
    };

    if (targetStatus === 'VERIFIED') {
      updateData.verifiedById = actor.userId;
      updateData.verifiedAt = new Date();
      if (options?.verifiedCategory) updateData.category = options.verifiedCategory.toUpperCase();
      if (options?.verifiedSeverity) updateData.severity = options.verifiedSeverity.toUpperCase();
    }

    if (targetStatus === 'RESOLVED') {
      updateData.resolvedAt = new Date();
    }

    const updated = await prisma.$transaction(async (tx) => {
      const inc = await tx.incident.update({
        where: { id },
        data: updateData,
      });

      await tx.statusHistory.create({
        data: {
          entityType: 'INCIDENT',
          entityId: id,
          incidentId: id,
          fromStatus: currentStatus,
          toStatus: targetStatus,
          changedById: actor.userId,
          reason: options?.reason ?? `Transitioned to ${targetStatus}`,
          source: 'STATE_MACHINE',
        },
      });

      return inc;
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: `INCIDENT_${targetStatus}`,
      entityType: 'INCIDENT',
      entityId: id,
      incidentId: id,
      before: { status: currentStatus, category: existing.category, severity: existing.severity },
      after: { status: updated.status, category: updated.category, severity: updated.severity, reason: options?.reason },
      ipAddress: options?.ipAddress,
      source: 'INCIDENT_SERVICE',
    });

    await notificationService.create({
      recipientUserId: existing.createdById,
      incidentId: id,
      type: 'INCIDENT_STATUS_CHANGED',
      severity: 'INFO',
      title: `Incident ${existing.trackingCode} is now ${targetStatus}`,
      message: options?.reason || `Status updated from ${currentStatus} to ${targetStatus}`,
      payload: { incidentId: id, fromStatus: currentStatus, toStatus: targetStatus },
      source: 'INCIDENT_SERVICE',
    });

    await domainEventBus.publish(
      'INCIDENT_STATUS_CHANGED',
      {
        incident: updated,
        fromStatus: currentStatus,
        toStatus: targetStatus,
        createdById: existing.createdById,
      },
      { actorId: actor.userId, incidentId: id }
    );

    return this.getIncidentById(id, actor);
  }

  async addFollowUpNote(id: string, note: string, actor: AuthPayload, ipAddress?: string) {
    const prisma = getPrisma();
    const existing = await prisma.incident.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'INCIDENT_NOT_FOUND', `Incident ${id} was not found`);
    }
    if (actor.role === 'CITIZEN' && existing.createdById !== actor.userId) {
      throw new AppError(403, 'FORBIDDEN', 'Citizens can only update their own incidents');
    }

    const cleanNote = note.trim();
    const entry = await prisma.statusHistory.create({
      data: {
        entityType: 'INCIDENT',
        entityId: id,
        incidentId: id,
        fromStatus: existing.status,
        toStatus: existing.status,
        changedById: actor.userId,
        reason: `[NOTE - ${actor.role}] ${cleanNote}`,
        source: actor.role === 'FIELD_RESPONDER' ? 'FIELD_APP' : 'USER_FOLLOWUP',
      },
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'INCIDENT_NOTE_ADDED',
      entityType: 'INCIDENT',
      entityId: id,
      incidentId: id,
      after: { note: cleanNote },
      ipAddress,
      source: 'INCIDENT_SERVICE',
    });

    await notificationService.create({
      recipientRole: actor.role === 'CITIZEN' ? 'OPERATOR' : undefined,
      recipientUserId: actor.role !== 'CITIZEN' ? existing.createdById : undefined,
      incidentId: id,
      type: 'INCIDENT_NOTE_ADDED',
      severity: 'INFO',
      title: `Update on ${existing.trackingCode}`,
      message: cleanNote,
      payload: { incidentId: id, noteId: entry.id },
      source: 'INCIDENT_SERVICE',
    });

    await domainEventBus.publish(
      'INCIDENT_STATUS_CHANGED',
      { incident: existing, note: cleanNote, noteId: entry.id },
      { actorId: actor.userId, incidentId: id }
    );

    return this.getIncidentById(id, actor);
  }
}

export const incidentService = new IncidentService();
