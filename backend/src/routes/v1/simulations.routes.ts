import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { simulationService } from '../../services/SimulationService';

const router = Router();

const runSimSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().min(2).max(500),
  hypotheticalEvents: z
    .array(
      z.object({
        type: z.enum(['ROAD_CLOSURE', 'FLOOD_INCIDENT', 'RESOURCE_UNAVAILABLE']),
        roadCode: z.string().optional(),
        resourceCode: z.string().optional(),
        severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
        affectedNodeCode: z.string().optional(),
        description: z.string().optional(),
      })
    )
    .min(1),
});

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER'), async (_req, res, next) => {
  try {
    const scenarios = await simulationService.listScenarios();
    res.json({ success: true, data: scenarios });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER'),
  validateBody(runSimSchema),
  async (req, res, next) => {
    try {
      const result = await simulationService.runScenario(req.body, req.user!);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/reset',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER'),
  async (req, res, next) => {
    try {
      const scenario = await simulationService.resetScenario(String(req.params.id), req.user!);
      res.json({ success: true, data: scenario });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
