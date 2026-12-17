import { greatCirclePoints, type GeoPoint } from '@/features/travel/travel-routes';

const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

/** Converts a `HexMapData` unit vector (`ux, uy, uz`) back to degrees. */
export function unitToLatLonDeg(u: { ux: number; uy: number; uz: number }): GeoPoint {
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, -u.uy))) * RAD_TO_DEG,
    lon: Math.atan2(u.ux, u.uz) * RAD_TO_DEG,
  };
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface RouteMapFrame {
  centerLat: number;
  centerLon: number;
  cosLat: number;
  scale: number;
  width: number;
  height: number;
  /** Visible latitude bounds for culling land dots. */
  minLat: number;
  maxLat: number;
  /** Maximum wrapped delta-longitude visible from `centerLon`. */
  maxAbsDlon: number;
  /** Projected route polyline in canvas CSS pixels. */
  path: ProjectedPoint[];
  origin: ProjectedPoint;
  destination: ProjectedPoint;
  /** Midpoint position and screen-space heading (radians, 0 = east). */
  plane: { x: number; y: number; angle: number };
  /** Project any geographic coordinate into canvas CSS pixels. */
  project: (lat: number, lon: number) => ProjectedPoint;
}

/** Wraps a longitude difference into [-180, 180]. */
export function wrapDeltaLon(dlon: number): number {
  let d = ((dlon + 180) % 360 + 360) % 360 - 180;
  if (d === -180 && dlon > 0) d = 180;
  return d;
}

/** Circular mean of longitudes in degrees, safe across the antimeridian. */
export function circularMeanLon(lons: readonly number[]): number {
  let sinSum = 0;
  let cosSum = 0;
  for (const lon of lons) {
    const rad = lon * DEG_TO_RAD;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  if (Math.hypot(sinSum, cosSum) < 1e-9) return lons[0] ?? 0;
  return Math.atan2(sinSum, cosSum) * RAD_TO_DEG;
}

/**
 * Computes a north-up, antimeridian-safe framing for a flight route inside a
 * `width × height` canvas, returning the projected path, endpoints, plane
 * bearing, and a fast `project(lat, lon)` closure for dot-matrix land cells.
 */
export function buildRouteMapFrame(
  origin: GeoPoint,
  destination: GeoPoint,
  width: number,
  height: number,
  options?: {
    trackPoints?: readonly [number, number][] | null;
    paddingX?: number;
    paddingY?: number;
  },
): RouteMapFrame {
  const padX = options?.paddingX ?? Math.max(28, width * 0.14);
  const padY = options?.paddingY ?? Math.max(20, height * 0.16);

  const geoPath: GeoPoint[] =
    options?.trackPoints && options.trackPoints.length >= 2
      ? options.trackPoints.map(([lat, lon]) => ({ lat, lon }))
      : greatCirclePoints(origin, destination, 64);

  const centerLon = circularMeanLon(geoPath.map(p => p.lon));

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minDlon = Infinity;
  let maxDlon = -Infinity;
  for (const p of geoPath) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    const dlon = wrapDeltaLon(p.lon - centerLon);
    if (dlon < minDlon) minDlon = dlon;
    if (dlon > maxDlon) maxDlon = dlon;
  }

  const centerLat = Math.max(-75, Math.min(75, (minLat + maxLat) / 2));
  const midDlon = (minDlon + maxDlon) / 2;
  const adjustedCenterLon = wrapDeltaLon(centerLon + midDlon);
  const cosLat = Math.max(0.35, Math.cos(centerLat * DEG_TO_RAD));

  // Keep short hops zoomed out enough to show recognizable coastlines.
  const rawSpanX = Math.max(12, (maxDlon - minDlon) * cosLat);
  const rawSpanY = Math.max(7, maxLat - minLat);

  const usableW = Math.max(40, width - padX * 2);
  const usableH = Math.max(28, height - padY * 2);
  const scale = Math.min(usableW / rawSpanX, usableH / rawSpanY);

  const project = (lat: number, lon: number): ProjectedPoint => ({
    x: width / 2 + wrapDeltaLon(lon - adjustedCenterLon) * cosLat * scale,
    y: height / 2 - (lat - centerLat) * scale,
  });

  const path = geoPath.map(p => project(p.lat, p.lon));
  const originPt = path[0] ?? project(origin.lat, origin.lon);
  const destPt = path[path.length - 1] ?? project(destination.lat, destination.lon);

  const midIdx = Math.floor(path.length / 2);
  const prevIdx = Math.max(0, midIdx - 2);
  const nextIdx = Math.min(path.length - 1, midIdx + 2);
  const pMid = path[midIdx] ?? originPt;
  const pPrev = path[prevIdx] ?? originPt;
  const pNext = path[nextIdx] ?? destPt;
  const angle = Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x);

  const halfLatSpan = height / (2 * scale) + 4;
  const halfLonSpan = Math.min(180, width / (2 * scale * cosLat) + 6);

  return {
    centerLat,
    centerLon: adjustedCenterLon,
    cosLat,
    scale,
    width,
    height,
    minLat: Math.max(-85, centerLat - halfLatSpan),
    maxLat: Math.min(85, centerLat + halfLatSpan),
    maxAbsDlon: halfLonSpan,
    path,
    origin: originPt,
    destination: destPt,
    plane: { x: pMid.x, y: pMid.y, angle },
    project,
  };
}

/** Picks a clean graticule step in degrees for the visible latitude span. */
export function graticuleStepDeg(latSpan: number): number {
  if (latSpan <= 18) return 5;
  if (latSpan <= 45) return 10;
  if (latSpan <= 90) return 20;
  return 30;
}
