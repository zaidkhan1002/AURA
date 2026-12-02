import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createApp } from '../src/app';
import { initDatabase, closeDatabase, getPrisma } from '../src/config/database';
import { seedDatabase } from '../prisma/seed';
import { createRateLimiter } from '../src/middleware/rateLimiter';
import {
  extractGpsFromJpegBuffer,
  extractGpsFromVideoBuffer,
  extractLocationFromText,
} from '../src/utils/locationExtractor';

const app = createApp();

/**
 * Builds a minimal valid JPEG binary with an APP1 Exif TIFF GPS IFD payload (little-endian).
 */
function buildTestJpegWithGps(latDeg: number, latRef: 'N' | 'S', lngDeg: number, lngRef: 'E' | 'W'): Buffer {
  const toDms = (deg: number): [number, number, number] => {
    const abs = Math.abs(deg);
    const d = Math.floor(abs);
    const mFloat = (abs - d) * 60;
    const m = Math.floor(mFloat);
    const s = Math.round((mFloat - m) * 60 * 100);
    return [d, m, s];
  };

  const [latD, latM, latS] = toDms(latDeg);
  const [lngD, lngM, lngS] = toDms(lngDeg);

  // TIFF payload layout:
  // 0..7:   TIFF header ("II", 42, IFD0=8)
  // 8..21:  IFD0 (1 entry: tag 0x8825 -> offset 26)
  // 26..75: GPS IFD (4 entries: LatRef, Lat, LngRef, Lng)
  // 80..103: Lat rational DMS (24 bytes)
  // 104..127: Lng rational DMS (24 bytes)
  const tiff = Buffer.alloc(132);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);

  // IFD0 at offset 8
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8825, 10); // GPSInfoIFDPointer
  tiff.writeUInt16LE(4, 12); // LONG
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18); // GPS IFD offset
  tiff.writeUInt32LE(0, 22);

  // GPS IFD at offset 26
  tiff.writeUInt16LE(4, 26);

  // Entry 0: GPSLatitudeRef (tag 1)
  tiff.writeUInt16LE(1, 28);
  tiff.writeUInt16LE(2, 30); // ASCII
  tiff.writeUInt32LE(2, 32);
  tiff.write(latRef, 36, 'ascii');

  // Entry 1: GPSLatitude (tag 2) -> offset 80
  tiff.writeUInt16LE(2, 40);
  tiff.writeUInt16LE(5, 42); // RATIONAL
  tiff.writeUInt32LE(3, 44);
  tiff.writeUInt32LE(80, 48);

  // Entry 2: GPSLongitudeRef (tag 3)
  tiff.writeUInt16LE(3, 52);
  tiff.writeUInt16LE(2, 54);
  tiff.writeUInt32LE(2, 56);
  tiff.write(lngRef, 60, 'ascii');

  // Entry 3: GPSLongitude (tag 4) -> offset 104
  tiff.writeUInt16LE(4, 64);
  tiff.writeUInt16LE(5, 66);
  tiff.writeUInt32LE(3, 68);
  tiff.writeUInt32LE(104, 72);

  // Rationals
  const writeDms = (pos: number, d: number, m: number, s100: number) => {
    tiff.writeUInt32LE(d, pos);
    tiff.writeUInt32LE(1, pos + 4);
    tiff.writeUInt32LE(m, pos + 8);
    tiff.writeUInt32LE(1, pos + 12);
    tiff.writeUInt32LE(s100, pos + 16);
    tiff.writeUInt32LE(100, pos + 20);
  };
  writeDms(80, latD, latM, latS);
  writeDms(104, lngD, lngM, lngS);

  const app1Header = Buffer.from('Exif\0\0', 'ascii');
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(2 + app1Header.length + tiff.length, 0);

  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1]),
    app1Len,
    app1Header,
    tiff,
    Buffer.from([0xff, 0xd9]),
  ]);
}

describe('Auto-Location Extraction (Text/Image/Video), Traffic Load & High-Traffic Concurrency Tests', () => {
  let operatorToken = '';
  const cleanupIncidentIds: string[] = [];

  beforeAll(async () => {
    const prisma = await initDatabase();
    await seedDatabase(prisma);
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL', trafficFactor: 1.0 },
    });

    const op = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'operator@aura.local', password: 'AuraPass123!' });
    operatorToken = op.body.data.token;
  });

  afterAll(async () => {
    const prisma = getPrisma();
    await prisma.roadSegment.updateMany({
      data: { closureStatus: 'OPEN', condition: 'GOOD', accessibility: 'FULL', trafficFactor: 1.0 },
    });
    if (cleanupIncidentIds.length > 0) {
      await prisma.incident.deleteMany({ where: { id: { in: cleanupIncidentIds } } });
    }
    await closeDatabase();
  });

  it('extracts GPS from JPEG EXIF metadata, MP4 video atoms, and text landmarks/coordinates', () => {
    const jpeg = buildTestJpegWithGps(37.7749, 'N', 122.4194, 'W');
    const imgLoc = extractGpsFromJpegBuffer(jpeg);
    expect(imgLoc).toBeTruthy();
    expect(imgLoc!.provenance).toBe('IMAGE_EXIF_GPS');
    expect(imgLoc!.latitude).toBeCloseTo(37.7749, 2);
    expect(imgLoc!.longitude).toBeCloseTo(-122.4194, 2);

    const fakeMp4 = Buffer.from('\x00\x00\x00\x18ftypmp42...moov...udta...\xa9xyz+37.7770-122.4040/', 'latin1');
    const vidLoc = extractGpsFromVideoBuffer(fakeMp4);
    expect(vidLoc).toBeTruthy();
    expect(vidLoc!.provenance).toBe('VIDEO_METADATA_GPS');
    expect(vidLoc!.latitude).toBeCloseTo(37.777, 3);
    expect(vidLoc!.longitude).toBeCloseTo(-122.404, 3);

    const lmLoc = extractLocationFromText('Flood water rising fast near Metro General Hospital entrance');
    expect(lmLoc).toBeTruthy();
    expect(lmLoc!.provenance).toBe('TEXT_LANDMARK_MATCH');
    expect(lmLoc!.latitude).toBeCloseTo(37.777, 3);

    const coordTextLoc = extractLocationFromText('Trapped at 37.7810, -122.4200 send rescue');
    expect(coordTextLoc).toBeTruthy();
    expect(coordTextLoc!.provenance).toBe('TEXT_COORDINATES');
    expect(coordTextLoc!.latitude).toBeCloseTo(37.781, 3);
  });

  it('auto-resolves SOS location from uploaded photo EXIF and video metadata without manual coordinates', async () => {
    const jpeg = buildTestJpegWithGps(37.7749, 'N', 122.4194, 'W');

    const imgSos = await request(app)
      .post('/api/v1/public/sos')
      .field('category', 'FLOOD')
      .field('description', 'Photo SOS without coordinates')
      .attach('attachments', jpeg, { filename: 'flood-scene.jpg', contentType: 'image/jpeg' });

    expect(imgSos.status).toBe(201);
    cleanupIncidentIds.push(imgSos.body.data.id);
    expect(imgSos.body.data.locationProvenance).toBe('IMAGE_EXIF_GPS');
    expect(imgSos.body.data.latitude).toBeCloseTo(37.7749, 2);
    expect(imgSos.body.data.longitude).toBeCloseTo(-122.4194, 2);

    const videoBuf = Buffer.from('\x00\x00\x00\x18ftypmp42...moov...udta...\xa9xyz+37.7820-122.4020/', 'latin1');
    const vidSos = await request(app)
      .post('/api/v1/public/sos')
      .field('category', 'FIRE')
      .field('description', 'Video SOS near shelter')
      .attach('attachments', videoBuf, { filename: 'smoke-clip.mp4', contentType: 'video/mp4' });

    expect(vidSos.status).toBe(201);
    cleanupIncidentIds.push(vidSos.body.data.id);
    expect(vidSos.body.data.locationProvenance).toBe('VIDEO_METADATA_GPS');
    expect(vidSos.body.data.latitude).toBeCloseTo(37.782, 3);
  });

  it('applies dynamic road traffic load and updates routing path & ETA accordingly', async () => {
    const prisma = getPrisma();
    const road104 = await prisma.roadSegment.findUniqueOrThrow({ where: { code: 'ROAD_104' } });

    const before = await request(app)
      .post('/api/v1/routes/calculate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ startNodeCode: 'N1', endNodeCode: 'N6', algorithm: 'ASTAR' });
    const baseEta = before.body.data.primary.estimatedMinutes;

    // Apply heavy 5x traffic congestion on ROAD_104
    const loadRes = await request(app)
      .post('/api/v1/roads/traffic-load')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ updates: [{ roadId: road104.id, trafficFactor: 5.0 }] });
    expect(loadRes.status).toBe(200);

    const after = await request(app)
      .post('/api/v1/routes/calculate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ startNodeCode: 'N1', endNodeCode: 'N6', algorithm: 'ASTAR' });
    expect(after.body.data.primary.found).toBe(true);
    expect(after.body.data.primary.estimatedMinutes).toBeGreaterThan(baseEta);
  });

  it('handles 50 concurrent SOS requests under heavy load with zero errors and enforces rate limiting', async () => {
    const totalRequests = 50;
    const startedAt = Date.now();

    const requests = Array.from({ length: totalRequests }, (_, idx) =>
      request(app)
        .post('/api/v1/public/sos')
        .send({
          category: idx % 2 === 0 ? 'FLOOD' : 'ACCIDENT',
          description: `High traffic burst SOS #${idx} near Riverfront Arterial Hwy`,
          severity: 'HIGH',
          latitude: 37.774 + idx * 0.00001,
          longitude: -122.421,
          locationSource: 'GNSS_SATELLITE_GPS',
        })
    );

    const responses = await Promise.all(requests);
    const elapsedMs = Date.now() - startedAt;

    const createdIds = new Set<string>();
    const trackingCodes = new Set<string>();
    for (const r of responses) {
      expect(r.status).toBe(201);
      expect(r.body.success).toBe(true);
      createdIds.add(r.body.data.id);
      trackingCodes.add(r.body.data.trackingCode);
      cleanupIncidentIds.push(r.body.data.id);
    }

    expect(createdIds.size).toBe(totalRequests);
    expect(trackingCodes.size).toBe(totalRequests);
    expect(elapsedMs).toBeLessThan(15000);

    // Rate-limiter enforcement test on isolated mini express app (bypassInTest: false)
    const rateApp = express();
    rateApp.use(createRateLimiter({ windowMs: 60_000, maxRequests: 3, bypassInTest: false }));
    rateApp.get('/ping', (_req, res) => res.json({ ok: true }));

    for (let i = 0; i < 3; i++) {
      const okRes = await request(rateApp).get('/ping');
      expect(okRes.status).toBe(200);
    }
    const blockedRes = await request(rateApp).get('/ping');
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error.code).toBe('RATE_LIMITED');
  });
});
