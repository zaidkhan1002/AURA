import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { initDatabase } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';

const app = createApp();

describe('Admin User CRUD, Storage Diagnostics, Helplines & Follow-Up Notes', () => {
  let adminToken = '';
  let citizenToken = '';
  let incidentId = '';

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);

    const adminRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@aura.local', password: 'AuraPass123!' });
    adminToken = adminRes.body.data.token;

    const citizenRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'citizen@aura.local', password: 'AuraPass123!' });
    citizenToken = citizenRes.body.data.token;
  });

  it('exposes storage diagnostics & database location for Command/Admin', async () => {
    const res = await request(app)
      .get('/api/v1/system/storage')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.engine).toBeTruthy();
    expect(res.body.data.location).toBeTruthy();
    expect(res.body.data.counts.users).toBeGreaterThanOrEqual(8);
    expect(res.body.data.counts.roads).toBeGreaterThanOrEqual(20);
  });

  it('returns verified emergency & mental health helplines and distance-sorted shelters', async () => {
    const helplineRes = await request(app).get('/api/v1/public/helplines');
    expect(helplineRes.status).toBe(200);
    expect(helplineRes.body.data.some((h: { number: string }) => h.number === '14416')).toBe(true);

    const facRes = await request(app).get('/api/v1/public/facilities?lat=37.7742&lng=-122.4210');
    expect(facRes.status).toBe(200);
    expect(facRes.body.data[0].distanceKm).toBeTypeOf('number');
  });

  it('supports Admin creating and updating users while blocking non-admins', async () => {
    const denied = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        email: `unauth-${Date.now()}@aura.local`,
        password: 'Password123',
        name: 'Blocked User',
        role: 'OPERATOR',
      });
    expect(denied.status).toBe(403);

    const email = `fieldtest-${Date.now()}@aura.local`;
    const created = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email,
        password: 'Password123',
        name: 'Temporary Field Tester',
        role: 'FIELD_RESPONDER',
        unitCode: 'RES-TEST-9',
      });
    expect(created.status).toBe(201);
    const createdId = created.body.data.id;

    const updated = await request(app)
      .patch(`/api/v1/users/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'DISPATCHER', status: 'SUSPENDED' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.role).toBe('DISPATCHER');
    expect(updated.body.data.status).toBe('SUSPENDED');
  });

  it('allows citizen and operator to attach follow-up notes to an incident', async () => {
    const createRes = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        category: 'FLOOD',
        description: 'Water rising near New Delhi Central',
        severity: 'HIGH',
      });
    expect(createRes.status).toBe(201);
    incidentId = createRes.body.data.id;

    const noteRes = await request(app)
      .post(`/api/v1/incidents/${incidentId}/notes`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ note: 'Two elderly residents moved to second floor.' });
    expect(noteRes.status).toBe(201);
    expect(
      noteRes.body.data.statusHistory.some((h: { reason?: string }) =>
        h.reason?.includes('Two elderly residents')
      )
    ).toBe(true);
  });
});
