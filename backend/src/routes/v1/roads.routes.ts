import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { roadNetworkService } from '../../services/RoadNetworkService';

const router = Router();

const roadStatusSchema = z.object({
  closureStatus: z.enum(['OPEN', 'PARTIAL', 'CLOSED']).optional(),
  condition: z.enum(['GOOD', 'FLOODED', 'DAMAGED', 'OBSTRUCTED']).optional(),
  accessibility: z.enum(['FULL', 'RESTRICTED', 'EMERGENCY_ONLY', 'BLOCKED']).optional(),
  trafficFactor: z.number().min(0.5).max(10).optional(),
  reason: z.string().max(500).optional(),
  incidentId: z.string().uuid().optional(),
});

const trafficLoadSchema = z.object({
  updates: z
    .array(
      z.object({
        roadId: z.string().uuid(),
        trafficFactor: z.number().min(0.5).max(8.0),
      })
    )
    .min(1)
    .max(30),
});

router.get('/', authenticate, async (_req, res, next) => {
  try {
    const roads = await roadNetworkService.listRoads();
    res.json({ success: true, data: roads });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/traffic-load',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER'),
  validateBody(trafficLoadSchema),
  async (req, res, next) => {
    try {
      const updated = await roadNetworkService.applyTrafficLoad(req.body.updates, req.user!);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'),
  validateBody(roadStatusSchema),
  async (req, res, next) => {
    try {
      const updated = await roadNetworkService.updateRoadStatus(String(req.params.id), req.body, req.user!);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
