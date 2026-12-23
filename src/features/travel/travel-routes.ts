import { useEffect, useState } from 'react';
import type { TravelItinerary, TravelItineraryKind, TravelTransportKind } from './journal-types';

export interface AirportCoord {
  code: string;
  lat: number;
  lon: number;
  country: string;
  city: string;
}

export type AirportCoordsMap = ReadonlyMap<string, AirportCoord>;

export function validCoord(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

// Stored JSON can contain malformed waypoints. Skipping one would invent a segment.
export function isRecordedTrack(value: unknown): value is [number, number][] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 500) return false;
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2 || !validCoord(point[0], point[1])) return false;
  }
  return true;
}

export const TRANSPORT_KINDS: readonly TravelTransportKind[] = ['flight', 'train', 'ferry', 'bus', 'drive'];

export const TRANSPORT_LABELS: Record<TravelTransportKind, string> = {
  flight: 'Flights',
  train: 'Trains',
  ferry: 'Ferries',
  bus: 'Buses',
  drive: 'Drives',
};

export function isTransportKind(kind: TravelItineraryKind): kind is TravelTransportKind {
  return (TRANSPORT_KINDS as readonly string[]).includes(kind);
}

/** Unpacks the OurAirports coordinate table: `IATA|lat|lon|ISO2|municipality` per line. */
export function parseAirportCoords(packed: string): AirportCoordsMap {
  const map = new Map<string, AirportCoord>();
  if (!packed) return map;
  for (const line of packed.split('\n')) {
    if (!line) continue;
    const parts = line.split('|');
    if (parts.length < 4) continue;
    const code = parts[0];
    const lat = Number(parts[1]);
    const lon = Number(parts[2]);
    const country = parts[3];
    const city = parts.slice(4).join('|');
    if (code.length === 3 && Number.isFinite(lat) && Number.isFinite(lon)) {
      map.set(code, { code, lat, lon, country, city });
    }
  }
  return map;
}

let cachedCoords: AirportCoordsMap | null = null;
let pendingCoords: Promise<AirportCoordsMap> | null = null;

/** Lazy-loaded ~90 KB gzipped chunk; fetched once only when Routes overlay or Wrapped is opened. */
export function loadAirportCoords(): Promise<AirportCoordsMap> {
  if (cachedCoords) return Promise.resolve(cachedCoords);
  pendingCoords ??= import('./airport-coords.data')
    .then(mod => (cachedCoords = parseAirportCoords(mod.AIRPORT_COORDS_PACKED)))
    .catch(err => {
      pendingCoords = null;
      throw err;
    });
  return pendingCoords;
}

export function useAirportCoords(enabled: boolean): AirportCoordsMap | null {
  const [coords, setCoords] = useState<AirportCoordsMap | null>(cachedCoords);
  useEffect(() => {
    if (!enabled || coords) return;
    let live = true;
    loadAirportCoords()
      .then(table => { if (live) setCoords(table); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [enabled, coords]);
  return coords;
}

const EARTH_RADIUS_KM = 6371.0088;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface GeoPoint {
  lat: number;
  lon: number;
}

/** Great-circle distance in kilometres using the Haversine formula. */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLon = (b.lon - a.lon) * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Spherical linear interpolation along the great-circle arc between two points. */
export function greatCirclePoints(a: GeoPoint, b: GeoPoint, segments = 32): GeoPoint[] {
  const steps = Math.max(2, segments);
  const lat1 = a.lat * DEG_TO_RAD;
  const lon1 = a.lon * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const lon2 = b.lon * DEG_TO_RAD;

  const x1 = Math.cos(lat1) * Math.cos(lon1);
  const y1 = Math.cos(lat1) * Math.sin(lon1);
  const z1 = Math.sin(lat1);

  const x2 = Math.cos(lat2) * Math.cos(lon2);
  const y2 = Math.cos(lat2) * Math.sin(lon2);
  const z2 = Math.sin(lat2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);
  if (omega < 1e-6) return [a, b];

  const sinOmega = Math.sin(omega);
  const points: GeoPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let x: number;
    let y: number;
    let z: number;
    if (sinOmega < 1e-6) {
      // Near-antipodal fallback: linear interpolation normalized onto unit sphere.
      x = x1 * (1 - t) + x2 * t;
      y = y1 * (1 - t) + y2 * t;
      z = z1 * (1 - t) + z2 * t;
    } else {
      const w1 = Math.sin((1 - t) * omega) / sinOmega;
      const w2 = Math.sin(t * omega) / sinOmega;
      x = w1 * x1 + w2 * x2;
      y = w1 * y1 + w2 * y2;
      z = w1 * z1 + w2 * z2;
    }
    const len = Math.hypot(x, y, z) || 1;
    points.push({
      lat: Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD_TO_DEG,
      lon: Math.atan2(y / len, x / len) * RAD_TO_DEG,
    });
  }
  return points;
}

/** Splits a polyline at antimeridian crossings so flat-map strokes never streak across the world. */
export function splitAntimeridian(points: GeoPoint[]): GeoPoint[][] {
  if (points.length < 2) return points.length ? [points] : [];
  const chunks: GeoPoint[][] = [];
  let current: GeoPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const next = points[i];
    if (Math.abs(next.lon - prev.lon) > 180) {
      const sign = prev.lon >= 0 ? 1 : -1;
      const edgeLon = sign * 180;
      const wrappedNextLon = next.lon + sign * 360;
      const denom = wrappedNextLon - prev.lon;
      const frac = Math.abs(denom) > 1e-9 ? (edgeLon - prev.lon) / denom : 0.5;
      const crossLat = prev.lat + (next.lat - prev.lat) * Math.max(0, Math.min(1, frac));
      current.push({ lat: crossLat, lon: edgeLon });
      chunks.push(current);
      current = [{ lat: crossLat, lon: -edgeLon }, next];
    } else {
      current.push(next);
    }
  }
  if (current.length >= 2) chunks.push(current);
  return chunks;
}

export interface ResolvedStop {
  key: string;
  code: string;
  label: string;
  country: string | null;
  lat: number;
  lon: number;
}

export interface ResolvedLeg {
  item: TravelItinerary;
  kind: TravelTransportKind;
  origin: ResolvedStop;
  destination: ResolvedStop;
  distanceKm: number;
  durationMinutes: number | null;
  durationEstimated: boolean;
}

function resolveStop(
  rawPlace: string | null,
  lat: number | null | undefined,
  lon: number | null | undefined,
  airports: AirportCoordsMap | null,
): ResolvedStop | null {
  const trimmed = rawPlace?.trim() ?? '';
  if (airports && /^[A-Z]{3}$/.test(trimmed)) {
    const ap = airports.get(trimmed);
    if (ap) {
      return {
        key: ap.code,
        code: ap.code,
        label: ap.city ? `${ap.city} (${ap.code})` : ap.code,
        country: ap.country,
        lat: ap.lat,
        lon: ap.lon,
      };
    }
  }
  if (typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)) {
    const label = trimmed || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    return {
      key: `${label}:${lat.toFixed(2)},${lon.toFixed(2)}`,
      code: trimmed.slice(0, 6) || 'STOP',
      label,
      country: null,
      lat,
      lon,
    };
  }
  return null;
}

/** Estimates block time in minutes for a flight from great-circle distance when no actual duration is stored. */
export function estimateFlightMinutes(distanceKm: number): number {
  if (distanceKm <= 0) return 0;
  return Math.round((distanceKm / 810) * 60 + 25);
}

/** Resolves a transport itinerary row into mappable endpoints, distance, and duration. */
export function resolveLeg(item: TravelItinerary, airports: AirportCoordsMap | null): ResolvedLeg | null {
  if (!isTransportKind(item.kind)) return null;
  const origin = resolveStop(item.origin, item.origin_lat, item.origin_lon, airports);
  const destination = resolveStop(item.destination, item.dest_lat, item.dest_lon, airports);
  if (!origin || !destination) return null;

  const computedKm = haversineKm(origin, destination);
  const distanceKm = typeof item.distance_km === 'number' && item.distance_km > 0
    ? item.distance_km
    : Math.round(computedKm * 10) / 10;

  let durationMinutes: number | null = null;
  let durationEstimated = false;
  if (typeof item.duration_minutes === 'number' && item.duration_minutes > 0) {
    durationMinutes = item.duration_minutes;
  } else if (item.kind === 'flight' && distanceKm > 0) {
    durationMinutes = estimateFlightMinutes(distanceKm);
    durationEstimated = true;
  }

  return {
    item,
    kind: item.kind,
    origin,
    destination,
    distanceKm,
    durationMinutes,
    durationEstimated,
  };
}

export type TravelPeriod =
  | { kind: 'all' }
  | { kind: 'decade'; decade: number }
  | { kind: 'year'; year: number };

export function matchesPeriod(date: string | null, period: TravelPeriod): boolean {
  if (period.kind === 'all') return true;
  if (!date || date.length < 4) return false;
  const year = Number(date.slice(0, 4));
  if (!Number.isFinite(year)) return false;
  if (period.kind === 'year') return year === period.year;
  return year >= period.decade && year < period.decade + 10;
}

export function periodLabel(period: TravelPeriod): string {
  if (period.kind === 'all') return 'All time';
  if (period.kind === 'decade') return `${period.decade}s`;
  return String(period.year);
}

export function filterTransportItems(
  items: TravelItinerary[],
  options: {
    period?: TravelPeriod;
    mode?: TravelTransportKind | 'all';
    includePlanned?: boolean;
    tripId?: string;
  } = {},
): TravelItinerary[] {
  const period = options.period ?? { kind: 'all' };
  const mode = options.mode ?? 'all';
  const includePlanned = options.includePlanned ?? false;
  return items.filter(item => {
    if (options.tripId !== undefined && item.trip_id !== options.tripId) return false;
    if (!isTransportKind(item.kind)) return false;
    if (item.status === 'cancelled') return false;
    if (!includePlanned && item.status !== 'completed') return false;
    if (mode !== 'all' && item.kind !== mode) return false;
    return matchesPeriod(item.start_date, period);
  });
}

export function availablePeriods(items: TravelItinerary[]): { years: number[]; decades: number[] } {
  const years = new Set<number>();
  const decades = new Set<number>();
  for (const item of items) {
    if (!isTransportKind(item.kind) || item.status !== 'completed' || !item.start_date) continue;
    const year = Number(item.start_date.slice(0, 4));
    if (Number.isFinite(year) && year >= 1900 && year <= 2100) {
      years.add(year);
      decades.add(Math.floor(year / 10) * 10);
    }
  }
  return {
    years: [...years].sort((a, b) => b - a),
    decades: [...decades].sort((a, b) => b - a),
  };
}

export function availableModes(items: TravelItinerary[]): TravelTransportKind[] {
  const present = new Set<TravelTransportKind>();
  for (const item of items) {
    if (isTransportKind(item.kind) && item.status !== 'cancelled') present.add(item.kind);
  }
  return TRANSPORT_KINDS.filter(kind => present.has(kind));
}

export interface AggregatedRoute {
  key: string;
  kind: TravelTransportKind;
  a: ResolvedStop;
  b: ResolvedStop;
  count: number;
  distanceKm: number;
  totalDistanceKm: number;
  trackPoints?: [number, number][] | null;
  items: TravelItinerary[];
}

export interface AggregatedStop {
  stop: ResolvedStop;
  count: number;
  modes: TravelTransportKind[];
  items: TravelItinerary[];
}

/** Merges outbound/return legs into map-ready route arcs and unique stop pins. */
export function aggregateRoutes(legs: ResolvedLeg[]): {
  routes: AggregatedRoute[];
  stops: AggregatedStop[];
} {
  const routeMap = new Map<string, AggregatedRoute>();
  const stopMap = new Map<string, { stop: ResolvedStop; count: number; modes: Set<TravelTransportKind>; items: TravelItinerary[] }>();

  const recordStop = (stop: ResolvedStop, kind: TravelTransportKind, item: TravelItinerary) => {
    const existing = stopMap.get(stop.key);
    if (existing) {
      existing.count++;
      existing.modes.add(kind);
      if (existing.items[existing.items.length - 1]?.id !== item.id) existing.items.push(item);
    } else {
      stopMap.set(stop.key, { stop, count: 1, modes: new Set([kind]), items: [item] });
    }
  };

  for (const leg of legs) {
    recordStop(leg.origin, leg.kind, leg.item);
    recordStop(leg.destination, leg.kind, leg.item);

    const [first, second] = leg.origin.key <= leg.destination.key
      ? [leg.origin, leg.destination]
      : [leg.destination, leg.origin];
    const key = `${leg.kind}:${first.key}--${second.key}`;
    const existing = routeMap.get(key);
    const legTrack = isRecordedTrack(leg.item.track_points) ? leg.item.track_points : null;
    if (existing) {
      existing.count++;
      existing.totalDistanceKm = Math.round((existing.totalDistanceKm + leg.distanceKm) * 10) / 10;
      if (legTrack) existing.trackPoints = legTrack;
      existing.items.push(leg.item);
    } else {
      routeMap.set(key, {
        key,
        kind: leg.kind,
        a: first,
        b: second,
        count: 1,
        distanceKm: leg.distanceKm,
        totalDistanceKm: leg.distanceKm,
        trackPoints: legTrack,
        items: [leg.item],
      });
    }
  }

  const routes = [...routeMap.values()].sort((x, y) => y.count - x.count || y.distanceKm - x.distanceKm);
  const stops = [...stopMap.values()]
    .map(entry => ({
      stop: entry.stop,
      count: entry.count,
      modes: [...entry.modes],
      items: entry.items,
    }))
    .sort((x, y) => y.count - x.count || x.stop.code.localeCompare(y.stop.code));

  return { routes, stops };
}
