import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { riskService } from '../../services/RiskService';

const router = Router();

const evaluateSchema = z.object({
  triggerEventType: z.string().min(2),
  triggerEntityId: z.string().min(1),
  incidentId: z.string().uuid().optional(),
  startNodeKey: z.string().optional(),
});

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'), async (req, res, next) => {
  try {
    const assessments = await riskService.listRiskAssessments({
      incidentId: req.query.incidentId as string | undefined,
      status: req.query.status as string | undefined,
    });
    res.json({ success: true, data: assessments });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/evaluate',
  authenticate,
  requireRoles('OPERATOR'),
  validateBody(evaluateSchema),
  async (req, res, next) => {
    try {
      const assessments = await riskService.evaluateCascadeForTrigger(req.body);
      res.status(201).json({ success: true, data: assessments });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
