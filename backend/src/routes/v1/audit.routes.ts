import { Router } from 'express';
import { authenticate, requireRoles } from '../../middleware/auth';
import { auditService } from '../../services/AuditService';

const router = Router();

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'ADMIN'), async (req, res, next) => {
  try {
    const logs = await auditService.listLogs({
      incidentId: req.query.incidentId as string | undefined,
      entityType: req.query.entityType as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : 100,
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
});

export default router;
