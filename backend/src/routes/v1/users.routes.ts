import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles, UserRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { userService } from '../../services/UserService';

const router = Router();

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(2).max(120),
  role: z.enum(['CITIZEN', 'OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER', 'ADMIN']),
  phone: z.string().max(40).optional(),
  unitCode: z.string().max(40).optional(),
});

const updateUserSchema = z.object({
  role: z.enum(['CITIZEN', 'OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  name: z.string().min(2).max(120).optional(),
  phone: z.string().max(40).optional(),
  unitCode: z.string().max(40).optional(),
});

router.get('/', authenticate, requireRoles('OPERATOR', 'DISPATCHER', 'ADMIN'), async (_req, res, next) => {
  try {
    const users = await userService.listUsers();
    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authenticate,
  requireRoles('ADMIN'),
  validateBody(createUserSchema),
  async (req, res, next) => {
    try {
      const created = await userService.createUserByAdmin(
        {
          ...req.body,
          role: req.body.role as UserRole,
        },
        req.user!
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  authenticate,
  requireRoles('ADMIN'),
  validateBody(updateUserSchema),
  async (req, res, next) => {
    try {
      const updated = await userService.updateUserByAdmin(
        String(req.params.id),
        {
          ...req.body,
          role: req.body.role as UserRole | undefined,
        },
        req.user!
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
