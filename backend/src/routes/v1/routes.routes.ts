import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { roadNetworkService } from '../../services/RoadNetworkService';

const router = Router();

const calculateRouteSchema = z.object({
  startNodeCode: z.string().optional(),
  endNodeCode: z.string().optional(),
  originLat: z.number().min(-90).max(90).optional(),
  originLng: z.number().min(-180).max(180).optional(),
  destLat: z.number().min(-90).max(90).optional(),
  destLng: z.number().min(-180).max(180).optional(),
  algorithm: z.enum(['BFS', 'DFS', 'DIJKSTRA', 'ASTAR']).optional(),
  includeAlternatives: z.boolean().optional(),
});

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'), async (_req, res, next) => {
  try {
    const routes = await roadNetworkService.listRecentRoutes();
    res.json({ success: true, data: routes });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/matrix',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'),
  async (_req, res, next) => {
    try {
      const matrix = await roadNetworkService.computeFloydWarshallMatrix();
      res.json({ success: true, data: matrix });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/calculate',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'),
  validateBody(calculateRouteSchema),
  async (req, res, next) => {
    try {
      const result = await roadNetworkService.calculateRoute(req.body);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
