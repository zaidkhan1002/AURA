import { getPrisma } from '../config/database';
import { domainEventBus } from '../events/domainEventBus';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';

export interface CreateNotificationInput {
  recipientUserId?: string | null;
  recipientRole?: string | null;
  incidentId?: string | null;
  type: string;
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  payload?: Record<string, unknown>;
  source?: string;
}

export class NotificationService {
  async create(input: CreateNotificationInput) {
    const prisma = getPrisma();
    const notification = await prisma.notification.create({
      data: {
        recipientUserId: input.recipientUserId ?? null,
        recipientRole: input.recipientRole ?? null,
        incidentId: input.incidentId ?? null,
        type: input.type,
        severity: input.severity ?? 'INFO',
        title: input.title,
        message: input.message,
        payloadJson: JSON.stringify(input.payload ?? {}),
        status: 'UNREAD',
        source: input.source ?? 'NOTIFICATION_SERVICE',
      },
    });

    await domainEventBus.publish(
      'NOTIFICATION_CREATED',
      {
        notification,
        recipientUserId: notification.recipientUserId,
        recipientRole: notification.recipientRole,
      },
      { incidentId: notification.incidentId ?? undefined }
    );

    return notification;
  }

  async listForUser(user: AuthPayload) {
    const prisma = getPrisma();
    return prisma.notification.findMany({
      where: {
        OR: [
          { recipientUserId: user.userId },
          { recipientRole: user.role },
          ...(user.role === 'ADMIN' ? [{}] : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markRead(notificationId: string, user: AuthPayload) {
    const prisma = getPrisma();
    const existing = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!existing) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    }
    if (
      user.role !== 'ADMIN' &&
      existing.recipientUserId !== user.userId &&
      existing.recipientRole !== user.role
    ) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot modify another user notification');
    }

    return prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'READ' },
    });
  }
}

export const notificationService = new NotificationService();
