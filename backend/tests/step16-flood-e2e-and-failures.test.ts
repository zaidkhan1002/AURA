import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initDatabase, closeDatabase, getPrisma } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';
import { aiServiceClient } from '../src/services/AIServiceClient';
import { errorHandler } from '../src/middleware/errorHandler';

const app = createApp();

describe('Step 16: Full 18-Step Flood E2E Scenario & Failure Resilience Suite', () => {
  let citizenToken = '';
  let citizen2Token = '';
  let operatorToken = '';
  let dispatcherToken = '';
  let responder1Token = '';
  const cleanupIncidentIds: string[] = [];

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL' },
    });
    await prisma.resource.updateMany({ data: { status: 'AVAILABLE' } });

    const [c1, c2, op, disp, r1] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: 'citizen@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'citizen2@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'operator@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'dispatcher@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'responder1@aura.local', password: 'AuraPass123!' }),
    ]);

    citizenToken = c1.body.data.token;
    citizen2Token = c2.body.data.token;
    operatorToken = op.body.data.token;
    dispatcherToken = disp.body.data.token;
    responder1Token = r1.body.data.token;
  });

  afterAll(async () => {
    const prisma = getPrisma();
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL' },
    });
    await prisma.resource.updateMany({ data: { status: 'AVAILABLE' } });
    if (cleanupIncidentIds.length > 0) {
      await prisma.incident.deleteMany({ where: { id: { in: cleanupIncidentIds } } });
    }
    await closeDatabase();
  });

  it('executes the complete 18-step FLOODING NEAR A MAJOR ROAD operational workflow', async () => {
    const prisma = getPrisma();

    // 1–4. Citizen submits flood report; Backend stores incident; AI classifies/flags; Duplicate check runs
    const report1 = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        category: 'FLOOD',
        description: 'Severe flash flooding across Riverfront Arterial Hwy ROAD_104 blocking hospital corridor.',
        severity: 'HIGH',
        latitude: 37.7745,
        longitude: -122.4185,
        address: 'Riverfront Arterial Hwy (N2-N3)',
      });
    expect(report1.status).toBe(201);
    const incId = report1.body.data.id;
    cleanupIncidentIds.push(incId);
    expect(report1.body.data.analyses.length).toBeGreaterThanOrEqual(1);

    // Second nearby citizen submits overlapping report -> Duplicate detector flags candidate
    const report2 = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen2Token}`)
      .send({
        category: 'FLOOD',
        description: 'Deep flood water blocking Riverfront Arterial Hwy near Central Crossing.',
        severity: 'HIGH',
        latitude: 37.7746,
        longitude: -122.4184,
      });
    expect(report2.status).toBe(201);
    cleanupIncidentIds.push(report2.body.data.id);

    const dupCandidates = await request(app)
      .get(`/api/v1/incidents/${report2.body.data.id}/duplicates`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(dupCandidates.status).toBe(200);
    expect(dupCandidates.body.data.length).toBeGreaterThanOrEqual(1);

    // 5–7. Operator verifies incident -> Event Graph links flood -> Risk Engine produces inferred cascade alerts
    const verifyRes = await request(app)
      .patch(`/api/v1/incidents/${incId}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'VERIFIED', reason: 'Verified via city flood sensor and overlapping citizen reports' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.status).toBe('VERIFIED');

    const graphChain = await request(app)
      .get(`/api/v1/graph/entity/${incId}/chain`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(graphChain.status).toBe(200);
    expect(graphChain.body.data.chains.length).toBeGreaterThanOrEqual(1);

    const risks = await request(app)
      .get(`/api/v1/risks?incidentId=${incId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(risks.status).toBe(200);
    expect(risks.body.data.length).toBeGreaterThanOrEqual(1);

    // 8–9. Authorized operator marks ROAD_104 closed -> Routing recalculates alternative paths
    const road104 = await prisma.roadSegment.findUniqueOrThrow({ where: { code: 'ROAD_104' } });
    const closeRoad = await request(app)
      .patch(`/api/v1/roads/${road104.id}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ closureStatus: 'CLOSED', condition: 'FLOODED', incidentId: incId, reason: 'Confirmed submerged roadway' });
    expect(closeRoad.status).toBe(200);

    const routeRes = await request(app)
      .post('/api/v1/routes/calculate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ startNodeCode: 'N1', endNodeCode: 'N6', algorithm: 'ASTAR' });
    expect(routeRes.status).toBe(200);
    expect(routeRes.body.data.primary.found).toBe(true);
    expect(routeRes.body.data.primary.segmentCodes).not.toContain('ROAD_104');

    // 10–12. Resource engine recommends available responders -> Dispatcher approves assignment
    const recRes = await request(app)
      .post(`/api/v1/assignments/recommend/${incId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`);
    expect(recRes.status).toBe(201);
    expect(recRes.body.data.recommendations.length).toBeGreaterThanOrEqual(1);

    const boatAssignment = recRes.body.data.recommendations.find(
      (r: { resource: { code: string } }) => r.resource.code === 'RES-BOAT-01'
    );
    expect(boatAssignment).toBeTruthy();

    const approveRes = await request(app)
      .post(`/api/v1/assignments/${boatAssignment.id}/approve`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ notes: 'Priority swift-water rescue dispatch' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('APPROVED');

    // 13–16. Field team receives task, accepts, submits progress update, completes
    const fieldTasks = await request(app)
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${responder1Token}`);
    expect(fieldTasks.body.data.some((a: { id: string }) => a.id === boatAssignment.id)).toBe(true);

    const acceptRes = await request(app)
      .patch(`/api/v1/assignments/${boatAssignment.id}/respond`)
      .set('Authorization', `Bearer ${responder1Token}`)
      .send({ action: 'ACCEPT', notes: 'En route via Northern Bypass' });
    expect(acceptRes.status).toBe(200);

    const onSiteRes = await request(app)
      .patch(`/api/v1/assignments/${boatAssignment.id}/respond`)
      .set('Authorization', `Bearer ${responder1Token}`)
      .send({ action: 'ON_SITE', notes: 'Clearing storm drains and assisting stranded motorists' });
    expect(onSiteRes.status).toBe(200);

    const completeRes = await request(app)
      .patch(`/api/v1/assignments/${boatAssignment.id}/respond`)
      .set('Authorization', `Bearer ${responder1Token}`)
      .send({ action: 'COMPLETE', notes: 'Area evacuated and drainage restored' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe('COMPLETED');

    // 17–18. Authorized operator resolves incident; Audit trail captures entire lifecycle
    const resolveRes = await request(app)
      .patch(`/api/v1/incidents/${incId}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'RESOLVED', reason: 'Field team completed flood mitigation' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('RESOLVED');

    const auditRes = await request(app)
      .get(`/api/v1/audit?incidentId=${incId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.data.map((l: { action: string }) => l.action);
    expect(actions).toContain('INCIDENT_CREATED');
    expect(actions).toContain('INCIDENT_VERIFIED');
    expect(actions).toContain('ASSIGNMENT_APPROVED');
    expect(actions).toContain('ASSIGNMENT_COMPLETE');
    expect(actions).toContain('INCIDENT_RESOLVED');
  });

  it('handles failure scenarios gracefully (no resource, no route, duplicate API submission, conflicting reports)', async () => {
    const prisma = getPrisma();

    // Failure A: Duplicate API submission via Idempotency-Key returns exact same Incident ID
    const idem = `api-dup-${Date.now()}`;
    const first = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .set('Idempotency-Key', idem)
      .send({
        category: 'FIRE',
        description: 'Smoke visible near South Harbor warehouse.',
        severity: 'MEDIUM',
        latitude: 37.767,
        longitude: -122.414,
      });
    expect(first.status).toBe(201);
    cleanupIncidentIds.push(first.body.data.id);

    const duplicate = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .set('Idempotency-Key', idem)
      .send({
        category: 'FIRE',
        description: 'Smoke visible near South Harbor warehouse.',
        severity: 'MEDIUM',
        latitude: 37.767,
        longitude: -122.414,
      });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.meta.deduplicated).toBe(true);
    expect(duplicate.body.data.id).toBe(first.body.data.id);

    // Failure B: No suitable resource available -> explicit shortage response
    await request(app)
      .patch(`/api/v1/incidents/${first.body.data.id}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'VERIFIED', reason: 'Verified for shortage check' });

    await prisma.resource.updateMany({ data: { status: 'OFFLINE' } });
    const shortageRes = await request(app)
      .post(`/api/v1/assignments/recommend/${first.body.data.id}`)
      .set('Authorization', `Bearer ${dispatcherToken}`);
    expect(shortageRes.status).toBe(201);
    expect(shortageRes.body.data.shortage).toBe(true);
    expect(shortageRes.body.data.reason).toBe('NO_AVAILABLE_RESOURCES');

    // Failure C: No alternative route exists when all roads are closed -> explicit found: false
    await prisma.roadSegment.updateMany({ data: { closureStatus: 'CLOSED', accessibility: 'BLOCKED' } });
    const noRouteRes = await request(app)
      .post('/api/v1/routes/calculate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ startNodeCode: 'N1', endNodeCode: 'N6', algorithm: 'ASTAR' });
    expect(noRouteRes.status).toBe(200);
    expect(noRouteRes.body.data.primary.found).toBe(false);

    // Failure D: AI service unavailable -> preserves incident and records AI_UNAVAILABLE fallback
    aiServiceClient.setBaseUrl('http://127.0.0.1:59999');
    try {
      const aiDownRes = await request(app)
        .post('/api/v1/incidents')
        .set('Authorization', `Bearer ${citizenToken}`)
        .send({
          category: 'LANDSLIDE',
          description: 'Rocks blocking ridge road while AI service is unreachable.',
          severity: 'HIGH',
          latitude: 37.785,
          longitude: -122.412,
        });
      expect(aiDownRes.status).toBe(201);
      cleanupIncidentIds.push(aiDownRes.body.data.id);
      expect(aiDownRes.body.data.analyses[0].status).toBe('AI_UNAVAILABLE');
      expect(aiDownRes.body.data.analyses[0].needsHumanVerification).toBe(true);
    } finally {
      aiServiceClient.setBaseUrl(undefined);
    }

    // Failure E: Database connection lost (Prisma P1001) -> centralized error handler returns 503 DATABASE_UNAVAILABLE
    let capturedStatus = 0;
    let capturedBody: { success?: boolean; error?: { code?: string } } = {};
    const mockRes = {
      status(code: number) {
        capturedStatus = code;
        return this;
      },
      json(body: typeof capturedBody) {
        capturedBody = body;
        return this;
      },
    };
    errorHandler(
      { code: 'P1001', message: 'Can not reach database server' },
      {} as never,
      mockRes as never,
      (() => {}) as never
    );
    expect(capturedStatus).toBe(503);
    expect(capturedBody.success).toBe(false);
    expect(capturedBody.error?.code).toBe('DATABASE_UNAVAILABLE');
  });
});
