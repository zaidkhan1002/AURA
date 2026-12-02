import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { resourceService } from '../../services/ResourceService';

const router = Router();

const resourceStatusSchema = z.object({
  status: z.enum(['AVAILABLE', 'RESERVED', 'DISPATCHED', 'OFFLINE']),
});

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'), async (req, res, next) => {
  try {
    const resources = await resourceService.listResources({
      status: req.query.status as string | undefined,
      resourceType: req.query.resourceType as string | undefined,
    });
    res.json({ success: true, data: resources });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/status',
  authenticate,
  requireRoles('DISPATCHER', 'OPERATOR', 'FIELD_RESPONDER'),
  validateBody(resourceStatusSchema),
  async (req, res, next) => {
    try {
      const updated = await resourceService.updateResourceStatus(String(req.params.id), req.body.status, req.user!);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
