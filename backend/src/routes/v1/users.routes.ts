import { Router } from 'express';
import { authenticate, requireRoles } from '../../middleware/auth';
import { userService } from '../../services/UserService';

const router = Router();

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'ADMIN'), async (_req, res, next) => {
  try {
    const users = await userService.listUsers();
    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
});

export default router;
