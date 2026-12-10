export type ClientLocationProvenance =
  | 'IMAGE_EXIF_GPS'
  | 'VIDEO_METADATA_GPS'
  | 'TEXT_COORDINATES'
  | 'TEXT_LANDMARK_MATCH'
  | 'GNSS_SATELLITE_GPS'
  | 'OFFLINE_CACHED_GPS'
  | 'MANUAL_SELECTION';

export interface ClientExtractedLocation {
  latitude: number;
  longitude: number;
  address: string;
  provenance: ClientLocationProvenance;
}

const LAST_GPS_KEY = 'aura_last_known_gps';

export function saveLastKnownGps(lat: number, lng: number, label: string) {
  try {
    localStorage.setItem(LAST_GPS_KEY, JSON.stringify({ lat, lng, label, savedAt: new Date().toISOString() }));
  } catch {
    // Ignore storage errors
  }
}

export function getLastKnownGps(): { lat: number; lng: number; label: string } | null {
  try {
    const raw = localStorage.getItem(LAST_GPS_KEY);
    return raw ? (JSON.parse(raw) as { lat: number; lng: number; label: string }) : null;
  } catch {
    return null;
  }
}

const LANDMARKS = [
  { keywords: ['riverfront', 'road_104', 'road 104', 'arterial'], label: 'Riverfront Arterial Hwy (ROAD_104)', lat: 37.7742, lng: -122.421 },
  { keywords: ['central crossing', 'route_21', 'route 21'], label: 'Central Crossing (ROUTE_21)', lat: 37.775, lng: -122.415 },
  { keywords: ['hospital', 'metro general', 'medical district'], label: 'Metro General Hospital (HOSPITAL_03)', lat: 37.777, lng: -122.404 },
  { keywords: ['shelter', 'highland'], label: 'Highland Community Shelter (SHELTER_01)', lat: 37.782, lng: -122.402 },
  { keywords: ['civic plaza', 'substation'], label: 'Central Civic Substation & Plaza (CIVIC_01)', lat: 37.781, lng: -122.42 },
  { keywords: ['south harbor', 'harbor'], label: 'South Harbor (N7)', lat: 37.767, lng: -122.414 },
  { keywords: ['west depot', 'depot'], label: 'West Emergency Operations Depot (DEPOT_01)', lat: 37.77, lng: -122.43 },
  { keywords: ['north ridge', 'ridge bypass'], label: 'North Ridge Bypass (N5)', lat: 37.785, lng: -122.412 },
  { keywords: ['new delhi', 'delhi', 'connaught', 'ito'], label: 'New Delhi Central', lat: 28.6139, lng: 77.209 },
  { keywords: ['mumbai', 'bandra', 'dadar', 'andheri', 'colaba'], label: 'Mumbai Metro', lat: 19.076, lng: 72.8777 },
  { keywords: ['bengaluru', 'bangalore', 'koramangala', 'indiranagar', 'whitefield'], label: 'Bengaluru Metro', lat: 12.9716, lng: 77.5946 },
  { keywords: ['chennai', 'adyar', 't nagar', 'marina', 'velachery'], label: 'Chennai Metro', lat: 13.0827, lng: 80.2707 },
  { keywords: ['kolkata', 'howrah', 'salt lake', 'park street'], label: 'Kolkata Metro', lat: 22.5726, lng: 88.3639 },
  { keywords: ['hyderabad', 'secunderabad', 'gachibowli', 'banjara hills'], label: 'Hyderabad Metro', lat: 17.385, lng: 78.4867 },
  { keywords: ['pune', 'shivajinagar', 'hinjewadi', 'kothrud'], label: 'Pune Metro', lat: 18.5204, lng: 73.8567 },
];

export function extractLocationFromTextOffline(text: string): ClientExtractedLocation | null {
  if (!text) return null;
  const coordMatch = text.match(/(-?\d{1,2}\.\d{3,7})\s*[,\s]\s*(-?\d{1,3}\.\d{3,7})/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return {
        latitude: Number(lat.toFixed(5)),
        longitude: Number(lng.toFixed(5)),
        address: `Coordinates in text (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        provenance: 'TEXT_COORDINATES',
      };
    }
  }

  const lower = text.toLowerCase();
  for (const lm of LANDMARKS) {
    if (lm.keywords.some((kw) => lower.includes(kw))) {
      return {
        latitude: lm.lat,
        longitude: lm.lng,
        address: lm.label,
        provenance: 'TEXT_LANDMARK_MATCH',
      };
    }
  }
  return null;
}

export async function extractLocationFromFileOffline(file: File): Promise<ClientExtractedLocation | null> {
  const sliceSize = Math.min(file.size, 2 * 1024 * 1024);
  const buffer = await file.slice(0, sliceSize).arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  if (file.type === 'image/jpeg' || file.name.toLowerCase().endsWith('.jpg') || file.name.toLowerCase().endsWith('.jpeg')) {
    const jpegLoc = parseJpegExifGps(view, bytes);
    if (jpegLoc) return jpegLoc;
  }

  if (file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name)) {
    const decoder = new TextDecoder('latin1');
    const headText = decoder.decode(bytes);
    let combined = headText;
    if (file.size > sliceSize) {
      const tailStart = Math.max(0, file.size - 512 * 1024);
      const tailBuf = await file.slice(tailStart, file.size).arrayBuffer();
      combined += '\n' + decoder.decode(new Uint8Array(tailBuf));
    }
    const iso = combined.match(/([+-]\d{1,2}\.\d{3,7})([+-]\d{1,3}\.\d{3,7})/);
    if (iso) {
      const lat = Number(iso[1]);
      const lng = Number(iso[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return {
          latitude: Number(lat.toFixed(5)),
          longitude: Number(lng.toFixed(5)),
          address: `Video GPS Metadata (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          provenance: 'VIDEO_METADATA_GPS',
        };
      }
    }
  }

  return null;
}

function parseJpegExifGps(view: DataView, bytes: Uint8Array): ClientExtractedLocation | null {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const len = view.getUint16(offset + 2, false);
    if (marker === 0xe1 && len >= 16) {
      const hdr = String.fromCharCode(...bytes.slice(offset + 4, offset + 10));
      if (hdr === 'Exif\0\0') {
        return parseTiff(view, bytes, offset + 10);
      }
    }
    offset += 2 + len;
  }
  return null;
}

function parseTiff(view: DataView, bytes: Uint8Array, tiffStart: number): ClientExtractedLocation | null {
  if (tiffStart + 8 > bytes.length) return null;
  const endian = String.fromCharCode(bytes[tiffStart], bytes[tiffStart + 1]);
  const le = endian === 'II';
  if (!le && endian !== 'MM') return null;

  const ifd0Offset = view.getUint32(tiffStart + 4, le);
  const ifd0Pos = tiffStart + ifd0Offset;
  if (ifd0Pos + 2 > bytes.length) return null;

  const entries = view.getUint16(ifd0Pos, le);
  let gpsOffset: number | null = null;
  for (let i = 0; i < entries; i++) {
    const pos = ifd0Pos + 2 + i * 12;
    if (pos + 12 > bytes.length) break;
    if (view.getUint16(pos, le) === 0x8825) {
      gpsOffset = view.getUint32(pos + 8, le);
      break;
    }
  }
  if (gpsOffset === null) return null;

  const gpsPos = tiffStart + gpsOffset;
  if (gpsPos + 2 > bytes.length) return null;
  const gpsEntries = view.getUint16(gpsPos, le);

  let latRef = 'N';
  let lngRef = 'E';
  let latVal: number | null = null;
  let lngVal: number | null = null;

  const readDms = (valOffset: number): number | null => {
    const abs = tiffStart + valOffset;
    if (abs + 24 > bytes.length) return null;
    const nums: number[] = [];
    for (let k = 0; k < 3; k++) {
      const n = view.getUint32(abs + k * 8, le);
      const d = view.getUint32(abs + k * 8 + 4, le);
      if (d === 0) return null;
      nums.push(n / d);
    }
    return nums[0] + nums[1] / 60 + nums[2] / 3600;
  };

  for (let i = 0; i < gpsEntries; i++) {
    const pos = gpsPos + 2 + i * 12;
    if (pos + 12 > bytes.length) break;
    const tag = view.getUint16(pos, le);
    const valOffset = view.getUint32(pos + 8, le);
    if (tag === 1) latRef = String.fromCharCode(bytes[pos + 8]).toUpperCase();
    else if (tag === 2) latVal = readDms(valOffset);
    else if (tag === 3) lngRef = String.fromCharCode(bytes[pos + 8]).toUpperCase();
    else if (tag === 4) lngVal = readDms(valOffset);
  }

  if (latVal === null || lngVal === null) return null;
  const finalLat = latRef === 'S' ? -latVal : latVal;
  const finalLng = lngRef === 'W' ? -lngVal : lngVal;
  return {
    latitude: Number(finalLat.toFixed(5)),
    longitude: Number(finalLng.toFixed(5)),
    address: `Photo EXIF GPS (${finalLat.toFixed(4)}, ${finalLng.toFixed(4)})`,
    provenance: 'IMAGE_EXIF_GPS',
  };
}
