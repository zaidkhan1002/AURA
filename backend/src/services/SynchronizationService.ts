import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getPrisma } from '../config/database';
import { env } from '../config/env';
import { AuthPayload } from '../middleware/auth';
import { domainEventBus } from '../events/domainEventBus';
import { incidentService } from './IncidentService';
import { assignmentService } from './AssignmentService';

const ALLOWED_OFFLINE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/pdf',
  'text/plain',
]);

interface OfflineAttachmentPayload {
  fileName: string;
  mimeType: string;
  base64Data: string;
}

function materializeOfflineAttachments(items?: OfflineAttachmentPayload[]) {
  if (!items || items.length === 0) return [];
  if (!fs.existsSync(env.uploadDir)) {
    fs.mkdirSync(env.uploadDir, { recursive: true });
  }

  const materialized: Array<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storagePath: string;
  }> = [];

  for (const att of items.slice(0, 5)) {
    if (!ALLOWED_OFFLINE_MIMES.has(att.mimeType)) continue;
    const rawBase64 = att.base64Data.includes(',') ? att.base64Data.split(',')[1] : att.base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) continue;

    const ext = path.extname(att.fileName).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10);
    const filePath = path.join(env.uploadDir, `${Date.now()}-${crypto.randomUUID()}${ext}`);
    fs.writeFileSync(filePath, buffer);
    materialized.push({
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: buffer.length,
      storagePath: filePath,
    });
  }

  return materialized;
}

export interface SyncBatchItem {
  idempotencyKey: string;
  clientLocalId: string;
  entityType: 'INCIDENT_REPORT' | 'ASSIGNMENT_UPDATE';
  payload: Record<string, unknown>;
}

export class SynchronizationService {
  private hashPayload(payload: unknown): string {
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  async processBatch(items: SyncBatchItem[], actor: AuthPayload) {
    const prisma = getPrisma();
    const results: Array<{
      clientLocalId: string;
      idempotencyKey: string;
      status: 'SYNCED' | 'CONFLICT' | 'FAILED';
      serverEntityId?: string;
      trackingCode?: string;
      conflictDetails?: string;
    }> = [];

    for (const item of items) {
      const payloadHash = this.hashPayload(item.payload);
      const existingSync = await prisma.syncRecord.findUnique({
        where: { idempotencyKey: item.idempotencyKey },
      });

      if (existingSync) {
        if (existingSync.payloadHash !== payloadHash) {
          await prisma.syncRecord.update({
            where: { id: existingSync.id },
            data: {
              status: 'CONFLICT',
              conflictDetails: 'Idempotency key reused with modified payload',
            },
          });
          results.push({
            clientLocalId: item.clientLocalId,
            idempotencyKey: item.idempotencyKey,
            status: 'CONFLICT',
            serverEntityId: existingSync.serverEntityId ?? undefined,
            conflictDetails: 'Idempotency key reused with modified payload',
          });
        } else {
          let trackingCode: string | undefined;
          if (existingSync.entityType === 'INCIDENT_REPORT' && existingSync.serverEntityId) {
            const inc = await prisma.incident.findUnique({
              where: { id: existingSync.serverEntityId },
              select: { trackingCode: true },
            });
            trackingCode = inc?.trackingCode;
          }
          results.push({
            clientLocalId: item.clientLocalId,
            idempotencyKey: item.idempotencyKey,
            status: 'SYNCED',
            serverEntityId: existingSync.serverEntityId ?? undefined,
            trackingCode,
          });
        }
        continue;
      }

      try {
        if (item.entityType === 'INCIDENT_REPORT') {
          const p = item.payload as {
            category: string;
            description: string;
            severity?: string;
            latitude: number;
            longitude: number;
            address?: string;
            reportedAt?: string;
            attachments?: OfflineAttachmentPayload[];
          };

          const attachments = materializeOfflineAttachments(p.attachments);

          const created = await incidentService.createIncident(
            {
              category: p.category,
              description: p.description,
              severity: p.severity,
              latitude: Number(p.latitude),
              longitude: Number(p.longitude),
              address: p.address,
              reportedAt: p.reportedAt,
              clientLocalId: item.clientLocalId,
              idempotencyKey: item.idempotencyKey,
              source: actor.role === 'FIELD_RESPONDER' ? 'FIELD_OFFLINE_SYNC' : 'CITIZEN_OFFLINE_SYNC',
              attachments,
            },
            actor
          );

          await prisma.syncRecord.create({
            data: {
              idempotencyKey: item.idempotencyKey,
              clientLocalId: item.clientLocalId,
              userId: actor.userId,
              entityType: item.entityType,
              serverEntityId: created.incident.id,
              payloadHash,
              status: 'SYNCED',
              source: 'OFFLINE_SYNC',
            },
          });

          results.push({
            clientLocalId: item.clientLocalId,
            idempotencyKey: item.idempotencyKey,
            status: 'SYNCED',
            serverEntityId: created.incident.id,
            trackingCode: created.incident.trackingCode,
          });
        } else if (item.entityType === 'ASSIGNMENT_UPDATE') {
          const p = item.payload as {
            assignmentId: string;
            action: 'ACCEPT' | 'REJECT' | 'EN_ROUTE' | 'ON_SITE' | 'COMPLETE';
            notes?: string;
          };

          const updated = await assignmentService.respondToAssignment(
            p.assignmentId,
            actor,
            p.action,
            p.notes
          );

          await prisma.syncRecord.create({
            data: {
              idempotencyKey: item.idempotencyKey,
              clientLocalId: item.clientLocalId,
              userId: actor.userId,
              entityType: item.entityType,
              serverEntityId: updated.id,
              payloadHash,
              status: 'SYNCED',
              source: 'OFFLINE_SYNC',
            },
          });

          results.push({
            clientLocalId: item.clientLocalId,
            idempotencyKey: item.idempotencyKey,
            status: 'SYNCED',
            serverEntityId: updated.id,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await prisma.syncRecord.create({
          data: {
            idempotencyKey: item.idempotencyKey,
            clientLocalId: item.clientLocalId,
            userId: actor.userId,
            entityType: item.entityType,
            payloadHash,
            status: 'FAILED',
            conflictDetails: message,
            source: 'OFFLINE_SYNC',
          },
        });
        results.push({
          clientLocalId: item.clientLocalId,
          idempotencyKey: item.idempotencyKey,
          status: 'FAILED',
          conflictDetails: message,
        });
      }
    }

    await domainEventBus.publish(
      'SYNC_COMPLETED',
      { userId: actor.userId, count: results.length, results },
      { actorId: actor.userId }
    );

    return { results };
  }
}

export const synchronizationService = new SynchronizationService();
