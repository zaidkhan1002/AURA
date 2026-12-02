import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { notificationService } from '../../services/NotificationService';

const router = Router();

router.get('/', authenticate, async (req, res, next) => {
  try {
    const list = await notificationService.listForUser(req.user!);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', authenticate, async (req, res, next) => {
  try {
    const updated = await notificationService.markRead(String(req.params.id), req.user!);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
