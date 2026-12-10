import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { uploadMiddleware } from '../../config/upload';
import { AppError } from '../../middleware/errorHandler';
import { incidentService, IncidentStatus } from '../../services/IncidentService';
import { extractLocationFromMediaFiles, extractLocationFromText } from '../../utils/locationExtractor';

const router = Router();

const createIncidentSchema = z.object({
  title: z.string().max(200).optional(),
  category: z.string().min(2).max(50),
  description: z.string().min(3).max(3000),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  address: z.string().max(300).optional(),
  reportedAt: z.string().optional(),
  clientLocalId: z.string().optional(),
  idempotencyKey: z.string().optional(),
  source: z.string().optional(),
});

const noteSchema = z.object({
  note: z.string().min(2).max(1000),
});

const transitionSchema = z.object({
  status: z.enum([
    'SUBMITTED',
    'UNDER_VERIFICATION',
    'VERIFIED',
    'ASSIGNED',
    'IN_PROGRESS',
    'RESOLVED',
    'REJECTED',
    'REOPENED',
  ]),
  reason: z.string().max(500).optional(),
  verifiedCategory: z.string().optional(),
  verifiedSeverity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
});

const relationSchema = z.object({
  targetIncidentId: z.string().uuid(),
  relationType: z.enum(['CONFIRMED_DUPLICATE', 'RELATED_CASCADE', 'RELATED_PROXIMITY']),
  reviewStatus: z.enum(['CONFIRMED', 'REJECTED']),
  reason: z.string().max(500).optional(),
});

router.post(
  '/',
  authenticate,
  requireRoles('CITIZEN', 'OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'),
  uploadMiddleware.array('attachments', 5),
  validateBody(createIncidentSchema),
  async (req, res, next) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      const attachments = files.map((f) => ({
        fileName: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: f.size,
        storagePath: f.path,
      }));
      const idempotencyKey =
        (req.headers['idempotency-key'] as string | undefined) || req.body.idempotencyKey;

      let latitude = req.body.latitude as number | undefined;
      let longitude = req.body.longitude as number | undefined;
      let address = req.body.address as string | undefined;

      if (latitude === undefined || longitude === undefined) {
        const mediaLoc = extractLocationFromMediaFiles(attachments);
        const textLoc = mediaLoc ? null : extractLocationFromText(`${req.body.description} ${address || ''}`);
        const extracted = mediaLoc || textLoc;
        if (!extracted) {
          throw new AppError(400, 'LOCATION_REQUIRED', 'Please provide GPS coordinates or mention/attach location data');
        }
        latitude = extracted.latitude;
        longitude = extracted.longitude;
        address = address || extracted.address;
      }

      const result = await incidentService.createIncident(
        {
          ...req.body,
          latitude: Number(latitude),
          longitude: Number(longitude),
          address,
          idempotencyKey,
          attachments,
        },
        req.user!,
        req.ip
      );
      res.status(result.deduplicated ? 200 : 201).json({
        success: true,
        data: result.incident,
        meta: { deduplicated: result.deduplicated },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/', authenticate, async (req, res, next) => {
  try {
    const status = req.query.status as string | undefined;
    const category = req.query.category as string | undefined;
    const incidents = await incidentService.listIncidents(req.user!, { status, category });
    res.json({ success: true, data: incidents });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const incident = await incidentService.getIncidentById(String(req.params.id), req.user!);
    res.json({ success: true, data: incident });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id/transition',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER'),
  validateBody(transitionSchema),
  async (req, res, next) => {
    try {
      const updated = await incidentService.transitionStatus(
        String(req.params.id),
        req.body.status as IncidentStatus,
        req.user!,
        {
          reason: req.body.reason,
          verifiedCategory: req.body.verifiedCategory,
          verifiedSeverity: req.body.verifiedSeverity,
          ipAddress: req.ip,
        }
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/analyze',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER'),
  async (req, res, next) => {
    try {
      const incidentId = String(req.params.id);
      const analysis = await incidentService.runAIAnalysis(incidentId);
      const duplicates = await incidentService.detectCandidateDuplicates(incidentId);
      res.json({ success: true, data: { analysis, duplicateCandidates: duplicates } });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id/duplicates',
  authenticate,
  requireRoles('OPERATOR', 'DISPATCHER'),
  async (req, res, next) => {
    try {
      const candidates = await incidentService.listDuplicateCandidates(String(req.params.id));
      res.json({ success: true, data: candidates });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/relations',
  authenticate,
  requireRoles('OPERATOR'),
  validateBody(relationSchema),
  async (req, res, next) => {
    try {
      const relation = await incidentService.confirmOrRejectRelation(String(req.params.id), req.body, req.user!);
      res.status(201).json({ success: true, data: relation });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/notes',
  authenticate,
  validateBody(noteSchema),
  async (req, res, next) => {
    try {
      const updated = await incidentService.addFollowUpNote(
        String(req.params.id),
        req.body.note,
        req.user!,
        req.ip
      );
      res.status(201).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
