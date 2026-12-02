import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initDatabase, closeDatabase, getPrisma } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';

const app = createApp();

describe('Multi-Hazard Unified Architecture E2E: Fire, Accident, Medical, Civic & Simulation Reuse', () => {
  let citizenToken = '';
  let operatorToken = '';
  let dispatcherToken = '';
  let responder2Token = '';
  let responder3Token = '';
  let responder4Token = '';
  const cleanupIncidentIds: string[] = [];

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL' },
    });
    await prisma.resource.updateMany({ data: { status: 'AVAILABLE' } });

    const [c, op, disp, r2, r3, r4] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: 'citizen@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'operator@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'dispatcher@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'responder2@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'responder3@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'responder4@aura.local', password: 'AuraPass123!' }),
    ]);

    citizenToken = c.body.data.token;
    operatorToken = op.body.data.token;
    dispatcherToken = disp.body.data.token;
    responder2Token = r2.body.data.token;
    responder3Token = r3.body.data.token;
    responder4Token = r4.body.data.token;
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

  async function runUnifiedWorkflow(params: {
    category: string;
    description: string;
    severity: 'MEDIUM' | 'HIGH' | 'CRITICAL';
    latitude: number;
    longitude: number;
    source?: string;
    expectedResourceCode: string;
    responderToken: string;
  }) {
    // 1. User Input -> Backend + DB -> AI Analysis
    const createRes = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        category: params.category,
        description: params.description,
        severity: params.severity,
        latitude: params.latitude,
        longitude: params.longitude,
        source: params.source,
      });
    expect(createRes.status).toBe(201);
    const incId = createRes.body.data.id;
    cleanupIncidentIds.push(incId);
    expect(createRes.body.data.analyses[0].predictedCategory).toBe(params.category);

    // 2. Operator Verification -> Dynamic Event Graph -> Risk & Cascade Analysis
    const verifyRes = await request(app)
      .patch(`/api/v1/incidents/${incId}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'VERIFIED', reason: `Verified ${params.category} report` });
    expect(verifyRes.status).toBe(200);

    const chainRes = await request(app)
      .get(`/api/v1/graph/entity/${incId}/chain`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(chainRes.status).toBe(200);
    expect(chainRes.body.data.edges.length).toBeGreaterThanOrEqual(1);

    const risksRes = await request(app)
      .get(`/api/v1/risks?incidentId=${incId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(risksRes.status).toBe(200);
    expect(risksRes.body.data.length).toBeGreaterThanOrEqual(1);

    // 3. Route Optimization + Resource Allocation -> Human Approval
    const recRes = await request(app)
      .post(`/api/v1/assignments/recommend/${incId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`);
    expect(recRes.status).toBe(201);
    expect(recRes.body.data.shortage).toBe(false);

    const targetRec = recRes.body.data.recommendations.find(
      (r: { resource: { code: string } }) => r.resource.code === params.expectedResourceCode
    );
    expect(targetRec).toBeTruthy();

    const approveRes = await request(app)
      .post(`/api/v1/assignments/${targetRec.id}/approve`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ notes: `Approved ${params.expectedResourceCode}` });
    expect(approveRes.status).toBe(200);

    // 4. Field Response -> Status Feedback -> Resolution -> Audit
    const acceptRes = await request(app)
      .patch(`/api/v1/assignments/${targetRec.id}/respond`)
      .set('Authorization', `Bearer ${params.responderToken}`)
      .send({ action: 'ACCEPT', notes: 'Dispatched' });
    expect(acceptRes.status).toBe(200);

    const completeRes = await request(app)
      .patch(`/api/v1/assignments/${targetRec.id}/respond`)
      .set('Authorization', `Bearer ${params.responderToken}`)
      .send({ action: 'COMPLETE', notes: 'Field mitigation complete' });
    expect(completeRes.status).toBe(200);

    const resolveRes = await request(app)
      .patch(`/api/v1/incidents/${incId}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'RESOLVED', reason: 'Resolved after field completion' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('RESOLVED');
  }

  it('executes complete unified pipeline for FIRE (RES-FIRE-04)', async () => {
    await runUnifiedWorkflow({
      category: 'FIRE',
      description: 'Warehouse fire flames and heavy smoke near highway corridor and power lines.',
      severity: 'CRITICAL',
      latitude: 37.7745,
      longitude: -122.4185,
      expectedResourceCode: 'RES-FIRE-04',
      responderToken: responder4Token,
    });
  });

  it('executes complete unified pipeline for ACCIDENT (RES-MED-02 or RES-FIRE-04)', async () => {
    await runUnifiedWorkflow({
      category: 'ACCIDENT',
      description: 'Multi vehicle collision car crash overturned truck blocking highway lane with injured passengers.',
      severity: 'HIGH',
      latitude: 37.7755,
      longitude: -122.4100,
      expectedResourceCode: 'RES-MED-02',
      responderToken: responder2Token,
    });
  });

  it('executes complete unified pipeline for MEDICAL emergency (RES-MED-02)', async () => {
    await runUnifiedWorkflow({
      category: 'MEDICAL',
      description: 'Urgent cardiac trauma patient requiring ambulance hospital evacuation.',
      severity: 'CRITICAL',
      latitude: 37.777,
      longitude: -122.404,
      expectedResourceCode: 'RES-MED-02',
      responderToken: responder2Token,
    });
  });

  it('executes complete unified pipeline for CIVIC_INFRASTRUCTURE complaint (RES-UTIL-03)', async () => {
    await runUnifiedWorkflow({
      category: 'CIVIC_INFRASTRUCTURE',
      description: 'Broken water main pipe burst and streetlight failure near civic plaza drainage grate.',
      severity: 'MEDIUM',
      latitude: 37.781,
      longitude: -122.420,
      source: 'CIVIC_PORTAL',
      expectedResourceCode: 'RES-UTIL-03',
      responderToken: responder3Token,
    });
  });

  it('verifies isolated simulation reuses Graph, Risk, Routing, and Allocation without altering live state', async () => {
    const prisma = getPrisma();
    const roadCountBefore = await prisma.roadSegment.count({ where: { closureStatus: 'OPEN' } });
    const riskCountBefore = await prisma.riskAssessment.count();

    const simRes = await request(app)
      .post('/api/v1/simulations')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'Full Engine Reuse Flood Simulation',
        description: 'Tests graph + risk + routing + allocation reuse',
        hypotheticalEvents: [{ type: 'FLOOD_INCIDENT', roadCode: 'ROAD_104', severity: 'CRITICAL' }],
      });

    expect(simRes.status).toBe(201);
    const simMetrics = JSON.parse(simRes.body.data.result.simulatedMetricsJson);
    expect(simMetrics.isSimulated).toBe(true);
    expect(simMetrics.cascadeRiskCount).toBeGreaterThanOrEqual(1);
    expect(simMetrics.simulatedAllocations.length).toBeGreaterThanOrEqual(1);

    // Live tables must be completely untouched
    expect(await prisma.roadSegment.count({ where: { closureStatus: 'OPEN' } })).toBe(roadCountBefore);
    expect(await prisma.riskAssessment.count()).toBe(riskCountBefore);
  });
});
