import { latLngToCell } from 'h3-js';
import type { MapProjection } from '@/lib/mapProjections';
import type { TravelTransportKind } from '@/features/travel/journal-types';
import { vehicleMarker } from './vehicleMarker';
import { greatCirclePoints, haversineKm, isRecordedTrack, splitAntimeridian, type GeoPoint } from '@/features/travel/travel-routes';
import { projectToGlobe, type GlobeView } from './globeProjection';
import type { SelectedHex } from './globeHelpers';
import type { ShownRes } from './hexLevels';

export interface MapRouteEndpoint {
  key: string;
  code: string;
  label: string;
  country?: string | null;
  lat: number;
  lon: number;
}

export interface MapRouteArc {
  key: string;
  kind: TravelTransportKind;
  a: MapRouteEndpoint;
  b: MapRouteEndpoint;
  count: number;
  distanceKm: number;
  trackPoints?: [number, number][] | null;
}

export interface MapRouteStop {
  key: string;
  code: string;
  label: string;
  lat: number;
  lon: number;
  count: number;
  modes?: TravelTransportKind[];
}

export type RouteHit =
  | { type: 'route'; key: string }
  | { type: 'stop'; key: string };

export interface MapReplayLeg {
  key: string;
  kind: TravelTransportKind;
  a: MapRouteEndpoint;
  b: MapRouteEndpoint;
  distanceKm: number;
  vehicleType?: string | null;
  trackPoints?: [number, number][] | null;
}

export interface MapReplayState {
  legs: MapReplayLeg[];
  legIndex: number;
  legProgress: number;
  /** When true, smoothly zoom in and track the plane on the globe/map. */
  follow?: boolean;
}

type PathPoint = GeoPoint & { t: number };
type LegPath = Pick<MapReplayLeg, 'a' | 'b' | 'trackPoints'> & { distanceKm?: number };
const legPathCache = new WeakMap<LegPath, PathPoint[][]>();

// Distance, not GPS sampling frequency, controls speed and height along the path.
function legPath(leg: LegPath): PathPoint[][] {
  const hit = legPathCache.get(leg);
  if (hit) return hit;
  const points = isRecordedTrack(leg.trackPoints)
    ? leg.trackPoints.map(([lat, lon]) => ({ lat, lon }))
    : greatCirclePoints(leg.a, leg.b, Math.max(24, Math.min(56, Math.round((leg.distanceKm ?? 5000) / 200) + 18)));
  let total = 0;
  const chunks = splitAntimeridian(points).map(chunk => chunk.map((point, i) => {
    if (i) total += haversineKm(chunk[i - 1], point);
    return { lat: point.lat, lon: point.lon, t: total };
  }));
  for (const chunk of chunks) for (const point of chunk) point.t /= total || 1;
  legPathCache.set(leg, chunks);
  return chunks;
}

export function sampleLegPathAt(leg: LegPath, t: number): GeoPoint {
  const chunks = legPath(leg);
  const points = chunks.find(chunk => chunk[chunk.length - 1].t >= t) ?? chunks[chunks.length - 1];
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (points[mid].t < t) lo = mid;
    else hi = mid;
  }
  const a = points[lo], b = points[hi];
  const f = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1)));
  return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}

const pathCache = new Map<string, Path2D>();
function getPath2D(svg: string): Path2D {
  let path = pathCache.get(svg);
  if (!path) {
    path = new Path2D(svg);
    pathCache.set(svg, path);
  }
  return path;
}

function drawVehicleGlyph(
  ctx: CanvasRenderingContext2D,
  leg: MapReplayLeg,
  { x, y, angle }: { x: number; y: number; angle: number },
  accentColor: string,
) {
  const marker = vehicleMarker(leg.kind, leg.vehicleType);
  const path = getPath2D(marker.path);
  const scale = marker.scale * 1.28;
  ctx.save();
  ctx.translate(x, y);
  // All paths point North (-Y); rotate +90deg so heading 0 points East (+X).
  ctx.rotate(angle + Math.PI / 2);
  ctx.scale(scale, scale);
  ctx.translate(-12, -12);

  ctx.lineJoin = 'round';
  // A double keyline stays visible across both satellite shadows and light land.
  ctx.lineWidth = 3.2 / scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.stroke(path);
  ctx.lineWidth = 1.9 / scale;
  ctx.strokeStyle = '#10202c';
  ctx.stroke(path);
  ctx.fillStyle = leg.kind === 'flight' ? '#ffcc32' : leg.kind === 'ferry' ? '#41e2cc' : accentColor;
  ctx.fill(path);
  if (leg.kind === 'ferry') {
    ctx.fillStyle = '#10202c';
    ctx.fillRect(8.5, 9, 7, 2);
    ctx.fillRect(10, 12, 4, 5);
  }
  ctx.restore();
}

interface SampledPoint {
  latRad: number;
  lonRad: number;
  ux: number;
  uy: number;
  uz: number;
  /** Altitude factor above unit sphere (1.0 on surface, >1.0 for flight arc peak). */
  alt: number;
}

export interface PreparedRoute {
  arc: MapRouteArc;
  /** Antimeridian-split chunks of sampled points. */
  chunks: SampledPoint[][];
}

export interface PreparedStop {
  stop: MapRouteStop;
  latRad: number;
  lonRad: number;
  ux: number;
  uy: number;
  uz: number;
  /** Precomputed H3 cell index at each zoom resolution (3 = 120 km .. 8 = 1 km). */
  h3ByRes: Record<ShownRes, string>;
}

export interface ProjectedRouteFrame {
  routes: { key: string; segments: [number, number][][] }[];
  stops: { key: string; x: number; y: number; r: number }[];
}

const DEG_TO_RAD = Math.PI / 180;

function toUnit(latDeg: number, lonDeg: number) {
  const latRad = latDeg * DEG_TO_RAD;
  const lonRad = lonDeg * DEG_TO_RAD;
  return {
    latRad,
    lonRad,
    ux: Math.cos(latRad) * Math.sin(lonRad),
    uy: -Math.sin(latRad),
    uz: Math.cos(latRad) * Math.cos(lonRad),
  };
}

/** Elevated 3D arc lift above the unit sphere (flights arch gracefully above the globe; ground/sea hug it). */
function routePeakLift(kind: TravelTransportKind, distanceKm: number): number {
  return kind === 'flight' ? Math.min(0.11, 0.02 + distanceKm / 60000) : 0.004;
}

interface ProjectedPt {
  x: number;
  y: number;
  z: number;
}

/** Exact parameter t in [0, 1] where segment a->b crosses the globe's silhouette disc of radius R. */
function discBoundaryT(a: ProjectedPt, b: ProjectedPt, cx: number, cy: number, r: number): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - cx;
  const fy = a.y - cy;
  const qa = dx * dx + dy * dy;
  if (qa > 1e-9) {
    const qb = 2 * (fx * dx + fy * dy);
    const qc = fx * fx + fy * fy - r * r;
    const disc = qb * qb - 4 * qa * qc;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-qb - sqrtD) / (2 * qa);
      const t2 = (-qb + sqrtD) / (2 * qa);
      if (t1 >= 0 && t1 <= 1) return t1;
      if (t2 >= 0 && t2 <= 1) return t2;
    }
  }
  const da = Math.hypot(fx, fy) - r;
  const db = Math.hypot(b.x - cx, b.y - cy) - r;
  const denom = da - db;
  return Math.abs(denom) > 1e-9 ? Math.max(0, Math.min(1, da / denom)) : 0.5;
}

/**
 * Clips a projected 3D polyline against the actual orthographic globe sphere:
 * a point is visible if it's on the front hemisphere (z >= 0) OR if its
 * altitude carries it outside the globe's silhouette disc (dist >= R).
 * Elevated arcs therefore arch over the limb and tuck cleanly behind the
 * Earth's rim instead of stopping disconnected in mid-air.
 */
function clipPolylineToGlobe(
  points: { proj: ProjectedPt | null; snap?: { x: number; y: number } }[],
  view: GlobeView,
): [number, number][][] {
  const isGlobe = view.progress >= 0.5;
  const cx = view.width / 2;
  const cy = view.height / 2;
  const r = view.radius;
  const polys: [number, number][][] = [];
  let current: [number, number][] = [];
  let prev: ProjectedPt | null = null;
  let prevVisible = false;

  const coordOf = (entry: { proj: ProjectedPt; snap?: { x: number; y: number } }): [number, number] =>
    entry.snap ? [entry.snap.x, entry.snap.y] : [entry.proj.x, entry.proj.y];

  for (const entry of points) {
    const { proj } = entry;
    if (!proj) {
      if (current.length >= 2) polys.push(current);
      current = [];
      prev = null;
      prevVisible = false;
      continue;
    }

    const visible = isVisible(proj, view);
    if (visible) {
      if (isGlobe && prev && !prevVisible) {
        const t = discBoundaryT(prev, proj, cx, cy, r);
        current.push([prev.x + (proj.x - prev.x) * t, prev.y + (proj.y - prev.y) * t]);
      }
      const pt = coordOf({ proj, snap: entry.snap });
      current.push(pt);
    } else if (prev && prevVisible) {
      if (isGlobe) {
        const t = discBoundaryT(prev, proj, cx, cy, r);
        current.push([prev.x + (proj.x - prev.x) * t, prev.y + (proj.y - prev.y) * t]);
      }
      if (current.length >= 2) polys.push(current);
      current = [];
    }

    prev = proj;
    prevVisible = visible;
  }

  if (current.length >= 2) polys.push(current);
  return polys;
}

/** Precomputes unit-sphere & antimeridian-split great-circle samples for fast per-frame drawing. */
export function prepareRouteGeometry(routes: MapRouteArc[], stops: MapRouteStop[]): {
  routes: PreparedRoute[];
  stops: PreparedStop[];
} {
  const preparedRoutes: PreparedRoute[] = routes.map(arc => {
    const peak = routePeakLift(arc.kind, arc.distanceKm);
    const chunks = legPath(arc).map(chunk => chunk.map(pt => ({
      ...toUnit(pt.lat, pt.lon), alt: 1 + Math.sin(Math.PI * pt.t) * peak,
    })));
    return { arc, chunks };
  });

  const preparedStops: PreparedStop[] = stops.map(stop => ({
    stop,
    ...toUnit(stop.lat, stop.lon),
    h3ByRes: {
      3: latLngToCell(stop.lat, stop.lon, 3),
      4: latLngToCell(stop.lat, stop.lon, 4),
      5: latLngToCell(stop.lat, stop.lon, 5),
      6: latLngToCell(stop.lat, stop.lon, 6),
      7: latLngToCell(stop.lat, stop.lon, 7),
      8: latLngToCell(stop.lat, stop.lon, 8),
      9: latLngToCell(stop.lat, stop.lon, 9),
      10: latLngToCell(stop.lat, stop.lon, 10),
    },
  }));

  return { routes: preparedRoutes, stops: preparedStops };
}

function projectPoint(
  pt: { latRad: number; lonRad: number; ux: number; uy: number; uz: number; alt?: number },
  view: GlobeView,
  projection: MapProjection,
): { x: number; y: number; z: number } | null {
  const { progress } = view;
  let fx = 0;
  let fy = 0;
  if (progress < 1) {
    const flat = projection.project(pt.lonRad, pt.latRad);
    if (!Number.isFinite(flat.nx) || !Number.isFinite(flat.ny)) return null;
    fx = flat.nx * view.flatW + view.flatX;
    fy = flat.ny * view.flatH + view.flatY;
    if (progress === 0) return { x: fx, y: fy, z: 1 };
  }

  const alt = pt.alt ?? 1;
  const g = projectToGlobe(view, { ux: pt.ux * alt, uy: pt.uy * alt, uz: pt.uz * alt });
  if (progress === 1) return g;
  return {
    x: fx + (g.x - fx) * progress,
    y: fy + (g.y - fy) * progress,
    z: (1 - progress) + g.z * progress,
  };
}

function isVisible(p: ProjectedPt, view: GlobeView) {
  return view.progress < 0.5 || p.z >= 0 ||
    (p.x - view.width / 2) ** 2 + (p.y - view.height / 2) ** 2 >= view.radius ** 2;
}

// Sample the same raised arc as the trail, including the fractional final segment.
export function replayPosition(leg: MapReplayLeg, t: number, view: GlobeView, projection: MapProjection) {
  const peak = routePeakLift(leg.kind, leg.distanceKm);
  const project = (point: GeoPoint, progress: number) => projectPoint({
    ...toUnit(point.lat, point.lon), alt: 1 + Math.sin(Math.PI * progress) * peak,
  }, view, projection);
  const geo = sampleLegPathAt(leg, t);
  const nose = project(geo, t);
  if (!nose || !isVisible(nose, view)) return null;
  // Use a one-sided tangent when the other sample would cross the flat map seam.
  const tangent = (at: number) => {
    const point = sampleLegPathAt(leg, at);
    if (view.progress < 1 && Math.abs(point.lon - geo.lon) > 180) return nose;
    return project(point, at) ?? nose;
  };
  const behind = tangent(Math.max(0, t - 0.018));
  const ahead = tangent(Math.min(1, t + 0.018));
  return { ...nose, angle: Math.atan2(ahead.y - behind.y, ahead.x - behind.x) };
}

interface ModeStyle {
  stroke: string;
  highlight: string;
  casing: string;
  hexFill: string;
  hexFillLarge: string;
  hexHighlight: string;
  hexHighlightLarge: string;
  dash: number[];
}

export const MODE_LEGEND_COLORS: Record<TravelTransportKind, { label: string; light: string; dark: string }> = {
  flight: { label: 'Airports', light: '#e11d48', dark: '#fb7185' },
  ferry: { label: 'Ferries', light: '#0d9488', dark: '#2dd4bf' },
  train: { label: 'Trains', light: '#7c3aed', dark: '#a78bfa' },
  bus: { label: 'Buses', light: '#ea580c', dark: '#fb923c' },
  drive: { label: 'Drives', light: '#ca8a04', dark: '#facc15' },
};

function styleForMode(kind: TravelTransportKind, isDark: boolean): ModeStyle {
  switch (kind) {
    case 'flight':
      return isDark
        ? {
            stroke: '#fb7185',
            highlight: '#ffe4e6',
            casing: 'rgba(15, 23, 42, 0.55)',
            hexFill: 'rgba(251, 113, 133, 0.92)',
            hexFillLarge: 'rgba(251, 113, 133, 0.34)',
            hexHighlight: 'rgba(255, 241, 242, 0.96)',
            hexHighlightLarge: 'rgba(251, 113, 133, 0.48)',
            dash: [],
          }
        : {
            stroke: '#e11d48',
            highlight: '#9f1239',
            casing: 'rgba(255, 255, 255, 0.78)',
            hexFill: 'rgba(225, 29, 72, 0.9)',
            hexFillLarge: 'rgba(225, 29, 72, 0.28)',
            hexHighlight: 'rgba(159, 18, 57, 0.95)',
            hexHighlightLarge: 'rgba(225, 29, 72, 0.42)',
            dash: [],
          };
    case 'ferry':
      return isDark
        ? {
            stroke: '#2dd4bf',
            highlight: '#ccfbf1',
            casing: 'rgba(15, 23, 42, 0.55)',
            hexFill: 'rgba(45, 212, 191, 0.92)',
            hexFillLarge: 'rgba(45, 212, 191, 0.34)',
            hexHighlight: 'rgba(204, 251, 241, 0.96)',
            hexHighlightLarge: 'rgba(45, 212, 191, 0.48)',
            dash: [3, 4],
          }
        : {
            stroke: '#0d9488',
            highlight: '#115e59',
            casing: 'rgba(255, 255, 255, 0.78)',
            hexFill: 'rgba(13, 148, 136, 0.9)',
            hexFillLarge: 'rgba(13, 148, 136, 0.28)',
            hexHighlight: 'rgba(17, 94, 89, 0.95)',
            hexHighlightLarge: 'rgba(13, 148, 136, 0.42)',
            dash: [3, 4],
          };
    case 'train':
      return isDark
        ? {
            stroke: '#a78bfa',
            highlight: '#ede9fe',
            casing: 'rgba(15, 23, 42, 0.55)',
            hexFill: 'rgba(167, 139, 250, 0.92)',
            hexFillLarge: 'rgba(167, 139, 250, 0.34)',
            hexHighlight: 'rgba(237, 233, 254, 0.96)',
            hexHighlightLarge: 'rgba(167, 139, 250, 0.48)',
            dash: [6, 4],
          }
        : {
            stroke: '#7c3aed',
            highlight: '#5b21b6',
            casing: 'rgba(255, 255, 255, 0.78)',
            hexFill: 'rgba(124, 58, 237, 0.9)',
            hexFillLarge: 'rgba(124, 58, 237, 0.28)',
            hexHighlight: 'rgba(91, 33, 182, 0.95)',
            hexHighlightLarge: 'rgba(124, 58, 237, 0.42)',
            dash: [6, 4],
          };
    case 'bus':
    case 'drive':
      return isDark
        ? {
            stroke: '#fb923c',
            highlight: '#ffedd5',
            casing: 'rgba(15, 23, 42, 0.55)',
            hexFill: 'rgba(251, 146, 60, 0.92)',
            hexFillLarge: 'rgba(251, 146, 60, 0.34)',
            hexHighlight: 'rgba(255, 237, 213, 0.96)',
            hexHighlightLarge: 'rgba(251, 146, 60, 0.48)',
            dash: [4, 3],
          }
        : {
            stroke: '#ea580c',
            highlight: '#9a3412',
            casing: 'rgba(255, 255, 255, 0.78)',
            hexFill: 'rgba(234, 88, 12, 0.9)',
            hexFillLarge: 'rgba(234, 88, 12, 0.28)',
            hexHighlight: 'rgba(154, 52, 18, 0.95)',
            hexHighlightLarge: 'rgba(234, 88, 12, 0.42)',
            dash: [4, 3],
          };
  }
}

function completedReplayKeySet(replay: MapReplayState | null | undefined): Set<string> {
  const keys = new Set<string>();
  if (!replay) return keys;
  for (let i = 0; i < replay.legIndex && i < replay.legs.length; i++) {
    const leg = replay.legs[i];
    const [first, second] = leg.a.key <= leg.b.key ? [leg.a.key, leg.b.key] : [leg.b.key, leg.a.key];
    keys.add(`${leg.kind}:${first}--${second}`);
  }
  return keys;
}

/** Draws great-circle route arcs and H3 hex-mapped stops onto the top 2D overlay canvas. */
export function drawRoutesOverlay(
  ctx: CanvasRenderingContext2D,
  view: GlobeView,
  projection: MapProjection,
  prepared: { routes: PreparedRoute[]; stops: PreparedStop[] },
  options: {
    isDark: boolean;
    hovered: RouteHit | null;
    selectedRouteKey?: string | null;
    selectedStopKey?: string | null;
    resolveStopHex?: (stop: PreparedStop) => { h3: string; hex: SelectedHex } | null;
    replay?: MapReplayState | null;
  },
): ProjectedRouteFrame {
  const { isDark, hovered, selectedRouteKey, selectedStopKey, resolveStopHex, replay } = options;
  const hitRoutes: ProjectedRouteFrame['routes'] = [];
  const hitStops: ProjectedRouteFrame['stops'] = [];

  if (!prepared.routes.length && !prepared.stops.length) {
    return { routes: hitRoutes, stops: hitStops };
  }

  // Fade gently mid-morph so arcs don't smear during 3D <-> 2D transitions.
  const morphAlpha = view.progress === 0 || view.progress === 1
    ? 1
    : Math.max(0.2, 1 - Math.sin(Math.PI * view.progress) * 0.7);

  // 1. Resolve airport/stop hexes first so flight arcs snap cleanly to each hex's exact center.
  interface HexGroup {
    h3: string;
    hex: SelectedHex;
    primary: PreparedStop;
    codes: string[];
    keys: Set<string>;
    totalCount: number;
    highlighted: boolean;
  }
  const hexGroups = new Map<string, HexGroup>();
  const stopCenterByKey = new Map<string, { x: number; y: number }>();
  const fallbackStops: PreparedStop[] = [];

  const activeReplayLeg = replay?.legs[replay.legIndex];
  for (const item of prepared.stops) {
    if (activeReplayLeg && item.stop.key !== activeReplayLeg.a.key && item.stop.key !== activeReplayLeg.b.key) continue;
    const isHighlighted =
      (hovered?.type === 'stop' && hovered.key === item.stop.key) ||
      selectedStopKey === item.stop.key;
    const resolved = resolveStopHex?.(item) ?? null;
    if (!resolved) {
      fallbackStops.push(item);
      continue;
    }
    stopCenterByKey.set(item.stop.key, { x: resolved.hex.x, y: resolved.hex.y });
    const existing = hexGroups.get(resolved.h3);
    if (existing) {
      existing.codes.push(item.stop.code);
      existing.keys.add(item.stop.key);
      existing.totalCount += item.stop.count;
      if (isHighlighted) {
        existing.highlighted = true;
        existing.primary = item;
      }
    } else {
      hexGroups.set(resolved.h3, {
        h3: resolved.h3,
        hex: resolved.hex,
        primary: item,
        codes: [item.stop.code],
        keys: new Set([item.stop.key]),
        totalCount: item.stop.count,
        highlighted: isHighlighted,
      });
    }
  }

  const hasFocus = Boolean(hovered || selectedRouteKey || selectedStopKey);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 2. Draw great-circle arcs (or chronological replay trails + animated airplane when replaying).
  const completedReplayKeys = completedReplayKeySet(replay);

  for (const { arc, chunks } of prepared.routes) {
    if (replay && !completedReplayKeys.has(arc.key)) continue;
    const isHighlighted =
      (hovered?.type === 'route' && hovered.key === arc.key) ||
      selectedRouteKey === arc.key ||
      (hovered?.type === 'stop' && (arc.a.key === hovered.key || arc.b.key === hovered.key)) ||
      (selectedStopKey != null && (arc.a.key === selectedStopKey || arc.b.key === selectedStopKey));

    const modeStyle = styleForMode(arc.kind, isDark);
    const baseWidth = Math.min(2.4, 1.0 + Math.log2(arc.count + 1) * 0.45);
    const lineWidth = isHighlighted ? baseWidth + 0.8 : baseWidth;

    const screenSegments: [number, number][][] = [];
    const totalChunks = chunks.length;

    for (let c = 0; c < totalChunks; c++) {
      const chunk = chunks[c];
      const projected = chunk.map((pt, i) => {
        // Snap exact arc start/end to the airport's H3 hex center so lines never poke awkwardly into a hex corner.
        const snap =
          c === 0 && i === 0
            ? stopCenterByKey.get(arc.a.key)
            : c === totalChunks - 1 && i === chunk.length - 1
              ? stopCenterByKey.get(arc.b.key)
              : undefined;
        return { proj: projectPoint(pt, view, projection), snap };
      });
      const polys = clipPolylineToGlobe(projected, view);
      for (const poly of polys) screenSegments.push(poly);
    }

    if (!screenSegments.length) continue;

    const alpha = morphAlpha * (isHighlighted ? 0.96 : hasFocus || replay ? 0.24 : 0.78);
    ctx.setLineDash(modeStyle.dash);

    // Subtle contrast casing so thin arcs stay crisp over both green terrain and dark oceans.
    ctx.strokeStyle = modeStyle.casing;
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = lineWidth + 1.6;
    ctx.beginPath();
    for (const poly of screenSegments) {
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    }
    ctx.stroke();

    // Clean luminous core stroke.
    ctx.strokeStyle = isHighlighted ? modeStyle.highlight : modeStyle.stroke;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  const t = Math.max(0, Math.min(1, replay?.legProgress ?? 0));
  const vehicle = activeReplayLeg && replayPosition(activeReplayLeg, t, view, projection);
  if (activeReplayLeg) {
    const activeStyle = styleForMode(activeReplayLeg.kind, isDark);
    const peak = routePeakLift(activeReplayLeg.kind, activeReplayLeg.distanceKm);
    const travelled = new Path2D();
    const remaining = new Path2D();
    const drawSegment = (path: Path2D, points: { proj: ProjectedPt | null }[]) => {
      for (const poly of clipPolylineToGlobe(points, view)) {
        path.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) path.lineTo(poly[i][0], poly[i][1]);
      }
    };
    // Split at the exact marker position, never across a date-line break.
    for (const chunk of legPath(activeReplayLeg)) {
      const before = [], after = [];
      for (const point of chunk) {
        const alt = 1 + Math.sin(Math.PI * point.t) * peak;
        const projected = { proj: projectPoint({ ...toUnit(point.lat, point.lon), alt }, view, projection) };
        if (point.t <= t) before.push(projected);
        if (point.t >= t) after.push(projected);
      }
      if (before.length && after.length && before.at(-1) !== after[0]) {
        const pos = sampleLegPathAt(activeReplayLeg, t);
        const alt = 1 + Math.sin(Math.PI * t) * peak;
        const split = { proj: projectPoint({ ...toUnit(pos.lat, pos.lon), alt }, view, projection) };
        before.push(split);
        after.unshift(split);
      }
      drawSegment(travelled, before);
      drawSegment(remaining, after);
    }

    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = activeStyle.casing;
    ctx.globalAlpha = morphAlpha * 0.7;
    ctx.lineWidth = 3;
    ctx.stroke(remaining);
    ctx.strokeStyle = activeStyle.stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke(remaining);

    ctx.setLineDash([]);
    ctx.strokeStyle = activeStyle.casing;
    ctx.globalAlpha = morphAlpha * 0.9;
    ctx.lineWidth = 4;
    ctx.stroke(travelled);
    ctx.strokeStyle = activeStyle.stroke;
    ctx.globalAlpha = morphAlpha;
    ctx.lineWidth = 2.4;
    ctx.stroke(travelled);
  }

  ctx.setLineDash([]);

  // 3. Draw mode-coded airport / port H3 hexes cleanly on top of arc endpoints.
  const orderedGroups = [...hexGroups.values()].sort(
    (a, b) => Number(b.highlighted) - Number(a.highlighted) || b.totalCount - a.totalCount,
  );

  for (const group of orderedGroups) {
    const { hex, primary, highlighted } = group;
    const primaryKind: TravelTransportKind = primary.stop.modes?.[0] ?? 'flight';
    const modeStyle = styleForMode(primaryKind, isDark);
    const hitRadius = Math.max(9, hex.radius * 0.95);
    hitStops.push({ key: primary.stop.key, x: hex.x, y: hex.y, r: hitRadius });

    ctx.save();
    ctx.globalAlpha = morphAlpha * hex.opacity * (highlighted ? 1 : hasFocus ? 0.45 : 0.96);
    const largeHex = hex.radius > 22;
    ctx.fillStyle = highlighted
      ? (largeHex ? modeStyle.hexHighlightLarge : modeStyle.hexHighlight)
      : (largeHex ? modeStyle.hexFillLarge : modeStyle.hexFill);
    ctx.strokeStyle = highlighted ? '#ffffff' : 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = highlighted ? 2 : 1.35;
    ctx.lineJoin = 'round';

    const scale = 0.94;
    ctx.beginPath();
    for (let i = 0; i < hex.vertsX.length; i++) {
      const vx = hex.x + (hex.vertsX[i] - hex.x) * scale;
      const vy = hex.y + (hex.vertsY[i] - hex.y) * scale;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 4. Draw prominent, collision-avoided IATA / stop tags (top hubs always visible; zooming in reveals more).
  const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (vehicle) placedBoxes.push({ x1: vehicle.x - 18, y1: vehicle.y - 18, x2: vehicle.x + 18, y2: vehicle.y + 18 });
  const labelPadding = 4;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const group of orderedGroups) {
    const { hex, primary, codes, highlighted } = group;
    // Skip labels very close to the canvas edge so pills never clip awkwardly.
    if (hex.x < 24 || hex.x > view.width - 24 || hex.y < 28 || hex.y > view.height - 24) continue;

    const primaryKind: TravelTransportKind = primary.stop.modes?.[0] ?? 'flight';
    const modeStyle = styleForMode(primaryKind, isDark);
    const label = codes.length <= 2 ? codes.join('·') : `${codes[0]}+${codes.length - 1}`;

    ctx.font = highlighted
      ? '700 11px ui-monospace, SFMono-Regular, Menlo, monospace'
      : '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const tw = ctx.measureText(label).width;
    const padX = highlighted ? 6 : 5;
    const boxW = tw + padX * 2;
    const boxH = highlighted ? 20 : 17;
    const bx = hex.x - boxW / 2;
    const by = hex.y - Math.max(7, hex.radius) - boxH - 4;

    const box = {
      x1: bx - labelPadding,
      y1: by - labelPadding,
      x2: bx + boxW + labelPadding,
      y2: by + boxH + labelPadding,
    };

    if (!highlighted && placedBoxes.some(b => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2))) {
      continue;
    }
    placedBoxes.push(box);

    ctx.globalAlpha = morphAlpha * hex.opacity * (highlighted ? 1 : hasFocus ? 0.4 : 0.94);
    ctx.fillStyle = highlighted
      ? (isDark ? '#0f172a' : '#0f172a')
      : (isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.94)');
    ctx.strokeStyle = highlighted ? modeStyle.stroke : modeStyle.stroke;
    ctx.lineWidth = highlighted ? 1.6 : 1.1;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highlighted ? '#ffffff' : (isDark ? '#f8fafc' : '#0f172a');
    ctx.fillText(label, hex.x, by + boxH / 2 + 0.5);
  }
  ctx.restore();

  // Fallback dot only if a stop could not resolve onto the hex grid.
  for (const { stop, latRad, lonRad, ux, uy, uz } of fallbackStops) {
    const proj = projectPoint({ latRad, lonRad, ux, uy, uz, alt: 1.003 }, view, projection);
    if (!proj || (view.progress >= 0.5 && proj.z < 0.02)) continue;
    const isHighlighted =
      (hovered?.type === 'stop' && hovered.key === stop.key) ||
      selectedStopKey === stop.key;
    const r = Math.min(5, 2.2 + Math.log2(stop.count + 1) * 0.7) + (isHighlighted ? 1.2 : 0);
    hitStops.push({ key: stop.key, x: proj.x, y: proj.y, r });
    ctx.globalAlpha = morphAlpha * (isHighlighted ? 1 : 0.9);
    ctx.fillStyle = isDark ? '#7dd3fc' : '#0284c7';
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Keep the marker above stop hexes even on short crossings and at touchdown.
  if (activeReplayLeg && vehicle) {
    ctx.globalAlpha = morphAlpha;
    drawVehicleGlyph(ctx, activeReplayLeg, vehicle, styleForMode(activeReplayLeg.kind, isDark).stroke);
  }
  ctx.restore();
  return { routes: hitRoutes, stops: hitStops };
}

/**
 * Hit-tests airport/stop hexes only — never flight lines — so hovering over
 * countries and cities underneath flight paths stays completely unobstructed.
 */
export function hitTestRoutes(frame: ProjectedRouteFrame | null, cssX: number, cssY: number): RouteHit | null {
  if (!frame) return null;

  let bestStop: { key: string; distSq: number } | null = null;
  for (const stop of frame.stops) {
    const dx = cssX - stop.x;
    const dy = cssY - stop.y;
    const d2 = dx * dx + dy * dy;
    const hitR = stop.r;
    if (d2 <= hitR * hitR && (!bestStop || d2 < bestStop.distSq)) {
      bestStop = { key: stop.key, distSq: d2 };
    }
  }
  return bestStop ? { type: 'stop', key: bestStop.key } : null;
}

export interface MapWorldHub {
  id: string;
  kind: 'airport' | 'port' | 'capital';
  name: string;
  code?: string;
  lat: number;
  lon: number;
}

export interface PreparedWorldHub {
  hub: MapWorldHub;
  latRad: number;
  lonRad: number;
  ux: number;
  uy: number;
  uz: number;
  /** Lazily populated H3 cell per zoom resolution so off-screen hubs pay zero cost. */
  h3ByRes: Partial<Record<ShownRes, string>>;
}

export function prepareWorldHubs(hubs: MapWorldHub[]): PreparedWorldHub[] {
  return hubs.map(hub => {
    const unit = toUnit(hub.lat, hub.lon);
    return { hub, ...unit, h3ByRes: {} };
  });
}

/**
 * Draws the optional lazy-loaded global transport hubs backdrop (airports & sea/ferry ports)
 * snapped directly onto the active H3 hex grid in batched canvas passes.
 */
export function drawWorldHubsOverlay(
  ctx: CanvasRenderingContext2D,
  view: GlobeView,
  projection: MapProjection,
  hubs: PreparedWorldHub[],
  options: {
    isDark: boolean;
    zoom: number;
    resolveHubHex: (item: PreparedWorldHub) => { h3: string; hex: SelectedHex } | null;
  },
): void {
  if (!hubs.length) return;
  const { isDark, zoom, resolveHubHex } = options;
  const morphAlpha = view.progress <= 0.01 || view.progress >= 0.99 ? 1 : 0.45;
  const zoomedIn = zoom >= 8;
  const margin = 48;
  const maxX = view.width + margin;
  const maxY = view.height + margin;

  const airportHexes = new Map<string, { hex: SelectedHex; label: string }>();
  const portHexes = new Map<string, { hex: SelectedHex; label: string }>();
  const capitalHexes = new Map<string, { hex: SelectedHex; label: string }>();

  for (let i = 0; i < hubs.length; i++) {
    const item = hubs[i];
    const proj = projectPoint(
      { latRad: item.latRad, lonRad: item.lonRad, ux: item.ux, uy: item.uy, uz: item.uz, alt: 1.002 },
      view,
      projection,
    );
    if (!proj || (view.progress >= 0.5 && proj.z < 0.04)) continue;
    if (proj.x < -margin || proj.x > maxX || proj.y < -margin || proj.y > maxY) continue;

    const resolved = resolveHubHex(item);
    if (!resolved) continue;
    const target =
      item.hub.kind === 'airport'
        ? airportHexes
        : item.hub.kind === 'port'
          ? portHexes
          : capitalHexes;
    if (!target.has(resolved.h3)) {
      target.set(resolved.h3, { hex: resolved.hex, label: item.hub.code || item.hub.name });
    }
  }

  ctx.save();
  ctx.lineJoin = 'round';
  const hexScale = 0.92;

  const drawHexBatch = (
    entries: Map<string, { hex: SelectedHex; label: string }>,
    fillCompact: string,
    fillLarge: string,
    stroke: string,
    alpha: number,
  ) => {
    if (!entries.size) return;
    let hasCompact = false;
    let hasLarge = false;
    for (const { hex } of entries.values()) {
      if (hex.radius > 22) hasLarge = true;
      else hasCompact = true;
    }

    const traceBatch = (wantLarge: boolean) => {
      ctx.beginPath();
      for (const { hex } of entries.values()) {
        const isLarge = hex.radius > 22;
        if (isLarge !== wantLarge) continue;
        for (let i = 0; i < hex.vertsX.length; i++) {
          const vx = hex.x + (hex.vertsX[i] - hex.x) * hexScale;
          const vy = hex.y + (hex.vertsY[i] - hex.y) * hexScale;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
      }
      ctx.fillStyle = wantLarge ? fillLarge : fillCompact;
      ctx.fill();
      if (wantLarge || zoomedIn) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = wantLarge ? 1.4 : 0.9;
        ctx.stroke();
      }
    };

    ctx.globalAlpha = morphAlpha * alpha;
    if (hasCompact) traceBatch(false);
    if (hasLarge) traceBatch(true);
  };

  drawHexBatch(
    airportHexes,
    isDark ? 'rgba(251, 113, 133, 0.52)' : 'rgba(225, 29, 72, 0.45)',
    isDark ? 'rgba(251, 113, 133, 0.24)' : 'rgba(225, 29, 72, 0.22)',
    isDark ? 'rgba(253, 164, 175, 0.85)' : 'rgba(225, 29, 72, 0.78)',
    1,
  );
  drawHexBatch(
    portHexes,
    isDark ? 'rgba(45, 212, 191, 0.62)' : 'rgba(13, 148, 136, 0.55)',
    isDark ? 'rgba(45, 212, 191, 0.26)' : 'rgba(13, 148, 136, 0.24)',
    isDark ? 'rgba(94, 234, 212, 0.9)' : 'rgba(13, 148, 136, 0.85)',
    1,
  );
  drawHexBatch(
    capitalHexes,
    isDark ? 'rgba(167, 139, 250, 0.72)' : 'rgba(124, 58, 237, 0.65)',
    isDark ? 'rgba(167, 139, 250, 0.30)' : 'rgba(124, 58, 237, 0.26)',
    isDark ? 'rgba(196, 181, 253, 0.95)' : 'rgba(109, 40, 217, 0.9)',
    1,
  );

  // When zoomed in closely, show crisp collision-avoided hub labels anchored above each hex.
  if (zoomedIn) {
    const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelCandidates = [
      ...[...capitalHexes.values()].map(c => ({ ...c, color: isDark ? '#c4b5fd' : '#6d28d9' })),
      ...[...portHexes.values()].map(p => ({ ...p, color: isDark ? '#5eead4' : '#0f766e' })),
      ...[...airportHexes.values()].map(p => ({ ...p, color: isDark ? '#fda4af' : '#be123c' })),
    ];

    let drawn = 0;
    for (const { hex, label, color } of labelCandidates) {
      if (drawn >= 45) break;
      if (hex.x < 30 || hex.x > view.width - 30 || hex.y < 28 || hex.y > view.height - 24) continue;
      const text = label.length > 18 ? `${label.slice(0, 17)}…` : label;
      const tw = ctx.measureText(text).width;
      const boxW = tw + 8;
      const boxH = 15;
      const bx = hex.x - boxW / 2;
      const by = hex.y - Math.max(6, hex.radius) - boxH - 3;
      const box = { x1: bx - 3, y1: by - 3, x2: bx + boxW + 3, y2: by + boxH + 3 };
      if (placed.some(b => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2))) continue;
      placed.push(box);
      drawn++;

      ctx.globalAlpha = morphAlpha * hex.opacity * 0.88;
      ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.84)' : 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 4);
      ctx.fill();

      ctx.fillStyle = color;
      ctx.fillText(text, hex.x, by + boxH / 2 + 0.5);
    }
  }

  ctx.restore();
}
