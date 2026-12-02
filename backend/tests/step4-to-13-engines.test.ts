import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initDatabase, closeDatabase, getPrisma } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';
import { solveRouteInGraph } from '../src/services/RoadNetworkService';

const app = createApp();

describe('Steps 5–13: State Machine, Graph, Risk, Routing, Allocation, Simulation & Offline Sync', () => {
  let citizenToken = '';
  let operatorToken = '';
  let dispatcherToken = '';
  let responder1Token = '';
  const createdIncidentIds: string[] = [];

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);

    const [c, op, disp, r1] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: 'citizen@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'operator@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'dispatcher@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'responder1@aura.local', password: 'AuraPass123!' }),
    ]);

    citizenToken = c.body.data.token;
    operatorToken = op.body.data.token;
    dispatcherToken = disp.body.data.token;
    responder1Token = r1.body.data.token;
  });

  afterAll(async () => {
    const prisma = getPrisma();
    // Restore seeded road/resource states after tests
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL' },
    });
    await prisma.resource.updateMany({ data: { status: 'AVAILABLE' } });
    if (createdIncidentIds.length > 0) {
      await prisma.incident.deleteMany({ where: { id: { in: createdIncidentIds } } });
    }
    await closeDatabase();
  });

  it('Step 5: enforces incident state machine transitions and rejects arbitrary jumps', async () => {
    const createRes = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        category: 'FLOOD',
        description: 'Storm drain overflow on Riverfront Arterial Hwy.',
        severity: 'HIGH',
        latitude: 37.7744,
        longitude: -122.4185,
      });

    expect(createRes.status).toBe(201);
    const incId = createRes.body.data.id;
    createdIncidentIds.push(incId);

    // Invalid jump: SUBMITTED -> RESOLVED is forbidden
    const badJump = await request(app)
      .patch(`/api/v1/incidents/${incId}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'RESOLVED' });
    expect(badJump.status).toBe(400);
    expect(badJump.body.error.code).toBe('INVALID_STATE_TRANSITION');

    // Valid transition: SUBMITTED -> UNDER_VERIFICATION -> VERIFIED
    const underVer = await request(app)
      .patch(`/api/v1/incidents/${incId}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'UNDER_VERIFICATION', reason: 'Checking field cameras' });
    expect(underVer.status).toBe(200);
    expect(underVer.body.data.status).toBe('UNDER_VERIFICATION');

    const verified = await request(app)
      .patch(`/api/v1/incidents/${incId}/transition`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'VERIFIED', reason: 'Confirmed floodwaters' });
    expect(verified.status).toBe(200);
    expect(verified.body.data.status).toBe('VERIFIED');
    expect(verified.body.data.statusHistory.length).toBeGreaterThanOrEqual(3);
  });

  it('Step 8 & 9: verified incident populates Dynamic Event Graph and triggers Cascade Risk Assessments', async () => {
    const incId = createdIncidentIds[0];

    const chainRes = await request(app)
      .get(`/api/v1/graph/entity/${incId}/chain`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(chainRes.status).toBe(200);
    expect(chainRes.body.data.root).toBeTruthy();
    expect(chainRes.body.data.edges.length).toBeGreaterThanOrEqual(1);

    const riskRes = await request(app)
      .get(`/api/v1/risks?incidentId=${incId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(riskRes.status).toBe(200);
    expect(riskRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(riskRes.body.data[0].isInferred).toBe(true);
  });

  it('Step 10: supports BFS, DFS, Dijkstra, A*, alternatives, and recalculates route when road closes', async () => {
    const prisma = getPrisma();
    const roads = await prisma.roadSegment.findMany();

    for (const algo of ['BFS', 'DFS', 'DIJKSTRA', 'ASTAR'] as const) {
      const path = solveRouteInGraph(roads, 'N1', 'N6', algo);
      expect(path.found).toBe(true);
      expect(path.pathNodes[0]).toBe('N1');
      expect(path.pathNodes[path.pathNodes.length - 1]).toBe('N6');
    }

    // Primary A* from N1 -> N6 uses N1 -> N2 -> N3 -> N6 (ROAD_104)
    const beforeClosure = await request(app)
      .post('/api/v1/routes/calculate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ startNodeCode: 'N1', endNodeCode: 'N6', algorithm: 'ASTAR', includeAlternatives: true });
    expect(beforeClosure.status).toBe(200);
    expect(beforeClosure.body.data.primary.pathNodes).toContain('N2');
    expect(beforeClosure.body.data.alternatives.length).toBeGreaterThanOrEqual(1);

    // Close ROAD_104 and verify route shifts to bypass
    const road104 = roads.find((r) => r.code === 'ROAD_104')!;
    const closeRes = await request(app)
      .patch(`/api/v1/roads/${road104.id}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ closureStatus: 'CLOSED', condition: 'FLOODED', reason: 'Confirmed flood closure' });
    expect(closeRes.status).toBe(200);

    const afterClosure = await request(app)
      .post('/api/v1/routes/calculate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ startNodeCode: 'N1', endNodeCode: 'N6', algorithm: 'ASTAR' });
    expect(afterClosure.status).toBe(200);
    expect(afterClosure.body.data.primary.found).toBe(true);
    expect(afterClosure.body.data.primary.segmentCodes).not.toContain('ROAD_104');

    // Reopen ROAD_104 for subsequent tests
    await request(app)
      .patch(`/api/v1/roads/${road104.id}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ closureStatus: 'OPEN', condition: 'GOOD', reason: 'Reopened for next test' });
  });

  it('Step 11: recommends ranked resources, requires dispatcher approval, dispatches to field team', async () => {
    const incId = createdIncidentIds[0];

    const recRes = await request(app)
      .post(`/api/v1/assignments/recommend/${incId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`);
    expect(recRes.status).toBe(201);
    expect(recRes.body.data.shortage).toBe(false);
    expect(recRes.body.data.recommendations.length).toBeGreaterThanOrEqual(1);

    const boatRec =
      recRes.body.data.recommendations.find((r: { resource: { code: string } }) => r.resource.code === 'RES-BOAT-01') ||
      recRes.body.data.recommendations[0];

    const approveRes = await request(app)
      .post(`/api/v1/assignments/${boatRec.id}/approve`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ notes: 'Dispatching rescue unit' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('APPROVED');

    // Field responder sees assignment & accepts it
    const fieldList = await request(app)
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${responder1Token}`);
    expect(fieldList.status).toBe(200);
    expect(fieldList.body.data.some((a: { id: string }) => a.id === boatRec.id)).toBe(true);

    const acceptRes = await request(app)
      .patch(`/api/v1/assignments/${boatRec.id}/respond`)
      .set('Authorization', `Bearer ${responder1Token}`)
      .send({ action: 'ACCEPT', notes: 'Rolling out from West Depot' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('ACCEPTED');
  });

  it('Step 12: runs isolated disaster simulation without modifying live operational records', async () => {
    const prisma = getPrisma();
    const liveRoadBefore = await prisma.roadSegment.findUniqueOrThrow({ where: { code: 'ROAD_104' } });
    expect(liveRoadBefore.closureStatus).toBe('OPEN');

    const simRes = await request(app)
      .post('/api/v1/simulations')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'Simulated Flood on ROAD_104',
        description: 'Hypothetical closure test',
        hypotheticalEvents: [
          { type: 'FLOOD_INCIDENT', roadCode: 'ROAD_104', severity: 'CRITICAL' },
          { type: 'RESOURCE_UNAVAILABLE', resourceCode: 'RES-BOAT-01' },
        ],
      });

    expect(simRes.status).toBe(201);
    expect(simRes.body.data.result.isSimulated).toBe(true);
    expect(simRes.body.data.result.summary).toContain('[SIMULATED]');

    // Live ROAD_104 must remain untouched
    const liveRoadAfter = await prisma.roadSegment.findUniqueOrThrow({ where: { code: 'ROAD_104' } });
    expect(liveRoadAfter.closureStatus).toBe('OPEN');
  });

  it('Step 13: synchronizes offline reports with attachments idempotently and flags conflicting payload reuse', async () => {
    const idemKey = `offline-idem-${Date.now()}`;
    const payload = {
      category: 'POWER_OUTAGE',
      description: 'Offline queued report: Transformer tripped near Civic Plaza.',
      severity: 'MEDIUM',
      latitude: 37.781,
      longitude: -122.420,
      reportedAt: new Date().toISOString(),
      attachments: [
        {
          fileName: 'offline-transformer.png',
          mimeType: 'image/png',
          base64Data: Buffer.from('offline-image-bytes').toString('base64'),
        },
      ],
    };

    const sync1 = await request(app)
      .post('/api/v1/sync/batch')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        items: [{ idempotencyKey: idemKey, clientLocalId: 'LOCAL-001', entityType: 'INCIDENT_REPORT', payload }],
      });

    expect(sync1.status).toBe(200);
    expect(sync1.body.data.results[0].status).toBe('SYNCED');
    const serverId = sync1.body.data.results[0].serverEntityId;
    createdIncidentIds.push(serverId);

    const syncedIncident = await request(app)
      .get(`/api/v1/incidents/${serverId}`)
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(syncedIncident.status).toBe(200);
    expect(syncedIncident.body.data.attachments).toHaveLength(1);
    expect(syncedIncident.body.data.attachments[0].fileName).toBe('offline-transformer.png');
    expect(syncedIncident.body.data.attachments[0].checksum).toBeTruthy();

    // Replay exact same key & payload => returns same serverEntityId
    const sync2 = await request(app)
      .post('/api/v1/sync/batch')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        items: [{ idempotencyKey: idemKey, clientLocalId: 'LOCAL-001', entityType: 'INCIDENT_REPORT', payload }],
      });
    expect(sync2.body.data.results[0].status).toBe('SYNCED');
    expect(sync2.body.data.results[0].serverEntityId).toBe(serverId);

    // Reuse same key with altered payload => CONFLICT
    const syncConflict = await request(app)
      .post('/api/v1/sync/batch')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        items: [
          {
            idempotencyKey: idemKey,
            clientLocalId: 'LOCAL-001',
            entityType: 'INCIDENT_REPORT',
            payload: { ...payload, description: 'Tampered payload!' },
          },
        ],
      });
    expect(syncConflict.body.data.results[0].status).toBe('CONFLICT');
  });
});
