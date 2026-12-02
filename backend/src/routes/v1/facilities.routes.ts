import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { resourceService } from '../../services/ResourceService';

const router = Router();

router.get('/', authenticate, async (_req, res, next) => {
  try {
    const facilities = await resourceService.listFacilities();
    res.json({ success: true, data: facilities });
  } catch (err) {
    next(err);
  }
});

export default router;
