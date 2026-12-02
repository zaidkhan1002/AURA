import { getPrisma } from '../config/database';

export interface AuditInput {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  incidentId?: string | null;
  before?: unknown;
  after?: unknown;
  ipAddress?: string | null;
  source?: string;
}

export class AuditService {
  async record(input: AuditInput) {
    const prisma = getPrisma();
    return prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        incidentId: input.incidentId ?? null,
        beforeJson: input.before !== undefined ? JSON.stringify(input.before) : null,
        afterJson: input.after !== undefined ? JSON.stringify(input.after) : null,
        ipAddress: input.ipAddress ?? null,
        status: 'RECORDED',
        source: input.source || 'BACKEND_SERVICE',
      },
    });
  }

  async listLogs(filters?: { incidentId?: string; entityType?: string; limit?: number }) {
    const prisma = getPrisma();
    return prisma.auditLog.findMany({
      where: {
        ...(filters?.incidentId ? { incidentId: filters.incidentId } : {}),
        ...(filters?.entityType ? { entityType: filters.entityType } : {}),
      },
      include: {
        actor: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: filters?.limit ?? 100,
    });
  }
}

export const auditService = new AuditService();
