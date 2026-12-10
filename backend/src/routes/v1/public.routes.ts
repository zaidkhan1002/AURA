import { Router } from 'express';
import { z } from 'zod';
import { getPrisma } from '../../config/database';
import { uploadMiddleware } from '../../config/upload';
import { AppError } from '../../middleware/errorHandler';
import { AuthPayload } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { createRateLimiter } from '../../middleware/rateLimiter';
import { incidentService } from '../../services/IncidentService';
import { synchronizationService } from '../../services/SynchronizationService';
import { resourceService } from '../../services/ResourceService';
import { haversineKm } from '../../services/RoadNetworkService';
import {
  extractLocationFromMediaFiles,
  extractLocationFromText,
} from '../../utils/locationExtractor';

const router = Router();

const sosRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  bypassInTest: true,
});

const publicSosSchema = z.object({
  category: z.string().min(2).max(50),
  description: z.string().min(3).max(3000),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  locationSource: z.string().max(60).optional(),
  address: z.string().max(300).optional(),
  reporterName: z.string().max(120).optional(),
  reporterPhone: z.string().max(40).optional(),
  reportedAt: z.string().optional(),
  clientLocalId: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

const publicSyncSchema = z.object({
  items: z
    .array(
      z.object({
        idempotencyKey: z.string().min(4),
        clientLocalId: z.string().min(2),
        entityType: z.literal('INCIDENT_REPORT'),
        payload: z.record(z.unknown()),
      })
    )
    .min(1)
    .max(25),
});

async function getGuestSosActor(): Promise<AuthPayload> {
  const prisma = getPrisma();
  const guest = await prisma.user.findUnique({ where: { email: 'guest-sos@aura.local' } });
  if (!guest) {
    throw new AppError(503, 'SOS_CHANNEL_UNAVAILABLE', 'Public SOS channel is not initialized');
  }
  return {
    userId: guest.id,
    email: guest.email,
    role: 'CITIZEN',
    name: guest.name,
  };
}

router.get('/facilities', async (req, res, next) => {
  try {
    const facilities = await resourceService.listFacilities();
    const userLat = req.query.lat !== undefined ? Number(req.query.lat) : null;
    const userLng = req.query.lng !== undefined ? Number(req.query.lng) : null;
    const hasCoords = userLat !== null && userLng !== null && Number.isFinite(userLat) && Number.isFinite(userLng);

    const mapped = facilities.map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      facilityType: f.facilityType,
      latitude: f.latitude,
      longitude: f.longitude,
      nearestNode: f.nearestNode,
      capacity: f.capacity,
      status: f.status,
      distanceKm: hasCoords ? Number(haversineKm(userLat!, userLng!, f.latitude, f.longitude).toFixed(2)) : undefined,
    }));

    if (hasCoords) {
      mapped.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
    }

    res.json({
      success: true,
      data: mapped,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/helplines', (_req, res) => {
  res.json({
    success: true,
    data: [
      { id: '112', number: '112', label: 'National Emergency (Police / Fire / Rescue)', category: 'ALL' },
      { id: '108', number: '108', label: 'Emergency Medical & Ambulance', category: 'MEDICAL' },
      { id: '101', number: '101', label: 'Fire & Rescue Services', category: 'FIRE' },
      { id: '1070', number: '1070', label: 'State Disaster Management / Flood Relief', category: 'DISASTER' },
      { id: '14416', number: '14416', label: 'Tele-MANAS 24x7 Mental Health & Panic Care', category: 'MENTAL_HEALTH' },
      { id: '1091', number: '1091', label: 'Women Safety Helpline', category: 'SAFETY' },
    ],
  });
});

router.get('/track/:trackingCode', async (req, res, next) => {
  try {
    const data = await incidentService.getPublicTrackingByCode(String(req.params.trackingCode));
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/extract-location',
  uploadMiddleware.array('attachments', 3),
  async (req, res, next) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      const text = typeof req.body?.text === 'string' ? req.body.text : '';

      const mediaLoc = extractLocationFromMediaFiles(
        files.map((f) => ({ mimeType: f.mimetype, storagePath: f.path }))
      );
      if (mediaLoc) {
        return res.json({ success: true, data: mediaLoc });
      }

      const textLoc = extractLocationFromText(text);
      if (textLoc) {
        return res.json({ success: true, data: textLoc });
      }

      return res.json({ success: true, data: null });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/sos',
  sosRateLimiter,
  uploadMiddleware.array('attachments', 3),
  validateBody(publicSosSchema),
  async (req, res, next) => {
    try {
      const actor = await getGuestSosActor();
      const files = (req.files as Express.Multer.File[]) || [];
      const attachments = files.map((f) => ({
        fileName: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: f.size,
        storagePath: f.path,
      }));
      const idempotencyKey =
        (req.headers['idempotency-key'] as string | undefined) || req.body.idempotencyKey;

      // Auto-extract location from media EXIF/Video metadata or text if coordinates not explicitly provided
      let resolvedLat = req.body.latitude as number | undefined;
      let resolvedLng = req.body.longitude as number | undefined;
      let resolvedAddress = req.body.address as string | undefined;
      let locationProvenance = req.body.locationSource || 'MANUAL_SELECTION';

      if (resolvedLat === undefined || resolvedLng === undefined) {
        const mediaLoc = extractLocationFromMediaFiles(attachments);
        const textLoc = mediaLoc ? null : extractLocationFromText(`${req.body.description} ${req.body.address || ''}`);
        const extracted = mediaLoc || textLoc;
        if (extracted) {
          resolvedLat = extracted.latitude;
          resolvedLng = extracted.longitude;
          resolvedAddress = resolvedAddress || extracted.address;
          locationProvenance = extracted.provenance;
        } else {
          throw new AppError(
            400,
            'LOCATION_REQUIRED',
            'Could not detect GPS from device, photo/video metadata, or message text. Please select an area or enable GPS.'
          );
        }
      }

      const contactPrefix = [
        req.body.reporterName ? `Contact: ${req.body.reporterName}` : null,
        req.body.reporterPhone ? `Phone: ${req.body.reporterPhone}` : null,
        `Location Source: ${locationProvenance}`,
      ]
        .filter(Boolean)
        .join(' | ');

      const fullDescription = `${req.body.description} (${contactPrefix})`;

      const result = await incidentService.createIncident(
        {
          category: req.body.category,
          description: fullDescription,
          severity: req.body.severity || 'HIGH',
          latitude: Number(resolvedLat),
          longitude: Number(resolvedLng),
          address: resolvedAddress,
          reportedAt: req.body.reportedAt,
          clientLocalId: req.body.clientLocalId,
          idempotencyKey,
          source: `PUBLIC_SOS:${locationProvenance}`,
          attachments,
        },
        actor,
        req.ip
      );

      res.status(result.deduplicated ? 200 : 201).json({
        success: true,
        data: {
          id: result.incident.id,
          trackingCode: result.incident.trackingCode,
          status: result.incident.status,
          category: result.incident.category,
          severity: result.incident.severity,
          latitude: result.incident.latitude,
          longitude: result.incident.longitude,
          address: result.incident.address,
          locationProvenance,
          createdAt: result.incident.createdAt,
        },
        meta: { deduplicated: result.deduplicated },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/sos/sync', sosRateLimiter, validateBody(publicSyncSchema), async (req, res, next) => {
  try {
    const actor = await getGuestSosActor();
    const result = await synchronizationService.processBatch(req.body.items, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
