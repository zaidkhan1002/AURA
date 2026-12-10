import { Router } from 'express';
import { getDatabaseLocationSummary, getPrisma } from '../../config/database';
import { env } from '../../config/env';
import { authenticate, requireRoles } from '../../middleware/auth';
import { aiServiceClient } from '../../services/AIServiceClient';
import authRoutes from './auth.routes';
import publicRoutes from './public.routes';
import usersRoutes from './users.routes';
import incidentsRoutes from './incidents.routes';
import graphRoutes from './graph.routes';
import risksRoutes from './risks.routes';
import roadsRoutes from './roads.routes';
import routesRoutes from './routes.routes';
import facilitiesRoutes from './facilities.routes';
import resourcesRoutes from './resources.routes';
import assignmentsRoutes from './assignments.routes';
import simulationsRoutes from './simulations.routes';
import notificationsRoutes from './notifications.routes';
import syncRoutes from './sync.routes';
import auditRoutes from './audit.routes';
import assistantRoutes from './assistant.routes';

const router = Router();

router.get('/health', async (_req, res) => {
  const prisma = getPrisma();
  let dbHealthy = false;
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    dbHealthy = true;
  } catch {
    dbHealthy = false;
  }

  const aiHealth = await aiServiceClient.checkHealth();

  res.status(dbHealthy ? 200 : 503).json({
    success: dbHealthy,
    data: {
      service: 'aura-backend',
      version: 'v1',
      status: dbHealthy ? 'HEALTHY' : 'DEGRADED',
      database: dbHealthy ? 'UP' : 'DOWN',
      aiService: aiHealth.available ? 'UP' : 'UNAVAILABLE',
      storage: getDatabaseLocationSummary(),
      timestamp: new Date().toISOString(),
    },
  });
});

router.get('/system/storage', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'ADMIN'), async (_req, res, next) => {
  try {
    const prisma = getPrisma();
    const [users, incidents, reports, attachments, roads, facilities, resources, assignments, auditLogs] =
      await Promise.all([
        prisma.user.count(),
        prisma.incident.count(),
        prisma.incidentReport.count(),
        prisma.incidentAttachment.count(),
        prisma.roadSegment.count(),
        prisma.facility.count(),
        prisma.resource.count(),
        prisma.assignment.count(),
        prisma.auditLog.count(),
      ]);

    res.json({
      success: true,
      data: {
        ...getDatabaseLocationSummary(),
        uploadDir: env.uploadDir,
        aiServiceUrl: env.aiServiceUrl,
        redisConfigured: Boolean(process.env.REDIS_URL),
        counts: {
          users,
          incidents,
          reports,
          attachments,
          roads,
          facilities,
          resources,
          assignments,
          auditLogs,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/docs', (_req, res) => {
  res.json({
    success: true,
    data: {
      openapi: '3.0.3',
      info: {
        title: 'AURA Operational API',
        version: '1.0.0',
        description: 'Unified backend API for Citizen, Command Centre, Field Response, AI, Graph, Risk, Routing, Allocation, and Simulation',
      },
      basePath: '/api/v1',
      endpoints: [
        'GET /api/v1/health',
        'POST /api/v1/public/sos',
        'POST /api/v1/public/sos/sync',
        'GET /api/v1/public/track/:trackingCode',
        'GET /api/v1/public/facilities',
        'POST /api/v1/auth/register',
        'POST /api/v1/auth/login',
        'GET /api/v1/auth/me',
        'GET /api/v1/users',
        'POST /api/v1/incidents',
        'GET /api/v1/incidents',
        'GET /api/v1/incidents/:id',
        'PATCH /api/v1/incidents/:id/transition',
        'POST /api/v1/incidents/:id/analyze',
        'GET /api/v1/incidents/:id/duplicates',
        'POST /api/v1/incidents/:id/relations',
        'GET /api/v1/graph',
        'GET /api/v1/graph/entity/:entityId/chain',
        'GET /api/v1/risks',
        'POST /api/v1/risks/evaluate',
        'GET /api/v1/roads',
        'PATCH /api/v1/roads/:id/status',
        'GET /api/v1/routes',
        'POST /api/v1/routes/calculate',
        'GET /api/v1/facilities',
        'GET /api/v1/resources',
        'PATCH /api/v1/resources/:id/status',
        'GET /api/v1/assignments',
        'POST /api/v1/assignments/recommend/:incidentId',
        'POST /api/v1/assignments/:id/approve',
        'POST /api/v1/assignments/:id/reject',
        'PATCH /api/v1/assignments/:id/respond',
        'GET /api/v1/simulations',
        'POST /api/v1/simulations',
        'POST /api/v1/simulations/:id/reset',
        'GET /api/v1/notifications',
        'PATCH /api/v1/notifications/:id/read',
        'POST /api/v1/sync/batch',
        'GET /api/v1/audit',
      ],
    },
  });
});

router.use('/public', publicRoutes);
router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/incidents', incidentsRoutes);
router.use('/graph', graphRoutes);
router.use('/risks', risksRoutes);
router.use('/roads', roadsRoutes);
router.use('/routes', routesRoutes);
router.use('/facilities', facilitiesRoutes);
router.use('/resources', resourcesRoutes);
router.use('/assignments', assignmentsRoutes);
router.use('/simulations', simulationsRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/sync', syncRoutes);
router.use('/audit', auditRoutes);
router.use('/assistant', assistantRoutes);

export default router;
