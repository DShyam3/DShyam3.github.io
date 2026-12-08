import { haversineKm, type GeoPoint } from './travel-routes';

export const TRACK_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const TRACK_MAX_STORED_POINTS = 160;

export type TrackTuple = [number, number]; // [lat, lon]

export interface ParsedTrack {
  format: 'kml' | 'gpx' | 'csv';
  rawCount: number;
  points: TrackTuple[];
  distanceKm: number;
}

function validCoord(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/** Perpendicular distance in degrees from point `p` to segment `a`-`b` (antimeridian-safe). */
function perpDistDeg(p: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  let dx = b.lon - a.lon;
  if (dx > 180) dx -= 360;
  else if (dx < -180) dx += 360;
  const dy = b.lat - a.lat;

  let px = p.lon - a.lon;
  if (px > 180) px -= 360;
  else if (px < -180) px += 360;
  const py = p.lat - a.lat;

  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  return Math.hypot(px - t * dx, py - t * dy);
}

function rdp(points: GeoPoint[], epsilon: number): GeoPoint[] {
  if (points.length <= 2) return points;
  let maxDist = -1;
  let maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDistDeg(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdp(points.slice(0, maxIdx + 1), epsilon);
    const right = rdp(points.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/** Simplifies a dense GPS/ADS-B track down to at most `maxPoints` while preserving turns & approaches. */
export function simplifyTrack(raw: GeoPoint[], maxPoints = TRACK_MAX_STORED_POINTS): TrackTuple[] {
  if (raw.length < 2) return [];
  // Drop consecutive identical points first.
  const deduped: GeoPoint[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const prev = deduped[deduped.length - 1];
    if (Math.abs(raw[i].lat - prev.lat) > 1e-5 || Math.abs(raw[i].lon - prev.lon) > 1e-5) {
      deduped.push(raw[i]);
    }
  }
  if (deduped.length < 2) return [];

  let simplified = deduped;
  if (simplified.length > maxPoints) {
    let epsilon = 0.002;
    while (simplified.length > maxPoints && epsilon < 2) {
      simplified = rdp(deduped, epsilon);
      epsilon *= 1.65;
    }
    if (simplified.length > maxPoints) {
      const stride = (simplified.length - 1) / (maxPoints - 1);
      const sampled: GeoPoint[] = [];
      for (let i = 0; i < maxPoints; i++) sampled.push(simplified[Math.round(i * stride)]);
      simplified = sampled;
    }
  }
  return simplified.map(p => [round4(p.lat), round4(p.lon)]);
}

/** Computes cumulative ground-track distance in km across ordered waypoints. */
export function trackDistanceKm(points: GeoPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineKm(points[i - 1], points[i]);
  }
  return Math.round(total * 10) / 10;
}

function parseKml(text: string): GeoPoint[] {
  const points: GeoPoint[] = [];
  // 1. FlightAware / FR24 <gx:coord>lon lat [alt]</gx:coord>
  const gxRe = /<gx:coord>\s*([^\s<]+)\s+([^\s<]+)(?:\s+[^\s<]+)?\s*<\/gx:coord>/gi;
  let match: RegExpExecArray | null;
  while ((match = gxRe.exec(text)) !== null) {
    const lon = Number(match[1]);
    const lat = Number(match[2]);
    if (validCoord(lat, lon)) points.push({ lat, lon });
  }
  if (points.length >= 2) return points;

  // 2. Standard KML <coordinates>lon,lat[,alt] ...</coordinates>
  const coordRe = /<coordinates[^>]*>([\s\S]*?)<\/coordinates>/gi;
  while ((match = coordRe.exec(text)) !== null) {
    const tokens = match[1].trim().split(/\s+/);
    for (const token of tokens) {
      const [lonStr, latStr] = token.split(',');
      const lon = Number(lonStr);
      const lat = Number(latStr);
      if (validCoord(lat, lon)) points.push({ lat, lon });
    }
  }
  return points;
}

function parseGpx(text: string): GeoPoint[] {
  const points: GeoPoint[] = [];
  const ptRe = /<(?:trkpt|rtept)\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = ptRe.exec(text)) !== null) {
    const tag = match[0];
    const latM = /\blat=["']([^"']+)["']/i.exec(tag);
    const lonM = /\blon=["']([^"']+)["']/i.exec(tag);
    if (!latM || !lonM) continue;
    const lat = Number(latM[1]);
    const lon = Number(lonM[1]);
    if (validCoord(lat, lon)) points.push({ lat, lon });
  }
  return points;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseTrackCsv(text: string): GeoPoint[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 3) return [];
  const headers = splitCsvLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const posIdx = headers.indexOf('position');
  const latIdx = headers.findIndex(h => h === 'lat' || h === 'latitude');
  const lonIdx = headers.findIndex(h => h === 'lon' || h === 'lng' || h === 'longitude');
  if (posIdx < 0 && (latIdx < 0 || lonIdx < 0)) return [];

  const points: GeoPoint[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    let lat = NaN;
    let lon = NaN;
    if (posIdx >= 0 && cols[posIdx]) {
      const [a, b] = cols[posIdx].split(',');
      lat = Number(a);
      lon = Number(b);
    } else if (latIdx >= 0 && lonIdx >= 0) {
      lat = Number(cols[latIdx]);
      lon = Number(cols[lonIdx]);
    }
    if (validCoord(lat, lon)) points.push({ lat, lon });
  }
  return points;
}

/** Parses a KML, GPX, or Flightradar24 CSV track file locally in the browser. */
export function parseTrackFile(text: string, filename = ''): ParsedTrack {
  if (new TextEncoder().encode(text).length > TRACK_FILE_MAX_BYTES) {
    throw new Error('Track file must be smaller than 10 MB.');
  }
  const lowerName = filename.toLowerCase();
  const trimmed = text.trim();

  let format: 'kml' | 'gpx' | 'csv';
  let raw: GeoPoint[];

  if (lowerName.endsWith('.gpx') || /<gpx\b/i.test(trimmed)) {
    format = 'gpx';
    raw = parseGpx(trimmed);
  } else if (lowerName.endsWith('.kml') || /<kml\b|<gx:coord>|<coordinates>/i.test(trimmed)) {
    format = 'kml';
    raw = parseKml(trimmed);
  } else {
    format = 'csv';
    raw = parseTrackCsv(trimmed);
  }

  if (raw.length < 2) {
    throw new Error('No valid track coordinates found. Upload a Flightradar24/FlightAware KML, a GPX file, or a track CSV.');
  }

  const points = simplifyTrack(raw);
  if (points.length < 2) {
    throw new Error('Track has fewer than two distinct points.');
  }
  return {
    format,
    rawCount: raw.length,
    points,
    distanceKm: trackDistanceKm(raw),
  };
}
