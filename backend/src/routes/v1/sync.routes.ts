import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { synchronizationService } from '../../services/SynchronizationService';

const router = Router();

const syncBatchSchema = z.object({
  items: z
    .array(
      z.object({
        idempotencyKey: z.string().min(4),
        clientLocalId: z.string().min(2),
        entityType: z.enum(['INCIDENT_REPORT', 'ASSIGNMENT_UPDATE']),
        payload: z.record(z.unknown()),
      })
    )
    .min(1)
    .max(50),
});

router.post('/batch', authenticate, validateBody(syncBatchSchema), async (req, res, next) => {
  try {
    const result = await synchronizationService.processBatch(req.body.items, req.user!);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
