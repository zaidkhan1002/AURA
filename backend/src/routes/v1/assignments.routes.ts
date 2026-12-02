import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { assignmentService } from '../../services/AssignmentService';

const router = Router();

const approveSchema = z.object({
  notes: z.string().max(500).optional(),
});

const rejectSchema = z.object({
  reason: z.string().max(500).optional(),
});

const respondSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT', 'EN_ROUTE', 'ON_SITE', 'COMPLETE']),
  notes: z.string().max(500).optional(),
});

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'), async (req, res, next) => {
  try {
    const assignments = await assignmentService.listAssignments(req.user!);
    res.json({ success: true, data: assignments });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/recommend/:incidentId',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER'),
  async (req, res, next) => {
    try {
      const result = await assignmentService.recommendForIncident(String(req.params.incidentId), req.user!);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/approve',
  authenticate,
  requireRoles('DISPATCHER', 'OPERATOR'),
  validateBody(approveSchema),
  async (req, res, next) => {
    try {
      const approved = await assignmentService.approveAssignment(String(req.params.id), req.user!, req.body.notes);
      res.json({ success: true, data: approved });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/reject',
  authenticate,
  requireRoles('DISPATCHER', 'OPERATOR'),
  validateBody(rejectSchema),
  async (req, res, next) => {
    try {
      const rejected = await assignmentService.rejectAssignment(String(req.params.id), req.user!, req.body.reason);
      res.json({ success: true, data: rejected });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/respond',
  authenticate,
  requireRoles('FIELD_RESPONDER'),
  validateBody(respondSchema),
  async (req, res, next) => {
    try {
      const updated = await assignmentService.respondToAssignment(
        String(req.params.id),
        req.user!,
        req.body.action,
        req.body.notes
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
