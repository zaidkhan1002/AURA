import fs from 'fs';

export type LocationProvenance =
  | 'IMAGE_EXIF_GPS'
  | 'VIDEO_METADATA_GPS'
  | 'TEXT_COORDINATES'
  | 'TEXT_LANDMARK_MATCH'
  | 'GNSS_SATELLITE_GPS'
  | 'OFFLINE_CACHED_GPS'
  | 'ONLINE_GEOCODER'
  | 'MANUAL_SELECTION';

export interface ExtractedLocation {
  latitude: number;
  longitude: number;
  address: string;
  provenance: LocationProvenance;
  confidence: number;
}

const KNOWN_LANDMARKS: Array<{
  keywords: string[];
  label: string;
  latitude: number;
  longitude: number;
}> = [
  {
    keywords: ['riverfront', 'road_104', 'road 104', 'arterial', 'n2'],
    label: 'Riverfront Arterial Hwy (ROAD_104)',
    latitude: 37.7742,
    longitude: -122.421,
  },
  {
    keywords: ['central crossing', 'route_21', 'route 21', 'n3'],
    label: 'Central Crossing (ROUTE_21)',
    latitude: 37.775,
    longitude: -122.415,
  },
  {
    keywords: ['hospital', 'metro general', 'hospital_03', 'medical district', 'n6'],
    label: 'Metro General Hospital (HOSPITAL_03)',
    latitude: 37.777,
    longitude: -122.404,
  },
  {
    keywords: ['shelter', 'highland', 'shelter_01', 'n8'],
    label: 'Highland Community Shelter (SHELTER_01)',
    latitude: 37.782,
    longitude: -122.402,
  },
  {
    keywords: ['civic plaza', 'substation', 'civic_01', 'n4'],
    label: 'Central Civic Substation & Plaza (CIVIC_01)',
    latitude: 37.781,
    longitude: -122.42,
  },
  {
    keywords: ['south harbor', 'harbor', 'n7'],
    label: 'South Harbor (N7)',
    latitude: 37.767,
    longitude: -122.414,
  },
  {
    keywords: ['west depot', 'depot_01', 'depot', 'n1'],
    label: 'West Emergency Operations Depot (DEPOT_01)',
    latitude: 37.77,
    longitude: -122.43,
  },
  {
    keywords: ['north ridge', 'ridge bypass', 'n5'],
    label: 'North Ridge Bypass (N5)',
    latitude: 37.785,
    longitude: -122.412,
  },
  { keywords: ['new delhi', 'delhi', 'connaught', 'ito'], label: 'New Delhi Central', latitude: 28.6139, longitude: 77.209 },
  { keywords: ['mumbai', 'bandra', 'dadar', 'andheri', 'colaba'], label: 'Mumbai Metro', latitude: 19.076, longitude: 72.8777 },
  { keywords: ['bengaluru', 'bangalore', 'koramangala', 'indiranagar', 'whitefield'], label: 'Bengaluru Metro', latitude: 12.9716, longitude: 77.5946 },
  { keywords: ['chennai', 'adyar', 't nagar', 'marina', 'velachery'], label: 'Chennai Metro', latitude: 13.0827, longitude: 80.2707 },
  { keywords: ['kolkata', 'howrah', 'salt lake', 'park street'], label: 'Kolkata Metro', latitude: 22.5726, longitude: 88.3639 },
  { keywords: ['hyderabad', 'secunderabad', 'gachibowli', 'banjara hills'], label: 'Hyderabad Metro', latitude: 17.385, longitude: 78.4867 },
  { keywords: ['pune', 'shivajinagar', 'hinjewadi', 'kothrud'], label: 'Pune Metro', latitude: 18.5204, longitude: 73.8567 },
  { keywords: ['jaipur', 'ahmedabad', 'lucknow', 'patna', 'guwahati'], label: 'Regional Civic Hub (India)', latitude: 26.9124, longitude: 75.7873 },
];

export function extractLocationFromText(text: string): ExtractedLocation | null {
  if (!text) return null;

  // 1. Explicit decimal GPS coordinates in text (e.g. "37.7742, -122.4210")
  const coordMatch = text.match(/(-?\d{1,2}\.\d{3,7})\s*[,\s]\s*(-?\d{1,3}\.\d{3,7})/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return {
        latitude: Number(lat.toFixed(5)),
        longitude: Number(lng.toFixed(5)),
        address: `Coordinates parsed from message (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        provenance: 'TEXT_COORDINATES',
        confidence: 0.96,
      };
    }
  }

  // 2. Offline landmark / infrastructure / road code matching
  const lower = text.toLowerCase();
  for (const lm of KNOWN_LANDMARKS) {
    if (lm.keywords.some((kw) => lower.includes(kw))) {
      return {
        latitude: lm.latitude,
        longitude: lm.longitude,
        address: lm.label,
        provenance: 'TEXT_LANDMARK_MATCH',
        confidence: 0.85,
      };
    }
  }

  return null;
}

/**
 * Pure TypeScript JPEG EXIF GPS extractor (works 100% offline with zero native dependencies).
 */
export function extractGpsFromJpegBuffer(buffer: Buffer): ExtractedLocation | null {
  if (buffer.length < 12 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) break;
    const marker = buffer[offset + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS or EOI

    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (marker === 0xe1 && segmentLength >= 16) {
      const exifHeader = buffer.toString('ascii', offset + 4, offset + 10);
      if (exifHeader === 'Exif\0\0') {
        const tiffStart = offset + 10;
        return parseTiffGps(buffer, tiffStart);
      }
    }
    offset += 2 + segmentLength;
  }

  return null;
}

function parseTiffGps(buffer: Buffer, tiffStart: number): ExtractedLocation | null {
  if (tiffStart + 8 > buffer.length) return null;
  const endian = buffer.toString('ascii', tiffStart, tiffStart + 2);
  const littleEndian = endian === 'II';
  if (!littleEndian && endian !== 'MM') return null;

  const readU16 = (pos: number) =>
    littleEndian ? buffer.readUInt16LE(pos) : buffer.readUInt16BE(pos);
  const readU32 = (pos: number) =>
    littleEndian ? buffer.readUInt32LE(pos) : buffer.readUInt32BE(pos);

  const ifd0Offset = readU32(tiffStart + 4);
  const ifd0Pos = tiffStart + ifd0Offset;
  if (ifd0Pos + 2 > buffer.length) return null;

  const entries = readU16(ifd0Pos);
  let gpsIfdOffset: number | null = null;

  for (let i = 0; i < entries; i++) {
    const entryPos = ifd0Pos + 2 + i * 12;
    if (entryPos + 12 > buffer.length) break;
    const tag = readU16(entryPos);
    if (tag === 0x8825) {
      // GPSInfoIFDPointer
      gpsIfdOffset = readU32(entryPos + 8);
      break;
    }
  }

  if (gpsIfdOffset === null) return null;
  const gpsPos = tiffStart + gpsIfdOffset;
  if (gpsPos + 2 > buffer.length) return null;

  const gpsEntries = readU16(gpsPos);
  let latRef = 'N';
  let lngRef = 'E';
  let latVal: number | null = null;
  let lngVal: number | null = null;

  const readRationalDms = (valOffset: number): number | null => {
    const abs = tiffStart + valOffset;
    if (abs + 24 > buffer.length) return null;
    const nums: number[] = [];
    for (let k = 0; k < 3; k++) {
      const n = readU32(abs + k * 8);
      const d = readU32(abs + k * 8 + 4);
      if (d === 0) return null;
      nums.push(n / d);
    }
    return nums[0] + nums[1] / 60 + nums[2] / 3600;
  };

  for (let i = 0; i < gpsEntries; i++) {
    const entryPos = gpsPos + 2 + i * 12;
    if (entryPos + 12 > buffer.length) break;
    const tag = readU16(entryPos);
    const valOffset = readU32(entryPos + 8);

    if (tag === 1) {
      // GPSLatitudeRef
      latRef = String.fromCharCode(buffer[entryPos + 8]).toUpperCase();
    } else if (tag === 2) {
      latVal = readRationalDms(valOffset);
    } else if (tag === 3) {
      lngRef = String.fromCharCode(buffer[entryPos + 8]).toUpperCase();
    } else if (tag === 4) {
      lngVal = readRationalDms(valOffset);
    }
  }

  if (latVal === null || lngVal === null) return null;
  const finalLat = latRef === 'S' ? -latVal : latVal;
  const finalLng = lngRef === 'W' ? -lngVal : lngVal;

  if (finalLat < -90 || finalLat > 90 || finalLng < -180 || finalLng > 180) {
    return null;
  }

  return {
    latitude: Number(finalLat.toFixed(5)),
    longitude: Number(finalLng.toFixed(5)),
    address: `Extracted from Photo EXIF GPS (${finalLat.toFixed(4)}, ${finalLng.toFixed(4)})`,
    provenance: 'IMAGE_EXIF_GPS',
    confidence: 0.98,
  };
}

/**
 * Extracts ISO 6709 GPS coordinates embedded in MP4/MOV video metadata (e.g. "+37.7749-122.4194/").
 */
export function extractGpsFromVideoBuffer(buffer: Buffer): ExtractedLocation | null {
  // Scan ASCII/Latin1 slice (up to first 2 MB & tail 512 KB where moov/udta atoms live)
  const head = buffer.subarray(0, Math.min(buffer.length, 1024 * 1024)).toString('latin1');
  const tail =
    buffer.length > 1024 * 1024
      ? buffer.subarray(Math.max(0, buffer.length - 512 * 1024)).toString('latin1')
      : '';
  const combined = head + '\n' + tail;

  const iso6709 = combined.match(/([+-]\d{1,2}\.\d{3,7})([+-]\d{1,3}\.\d{3,7})/);
  if (iso6709) {
    const lat = Number(iso6709[1]);
    const lng = Number(iso6709[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return {
        latitude: Number(lat.toFixed(5)),
        longitude: Number(lng.toFixed(5)),
        address: `Extracted from Video GPS Metadata (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        provenance: 'VIDEO_METADATA_GPS',
        confidence: 0.96,
      };
    }
  }
  return null;
}

export function extractLocationFromMediaFiles(
  files: Array<{ mimeType: string; storagePath?: string; buffer?: Buffer }>
): ExtractedLocation | null {
  for (const f of files) {
    const buf = f.buffer || (f.storagePath && fs.existsSync(f.storagePath) ? fs.readFileSync(f.storagePath) : null);
    if (!buf) continue;

    if (f.mimeType === 'image/jpeg' || f.mimeType === 'image/jpg') {
      const imgLoc = extractGpsFromJpegBuffer(buf);
      if (imgLoc) return imgLoc;
    }
    if (f.mimeType.startsWith('video/')) {
      const vidLoc = extractGpsFromVideoBuffer(buf);
      if (vidLoc) return vidLoc;
    }
  }
  return null;
}
