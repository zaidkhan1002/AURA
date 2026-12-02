import { getPrisma } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { auditService } from './AuditService';

export class ResourceService {
  async listFacilities() {
    const prisma = getPrisma();
    return prisma.facility.findMany({
      include: { resources: true },
      orderBy: { code: 'asc' },
    });
  }

  async listResources(filters?: { status?: string; resourceType?: string }) {
    const prisma = getPrisma();
    return prisma.resource.findMany({
      where: {
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.resourceType ? { resourceType: filters.resourceType } : {}),
      },
      include: {
        facility: true,
        assignedTeamUser: { select: { id: true, name: true, email: true, unitCode: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  async updateResourceStatus(
    resourceId: string,
    status: 'AVAILABLE' | 'RESERVED' | 'DISPATCHED' | 'OFFLINE',
    actor: AuthPayload
  ) {
    const prisma = getPrisma();
    const existing = await prisma.resource.findUnique({ where: { id: resourceId } });
    if (!existing) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', `Resource ${resourceId} not found`);
    }

    if (
      actor.role === 'FIELD_RESPONDER' &&
      existing.assignedTeamUserId !== actor.userId
    ) {
      throw new AppError(403, 'FORBIDDEN', 'Field responders can only update their own assigned unit status');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.resource.update({
        where: { id: resourceId },
        data: { status },
      });

      await tx.statusHistory.create({
        data: {
          entityType: 'RESOURCE',
          entityId: resourceId,
          fromStatus: existing.status,
          toStatus: status,
          changedById: actor.userId,
          reason: `Resource status updated by ${actor.role}`,
          source: 'RESOURCE_SERVICE',
        },
      });

      return res;
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'RESOURCE_STATUS_UPDATED',
      entityType: 'RESOURCE',
      entityId: resourceId,
      before: { status: existing.status },
      after: { status: updated.status },
      source: 'RESOURCE_SERVICE',
    });

    return updated;
  }
}

export const resourceService = new ResourceService();
