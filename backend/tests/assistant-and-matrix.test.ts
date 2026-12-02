import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initDatabase, closeDatabase, getPrisma } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';

const app = createApp();

describe('AURA Assistant & Floyd-Warshall All-Pairs Matrix', () => {
  let citizenToken = '';
  let operatorToken = '';

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL', trafficFactor: 1.0 },
    });

    const [c, op] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: 'citizen@aura.local', password: 'AuraPass123!' }),
      request(app).post('/api/v1/auth/login').send({ email: 'operator@aura.local', password: 'AuraPass123!' }),
    ]);
    citizenToken = c.body.data.token;
    operatorToken = op.body.data.token;
  });

  afterAll(async () => {
    const prisma = getPrisma();
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL', trafficFactor: 1.0 },
    });
    await closeDatabase();
  });

  it('computes Floyd-Warshall all-pairs matrix and reflects road closures', async () => {
    const res1 = await request(app)
      .get('/api/v1/routes/matrix')
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(res1.status).toBe(200);
    expect(res1.body.data.algorithm).toBe('FLOYD_WARSHALL');
    expect(res1.body.data.nodes).toContain('N1');
    expect(res1.body.data.nodes).toContain('N6');

    const n1Row1 = res1.body.data.matrix.find((r: { fromNode: string }) => r.fromNode === 'N1');
    const openDist = n1Row1.distancesMinutes['N6'];
    expect(openDist).toBeGreaterThan(0);

    // Close ROAD_104 and confirm shortest path distance from N1 to N6 increases
    const prisma = getPrisma();
    const road104 = await prisma.roadSegment.findUniqueOrThrow({ where: { code: 'ROAD_104' } });
    await request(app)
      .patch(`/api/v1/roads/${road104.id}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ closureStatus: 'CLOSED', condition: 'FLOODED' });

    const res2 = await request(app)
      .get('/api/v1/routes/matrix')
      .set('Authorization', `Bearer ${operatorToken}`);
    const n1Row2 = res2.body.data.matrix.find((r: { fromNode: string }) => r.fromNode === 'N1');
    expect(n1Row2.distancesMinutes['N6']).toBeGreaterThan(openDist);
  });

  it('enforces RBAC and answers operator queries from real DB state', async () => {
    const forbidden = await request(app)
      .post('/api/v1/assistant/query')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ question: 'Which roads are blocked?' });
    expect(forbidden.status).toBe(403);

    const ok = await request(app)
      .post('/api/v1/assistant/query')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ question: 'Which roads are blocked and which units are available?' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.answer).toContain('ROAD_104');
    expect(ok.body.data.answer).toContain('RES-BOAT-01');
    expect(ok.body.data.citations.length).toBeGreaterThanOrEqual(2);
  });
});
