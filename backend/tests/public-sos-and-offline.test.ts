import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initDatabase, closeDatabase, getPrisma } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';

const app = createApp();

describe('Public Emergency SOS (No Registration) & Offline SOS Sync', () => {
  let operatorToken = '';
  const cleanupIncidentIds: string[] = [];

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);
    const op = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'operator@aura.local', password: 'AuraPass123!' });
    operatorToken = op.body.data.token;
  });

  afterAll(async () => {
    if (cleanupIncidentIds.length > 0) {
      const prisma = getPrisma();
      await prisma.incident.deleteMany({ where: { id: { in: cleanupIncidentIds } } });
    }
    await closeDatabase();
  });

  it('allows a trapped person to send an Emergency SOS without registering or logging in', async () => {
    const sosRes = await request(app)
      .post('/api/v1/public/sos')
      .send({
        category: 'FLOOD',
        description: '4 people trapped on 2nd floor, water rising rapidly!',
        severity: 'CRITICAL',
        latitude: 37.7742,
        longitude: -122.4210,
        address: 'Riverfront Lowlands',
        reporterName: 'Riya Sharma',
        reporterPhone: '+91-9876543210',
      });

    expect(sosRes.status).toBe(201);
    expect(sosRes.body.data.id).toBeTruthy();
    expect(sosRes.body.data.trackingCode).toMatch(/^AURA-/);
    cleanupIncidentIds.push(sosRes.body.data.id);

    // Operator immediately sees it in Command Centre
    const opGet = await request(app)
      .get(`/api/v1/incidents/${sosRes.body.data.id}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(opGet.status).toBe(200);
    expect(opGet.body.data.source).toContain('PUBLIC_SOS');
    expect(opGet.body.data.description).toContain('Riya Sharma');

    // Public tracking lookup works without login
    const trackRes = await request(app).get(`/api/v1/public/track/${sosRes.body.data.trackingCode}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.data.trackingCode).toBe(sosRes.body.data.trackingCode);
    expect(trackRes.body.data.status).toBe('SUBMITTED');
  });

  it('syncs offline-queued guest SOS reports idempotently with attachments when signal returns', async () => {
    const idemKey = `public-offline-${Date.now()}`;
    const payload = {
      category: 'FLOOD',
      description: 'Offline SOS: Water inside ground floor, need rescue boat.',
      severity: 'CRITICAL',
      latitude: 37.774,
      longitude: -122.422,
      reportedAt: new Date().toISOString(),
      attachments: [
        {
          fileName: 'offline-sos-photo.png',
          mimeType: 'image/png',
          base64Data: Buffer.from('offline-sos-bytes').toString('base64'),
        },
      ],
    };

    const syncRes = await request(app)
      .post('/api/v1/public/sos/sync')
      .send({
        items: [
          {
            idempotencyKey: idemKey,
            clientLocalId: 'SOS-LOCAL-1',
            entityType: 'INCIDENT_REPORT',
            payload,
          },
        ],
      });

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.results[0].status).toBe('SYNCED');
    expect(syncRes.body.data.results[0].trackingCode).toMatch(/^AURA-/);
    cleanupIncidentIds.push(syncRes.body.data.results[0].serverEntityId);

    // Verify private endpoints still enforce authentication
    const privateRes = await request(app).get('/api/v1/incidents');
    expect(privateRes.status).toBe(401);

    // Verify public facilities endpoint works for offline caching
    const facRes = await request(app).get('/api/v1/public/facilities');
    expect(facRes.status).toBe(200);
    expect(facRes.body.data.length).toBeGreaterThanOrEqual(4);
  });
});
