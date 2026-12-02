import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { assistantService } from '../../services/AssistantService';

const router = Router();

const querySchema = z.object({
  question: z.string().min(2).max(500),
});

router.post(
  '/query',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'),
  validateBody(querySchema),
  async (req, res, next) => {
    try {
      const result = await assistantService.answerOperatorQuery(req.body.question, req.user!);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
