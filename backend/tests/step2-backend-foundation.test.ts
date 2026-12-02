import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initDatabase, closeDatabase, getPrisma } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';

const app = createApp();

describe('Step 1 & Step 2: Backend Foundation, Auth, RBAC, Validation & Incident API Acceptance', () => {
  let citizenToken = '';
  let citizen2Token = '';
  let operatorToken = '';
  let createdIncidentId = '';

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);

    const [c1, c2, op] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: 'citizen@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'citizen2@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'operator@aura.local', password: 'AuraPass123!' }),
    ]);

    citizenToken = c1.body.data.token;
    citizen2Token = c2.body.data.token;
    operatorToken = op.body.data.token;
  });

  afterAll(async () => {
    if (createdIncidentId) {
      const prisma = getPrisma();
      await prisma.incident.deleteMany({ where: { id: createdIncidentId } });
    }
    await closeDatabase();
  });

  it('returns healthy status and API docs manifest', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.data.database).toBe('UP');

    const docs = await request(app).get('/api/v1/docs');
    expect(docs.status).toBe(200);
    expect(docs.body.data.endpoints.length).toBeGreaterThan(20);
  });

  it('rejects unauthenticated requests and invalid credentials with 401', async () => {
    const unauth = await request(app).get('/api/v1/incidents');
    expect(unauth.status).toBe(401);

    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'citizen@aura.local', password: 'WrongPassword!' });
    expect(badLogin.status).toBe(401);
  });

  it('validates coordinates and rejects malformed incident submissions with 400', async () => {
    const res = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        category: 'FLOOD',
        description: 'Testing invalid coordinates',
        latitude: 145.0, // invalid latitude
        longitude: -122.4,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('creates an incident via API and retrieves the exact same record with matching Incident ID', async () => {
    const createRes = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .field('category', 'FLOOD')
      .field('description', 'Water overflowing storm drain on Riverfront Arterial Hwy near N2.')
      .field('severity', 'HIGH')
      .field('latitude', '37.7742')
      .field('longitude', '-122.4210')
      .field('address', 'Riverfront Arterial near N2')
      .attach('attachments', Buffer.from('simulated-flood-photo-bytes'), {
        filename: 'flood-evidence.png',
        contentType: 'image/png',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    createdIncidentId = createRes.body.data.id;
    expect(createdIncidentId).toBeTruthy();
    expect(createRes.body.data.trackingCode).toMatch(/^AURA-/);
    expect(createRes.body.data.attachments).toHaveLength(1);
    expect(createRes.body.data.attachments[0].incidentId).toBe(createdIncidentId);

    // Retrieve exact same incident via API as creator and as operator
    const citizenGet = await request(app)
      .get(`/api/v1/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(citizenGet.status).toBe(200);
    expect(citizenGet.body.data.id).toBe(createdIncidentId);
    expect(citizenGet.body.data.reports[0].incidentId).toBe(createdIncidentId);
    expect(citizenGet.body.data.statusHistory[0].toStatus).toBe('SUBMITTED');

    const operatorGet = await request(app)
      .get(`/api/v1/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(operatorGet.status).toBe(200);
    expect(operatorGet.body.data.id).toBe(createdIncidentId);
  });

  it('enforces RBAC: rejects unauthorized roles and cross-citizen access with 403', async () => {
    // Citizen2 cannot read Citizen1's incident
    const crossRead = await request(app)
      .get(`/api/v1/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${citizen2Token}`);
    expect(crossRead.status).toBe(403);

    // Citizen cannot transition incident status
    const citizenVerify = await request(app)
      .patch(`/api/v1/incidents/${createdIncidentId}/transition`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ status: 'VERIFIED' });
    expect(citizenVerify.status).toBe(403);

    // Citizen cannot query audit logs
    const citizenAudit = await request(app)
      .get('/api/v1/audit')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(citizenAudit.status).toBe(403);

    // Operator CAN query audit logs
    const opAudit = await request(app)
      .get(`/api/v1/audit?incidentId=${createdIncidentId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(opAudit.status).toBe(200);
    expect(opAudit.body.data.length).toBeGreaterThanOrEqual(1);
  });
});
