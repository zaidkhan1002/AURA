import { Router } from 'express';
import { authenticate, requireRoles } from '../../middleware/auth';
import { eventGraphService } from '../../services/EventGraphService';

const router = Router();

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'), async (_req, res, next) => {
  try {
    const graph = await eventGraphService.getFullGraph();
    res.json({ success: true, data: graph });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/entity/:entityId/chain',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'),
  async (req, res, next) => {
    try {
      const chain = await eventGraphService.getEntityChain(String(req.params.entityId));
      res.json({ success: true, data: chain });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
