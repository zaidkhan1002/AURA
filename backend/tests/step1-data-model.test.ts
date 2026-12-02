import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { seedDatabase } from '../prisma/seed';

const prisma = new PrismaClient();

describe('Step 1: Common Data Model & Database Verification', () => {
  beforeAll(async () => {
    await prisma.$connect();
    await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
    await seedDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('verifies all 20 shared data models are accessible in Prisma Client', async () => {
    const counts = await Promise.all([
      prisma.user.count(),
      prisma.incident.count(),
      prisma.incidentReport.count(),
      prisma.incidentAttachment.count(),
      prisma.incidentAnalysis.count(),
      prisma.incidentRelation.count(),
      prisma.roadSegment.count(),
      prisma.facility.count(),
      prisma.resource.count(),
      prisma.assignment.count(),
      prisma.eventGraphNode.count(),
      prisma.eventGraphEdge.count(),
      prisma.riskAssessment.count(),
      prisma.routeCalculation.count(),
      prisma.notification.count(),
      prisma.statusHistory.count(),
      prisma.simulationScenario.count(),
      prisma.simulationResult.count(),
      prisma.syncRecord.count(),
      prisma.auditLog.count(),
    ]);

    expect(counts).toHaveLength(20);
    expect(counts[0]).toBeGreaterThanOrEqual(9); // Users seeded
    expect(counts[6]).toBeGreaterThanOrEqual(24); // RoadSegments seeded
    expect(counts[7]).toBe(4); // Facilities seeded
    expect(counts[8]).toBe(4); // Resources seeded (Boat, Medic, Utility, Fire)
    expect(counts[10]).toBeGreaterThanOrEqual(10); // EventGraphNodes seeded
    expect(counts[11]).toBeGreaterThanOrEqual(9); // EventGraphEdges seeded
  });

  it('creates an Incident with linked Report, StatusHistory, and AuditLog and retrieves exact ID', async () => {
    const citizen = await prisma.user.findUniqueOrThrow({ where: { email: 'citizen@aura.local' } });
    const trackingCode = `AURA-TEST-${Date.now()}`;

    const created = await prisma.$transaction(async (tx) => {
      const incident = await tx.incident.create({
        data: {
          trackingCode,
          title: 'Step 1 Test Flood Incident',
          category: 'FLOOD',
          description: 'Water rising rapidly near Riverfront Arterial.',
          severity: 'HIGH',
          status: 'SUBMITTED',
          latitude: 37.774,
          longitude: -122.420,
          source: 'STEP1_TEST',
          createdById: citizen.id,
        },
      });

      await tx.incidentReport.create({
        data: {
          incidentId: incident.id,
          reporterId: citizen.id,
          rawCategory: 'FLOOD',
          rawDescription: 'Water rising rapidly near Riverfront Arterial.',
          rawSeverity: 'HIGH',
          latitude: 37.774,
          longitude: -122.420,
          source: 'STEP1_TEST',
        },
      });

      await tx.statusHistory.create({
        data: {
          entityType: 'INCIDENT',
          entityId: incident.id,
          incidentId: incident.id,
          fromStatus: null,
          toStatus: 'SUBMITTED',
          changedById: citizen.id,
          reason: 'Initial report submission',
          source: 'STEP1_TEST',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: citizen.id,
          actorRole: citizen.role,
          action: 'INCIDENT_CREATED',
          entityType: 'INCIDENT',
          entityId: incident.id,
          incidentId: incident.id,
          afterJson: JSON.stringify({ id: incident.id, status: incident.status }),
          source: 'STEP1_TEST',
        },
      });

      return incident;
    });

    const retrieved = await prisma.incident.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        reports: true,
        statusHistory: true,
        auditLogs: true,
      },
    });

    expect(retrieved.id).toBe(created.id);
    expect(retrieved.trackingCode).toBe(trackingCode);
    expect(retrieved.reports).toHaveLength(1);
    expect(retrieved.reports[0].incidentId).toBe(created.id);
    expect(retrieved.statusHistory[0].toStatus).toBe('SUBMITTED');
    expect(retrieved.auditLogs[0].action).toBe('INCIDENT_CREATED');

    // Clean up test record
    await prisma.incident.delete({ where: { id: created.id } });
  });
});
