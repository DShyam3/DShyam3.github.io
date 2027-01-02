import { useEffect, useRef, useState } from 'react';
import { Plane, RotateCw } from '@/components/ui/icons';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { loadHexTier, type HexTierData } from '@/features/travel/globe/hexMapData';
import type { GeoPoint } from './travel-routes';
import {
  clamp,
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  SPRINGS,
  stepSpring,
} from '@/lib/motion/springs';
import { cn } from '@/lib/utils';
import { OpenName } from './OpenName';
import {
  buildRouteMapFrame,
  graticuleStepDeg,
  RAD_TO_DEG,
  unitToLatLonDeg,
  wrapDeltaLon,
} from './flight-route-projection';

const TICKET_TILT_DEG = 6;
const TICKET_FLIP_SPRING = [170, 15] as const;

export interface BoardingPassProps {
  /** Flight title / airline + flight number (e.g. "BA 7 · London to Tokyo"). */
  title: string;
  /** Optional short flight code for the pass header (e.g. "BAW 2166"). */
  flightCode?: string;
  /** Origin airport code or city (e.g. "LHR"). */
  origin: string;
  /** Destination airport code or city (e.g. "HND"). */
  destination: string;
  /** Optional origin city/country subtitle. */
  originSub?: string;
  /** Optional destination city/country subtitle. */
  destinationSub?: string;
  /** Optional origin coordinates for the embedded route map. */
  originCoord?: GeoPoint | null;
  /** Optional destination coordinates for the embedded route map. */
  destCoord?: GeoPoint | null;
  /** Optional ISO-2 country codes to softly highlight departure/arrival landmasses. */
  originCountryCode?: string | null;
  destCountryCode?: string | null;
  /** Optional recorded [lat, lon] waypoints (KML/GPX/FR24) instead of great-circle arc. */
  trackPoints?: readonly [number, number][] | null;
  /** Optional flight distance in kilometres. */
  distanceKm?: number | null;
  /** Optional flight duration in minutes. */
  durationMinutes?: number | null;
  /** Whether duration is estimated from distance. */
  durationEstimated?: boolean;
  /** Departure date/time summary. */
  departs: string;
  /** Optional arrival date/time summary. */
  arrives?: string;
  /** Status label (e.g. "Completed", "Planned"). */
  status: string;
  /** Optional aircraft type (e.g. "Boeing 777-200"). */
  aircraft?: string;
  /** Optional cabin class (e.g. "Economy"). */
  cabin?: string;
  /** Optional seat assignment (e.g. "14A"). */
  seat?: string;
  /** Optional trip name shown on the back face. */
  tripName?: string;
  /** Opens that trip. */
  onOpenTrip?: () => void;
  /** Optional notes shown on the back face. */
  notes?: string;
  /** Optional source label shown on the back face. */
  source?: string;
  className?: string;
}

function formatDuration(minutes: number, estimated?: boolean): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const base = h > 0 ? `${h}h ${m}m` : `${m}m`;
  return estimated ? `~${base}` : base;
}

function readCssHsl(style: CSSStyleDeclaration, token: string, fallback: string): string {
  const raw = style.getPropertyValue(token).trim();
  return raw || fallback;
}

interface FlightRouteMapProps {
  origin: GeoPoint;
  destination: GeoPoint;
  originCode: string;
  destCode: string;
  originCountryCode?: string | null;
  destCountryCode?: string | null;
  trackPoints?: readonly [number, number][] | null;
}

/**
 * Compact dot-matrix cartographic strip showing the flight's great-circle path
 * (or recorded GPS track) between departure and arrival airports. Reuses the
 * cached H3 res-3 land tier already loaded by Travel's globe.
 */
function FlightRouteMap({
  origin,
  destination,
  originCode,
  destCode,
  originCountryCode,
  destCountryCode,
  trackPoints,
}: FlightRouteMapProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tier, setTier] = useState<HexTierData | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [themeTick, setThemeTick] = useState(0);

  useEffect(() => {
    let live = true;
    loadHexTier(3)
      .then(data => { if (live) setTier(data); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      setSize(prev => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const observer = new MutationObserver(() => setThemeTick(t => t + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    const style = getComputedStyle(document.documentElement);
    const isDark = document.documentElement.classList.contains('dark');
    const fg = readCssHsl(style, '--foreground', isDark ? '40 44% 87%' : '273 18% 12%');
    const primary = readCssHsl(style, '--primary', isDark ? '39 50% 54%' : '349 57% 27%');
    const card = readCssHsl(style, '--card', isDark ? '270 15% 12%' : '42 36% 97%');
    const border = readCssHsl(style, '--border', isDark ? '270 12% 24%' : '38 22% 80%');

    // Classic atlas palette harmonised with Voyager's Chart parchment & obsidian-plum.
    const seaFill = isDark ? '#16302f' : '#c9d2bf';
    const landFill = isDark ? '#33261a' : '#f4e8cb';
    const accentLandFill = isDark ? '#5a4527' : '#d9bd80';
    const coastStroke = isDark ? 'rgba(237, 227, 207, 0.34)' : 'rgba(72, 58, 44, 0.44)';
    const borderStroke = isDark ? 'rgba(237, 227, 207, 0.14)' : 'rgba(72, 58, 44, 0.18)';
    const gridStroke = isDark ? 'rgba(237, 227, 207, 0.08)' : 'rgba(42, 72, 76, 0.11)';

    ctx.fillStyle = seaFill;
    ctx.fillRect(0, 0, size.width, size.height);

    const frame = buildRouteMapFrame(origin, destination, size.width, size.height, {
      trackPoints,
    });

    // 1. Subtle lat/lon graticule on the ocean
    const step = graticuleStepDeg(frame.maxLat - frame.minLat);
    ctx.save();
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 0.75;
    const latStart = Math.ceil(frame.minLat / step) * step;
    for (let lat = latStart; lat <= frame.maxLat; lat += step) {
      const y = frame.project(lat, frame.centerLon).y;
      if (y < 0 || y > size.height) continue;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size.width, y);
      ctx.stroke();
    }
    const lonStart = Math.floor((frame.centerLon - frame.maxAbsDlon) / step) * step;
    const lonEnd = frame.centerLon + frame.maxAbsDlon;
    for (let lon = lonStart; lon <= lonEnd; lon += step) {
      const x = frame.project(frame.centerLat, lon).x;
      if (x < 0 || x > size.width) continue;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size.height);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Solid landmasses & coastlines from cached H3 res-3 tier (cell.lat/lon are in radians!)
    if (tier) {
      const origIso = originCountryCode?.toUpperCase() ?? null;
      const destIso = destCountryCode?.toUpperCase() ?? null;
      const traceHexCell = (verts: readonly { ux: number; uy: number; uz: number }[]) => {
        if (verts.length < 3) return;
        const pts = verts.map(v => {
          const ll = unitToLatLonDeg(v);
          return frame.project(ll.lat, ll.lon);
        });
        // Skip hexes that wrap across the viewport cut edge
        for (let k = 1; k < pts.length; k++) {
          if (Math.abs(pts[k].x - pts[k - 1].x) > size.width * 0.5) return;
        }
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) {
          ctx.lineTo(pts[k].x, pts[k].y);
        }
        ctx.closePath();
      };

      const accentCells: typeof tier.cells = [];
      ctx.save();
      ctx.fillStyle = landFill;
      ctx.strokeStyle = landFill;
      ctx.lineWidth = 0.7;
      ctx.lineJoin = 'round';
      ctx.beginPath();

      for (let i = 0; i < tier.cells.length; i++) {
        const cell = tier.cells[i];
        const latDeg = cell.lat * RAD_TO_DEG;
        if (latDeg < frame.minLat - 3 || latDeg > frame.maxLat + 3) continue;
        const lonDeg = cell.lon * RAD_TO_DEG;
        if (Math.abs(wrapDeltaLon(lonDeg - frame.centerLon)) > frame.maxAbsDlon + 5) continue;

        if ((origIso && cell.code === origIso) || (destIso && cell.code === destIso)) {
          accentCells.push(cell);
        } else {
          traceHexCell(cell.verts3d);
        }
      }
      ctx.fill();
      ctx.stroke();

      if (accentCells.length > 0) {
        ctx.fillStyle = accentLandFill;
        ctx.strokeStyle = accentLandFill;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (let i = 0; i < accentCells.length; i++) {
          traceHexCell(accentCells[i].verts3d);
        }
        ctx.fill();
        ctx.stroke();
      }

      // Country borders (subtle) and coastlines (crisp)
      const drawSegments = (coastOnly: boolean, stroke: string, widthPx: number) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = widthPx;
        ctx.beginPath();
        for (let i = 0; i < tier.borderSegments.length; i++) {
          const seg = tier.borderSegments[i];
          const isCoast = !seg.neighborCode;
          if (isCoast !== coastOnly) continue;
          const ll1 = unitToLatLonDeg(seg.p1);
          if (ll1.lat < frame.minLat - 3 || ll1.lat > frame.maxLat + 3) continue;
          if (Math.abs(wrapDeltaLon(ll1.lon - frame.centerLon)) > frame.maxAbsDlon + 5) continue;
          const ll2 = unitToLatLonDeg(seg.p2);
          const a = frame.project(ll1.lat, ll1.lon);
          const b = frame.project(ll2.lat, ll2.lon);
          if (Math.abs(b.x - a.x) > size.width * 0.5) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      };

      drawSegments(false, borderStroke, 0.75);
      drawSegments(true, coastStroke, 1);
      ctx.restore();
    }

    // 3. Flight path arc (soft glow + crisp dashed or solid stroke)
    if (frame.path.length >= 2) {
      const tracePath = () => {
        ctx.beginPath();
        ctx.moveTo(frame.path[0].x, frame.path[0].y);
        for (let i = 1; i < frame.path.length; i++) {
          ctx.lineTo(frame.path[i].x, frame.path[i].y);
        }
      };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `hsl(${card} / 0.75)`;
      ctx.lineWidth = 4.5;
      tracePath();
      ctx.stroke();

      ctx.strokeStyle = `hsl(${primary} / 0.95)`;
      ctx.lineWidth = 2;
      if (!trackPoints || trackPoints.length < 2) {
        ctx.setLineDash([5, 4]);
      }
      tracePath();
      ctx.stroke();
      ctx.restore();
    }

    // 4. Origin & destination airport markers
    const drawPin = (pt: { x: number; y: number }, kind: 'origin' | 'dest') => {
      ctx.save();
      if (kind === 'dest') {
        ctx.fillStyle = `hsl(${primary} / 0.22)`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `hsl(${primary})`;
        ctx.strokeStyle = `hsl(${card})`;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = `hsl(${card})`;
        ctx.strokeStyle = `hsl(${primary})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    drawPin(frame.origin, 'origin');
    drawPin(frame.destination, 'dest');

    // 5. Airport code callout pills placed away from the flight path
    const routeDx = frame.destination.x - frame.origin.x;
    const routeDy = frame.destination.y - frame.origin.y;
    const isMostlyVertical = Math.abs(routeDy) > Math.abs(routeDx) * 0.75;

    const drawTag = (
      pt: { x: number; y: number },
      other: { x: number; y: number },
      text: string,
      sideHint: 'left' | 'right',
    ) => {
      const label = text.slice(0, 4).toUpperCase();
      ctx.save();
      ctx.font = '700 10px "Space Mono", ui-monospace, monospace';
      const tw = ctx.measureText(label).width;
      const boxW = tw + 10;
      const boxH = 16;

      let bx: number;
      let by: number;
      if (isMostlyVertical) {
        // Place tags to the left/right of the pins so they never cover the vertical flight line
        bx = sideHint === 'left' ? pt.x - boxW - 9 : pt.x + 9;
        by = pt.y - boxH / 2;
      } else {
        // Place tag on the vertical side opposite the route direction
        const placeAbove = pt.y < other.y ? true : pt.y > size.height - 28;
        bx = pt.x - boxW / 2;
        by = placeAbove ? pt.y - boxH - 8 : pt.y + 8;
      }

      bx = clamp(bx, 6, size.width - boxW - 6);
      by = clamp(by, 6, size.height - boxH - 6);

      ctx.fillStyle = `hsl(${card} / 0.94)`;
      ctx.strokeStyle = `hsl(${border} / 0.9)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = `hsl(${fg})`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 0.5);
      ctx.restore();
    };

    drawTag(frame.origin, frame.destination, originCode, 'left');
    drawTag(frame.destination, frame.origin, destCode, 'right');

    // 6. Directional plane silhouette at route midpoint
    ctx.save();
    ctx.translate(frame.plane.x, frame.plane.y);
    ctx.rotate(frame.plane.angle);
    // Crisp card halo under the plane so it pops cleanly over dots
    ctx.fillStyle = `hsl(${card} / 0.92)`;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();

    // Minimal geometric aircraft pointing +X
    ctx.fillStyle = `hsl(${primary})`;
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(1.5, -1.3);
    ctx.lineTo(-1.5, -6);
    ctx.lineTo(-3, -6);
    ctx.lineTo(-1.2, -1.2);
    ctx.lineTo(-4.8, -1);
    ctx.lineTo(-6, -3);
    ctx.lineTo(-7, -3);
    ctx.lineTo(-5.8, 0);
    ctx.lineTo(-7, 3);
    ctx.lineTo(-6, 3);
    ctx.lineTo(-4.8, 1);
    ctx.lineTo(-1.2, 1.2);
    ctx.lineTo(-3, 6);
    ctx.lineTo(-1.5, 6);
    ctx.lineTo(1.5, 1.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [origin, destination, originCode, destCode, originCountryCode, destCountryCode, trackPoints, tier, size, themeTick]);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="relative h-40 w-full overflow-hidden rounded-xl border border-border/70 bg-secondary/40"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      {trackPoints && trackPoints.length >= 2 && (
        <span className="pointer-events-none absolute right-2 top-2 rounded-full border border-border/70 bg-card px-2 font-mono text-xs leading-4 text-foreground">
          GPS track
        </span>
      )}
    </div>
  );
}

/**
 * Tactile 3D Boarding Pass with an embedded dot-matrix flight route map,
 * perforated stub notches, cursor glare, and spring 170/15 flip to reveal
 * flight details and notes. Respects prefers-reduced-motion.
 */
export function BoardingPass({
  title,
  flightCode,
  origin,
  destination,
  originSub,
  destinationSub,
  originCoord,
  destCoord,
  originCountryCode,
  destCountryCode,
  trackPoints,
  distanceKm,
  durationMinutes,
  durationEstimated,
  departs,
  arrives,
  status,
  aircraft,
  cabin,
  seat,
  tripName,
  onOpenTrip,
  notes,
  source,
  className,
}: BoardingPassProps) {
  const [flipped, setFlipped] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLSpanElement>(null);

  const springsRef = useRef<{
    rx: ReturnType<typeof createSpring>;
    ry: ReturnType<typeof createSpring>;
    flip: ReturnType<typeof createSpring>;
    gx: ReturnType<typeof createSpring>;
    gy: ReturnType<typeof createSpring>;
    ga: ReturnType<typeof createSpring>;
    rafId: number | null;
    lastTs: number;
    reduced: boolean;
  } | null>(null);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const st = {
      rx: createSpring(0, SPRINGS.settle, reduced),
      ry: createSpring(0, SPRINGS.settle, reduced),
      flip: createSpring(0, TICKET_FLIP_SPRING, reduced),
      gx: createSpring(50, SPRINGS.follow, reduced),
      gy: createSpring(50, SPRINGS.follow, reduced),
      ga: createSpring(0, SPRINGS.fade, reduced),
      rafId: null as number | null,
      lastTs: 0,
      reduced,
    };
    springsRef.current = st;

    const render = () => {
      const card = cardRef.current;
      const glare = glareRef.current;
      if (card) {
        card.style.transform = `perspective(960px) rotateX(${st.rx.x.toFixed(2)}deg) rotateY(${(st.ry.x + st.flip.x).toFixed(2)}deg)`;
      }
      if (glare && !st.reduced) {
        glare.style.opacity = clamp(st.ga.x, 0, 1).toFixed(3);
        glare.style.background = `radial-gradient(circle at ${st.gx.x.toFixed(1)}% ${st.gy.x.toFixed(1)}%, hsl(var(--brass) / 0.2), transparent 60%)`;
      }
    };

    const tick = (now: number) => {
      const dt = st.lastTs ? Math.min((now - st.lastTs) / 1000, 1 / 30) : 1 / 60;
      st.lastTs = now;
      stepSpring(st.rx, dt);
      stepSpring(st.ry, dt);
      stepSpring(st.flip, dt);
      stepSpring(st.gx, dt);
      stepSpring(st.gy, dt);
      stepSpring(st.ga, dt);
      render();

      const settled =
        isSpringSettled(st.rx, 0.05, 0.2) &&
        isSpringSettled(st.ry, 0.05, 0.2) &&
        isSpringSettled(st.flip, 0.05, 0.2) &&
        isSpringSettled(st.ga, 0.005, 0.02);

      if (settled) {
        st.rafId = null;
        st.lastTs = 0;
      } else {
        st.rafId = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (st.rafId === null) {
        st.lastTs = performance.now();
        st.rafId = requestAnimationFrame(tick);
      }
    };

    const stage = stageRef.current;
    if (!stage) return;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || st.reduced) return;
      const r = stage.getBoundingClientRect();
      const nx = clamp((e.clientX - r.left) / r.width, 0, 1);
      const ny = clamp((e.clientY - r.top) / r.height, 0, 1);
      st.ry.t = (nx - 0.5) * 2 * TICKET_TILT_DEG;
      st.rx.t = (0.5 - ny) * 2 * TICKET_TILT_DEG;
      st.gx.t = nx * 100;
      st.gy.t = ny * 100;
      st.ga.t = 1;
      wake();
    };

    const onLeave = () => {
      st.rx.t = 0;
      st.ry.t = 0;
      st.ga.t = 0;
      wake();
    };

    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
    render();

    return () => {
      if (st.rafId !== null) cancelAnimationFrame(st.rafId);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  // Animate flip spring whenever `flipped` toggles
  useEffect(() => {
    const st = springsRef.current;
    if (!st) return;
    const target = flipped ? 180 : 0;
    st.flip.t = target;
    if (st.reduced) {
      snapSpring(st.flip, target);
      if (cardRef.current) {
        cardRef.current.style.transform = `perspective(960px) rotateY(${target}deg)`;
      }
      return;
    }
    if (st.rafId === null) {
      st.lastTs = performance.now();
      const stepLoop = (now: number) => {
        const dt = st.lastTs ? Math.min((now - st.lastTs) / 1000, 1 / 30) : 1 / 60;
        st.lastTs = now;
        stepSpring(st.flip, dt);
        stepSpring(st.rx, dt);
        stepSpring(st.ry, dt);
        if (cardRef.current) {
          cardRef.current.style.transform = `perspective(960px) rotateX(${st.rx.x.toFixed(2)}deg) rotateY(${(st.ry.x + st.flip.x).toFixed(2)}deg)`;
        }
        if (isSpringSettled(st.flip, 0.05, 0.2) && isSpringSettled(st.rx, 0.05, 0.2) && isSpringSettled(st.ry, 0.05, 0.2)) {
          st.rafId = null;
          st.lastTs = 0;
        } else {
          st.rafId = requestAnimationFrame(stepLoop);
        }
      };
      st.rafId = requestAnimationFrame(stepLoop);
    }
  }, [flipped]);

  const hasMap = Boolean(originCoord && destCoord);
  const distanceLabel = distanceKm && distanceKm > 0 ? `${Math.round(distanceKm).toLocaleString('en-GB')} km` : null;
  const durationLabel = durationMinutes && durationMinutes > 0 ? formatDuration(durationMinutes, durationEstimated) : null;
  const statusTone = status.toLowerCase().includes('cancel')
    ? 'bg-destructive/10 text-destructive'
    : 'bg-secondary text-foreground';

  return (
    // Pressing anywhere turns it over. The Flip button is the same for a keyboard, as the trip on the back is a button too.
    <div ref={stageRef} onClick={() => setFlipped(v => !v)} className={cn('group relative w-full cursor-pointer rounded-2xl', className)}>
      <div
        ref={cardRef}
        className="relative w-full [transform-style:preserve-3d]"
      >
        {/* Front face: Route, embedded dot-matrix map & stub. Whichever face is turned away is inert, or it takes the other's presses. */}
        <div ref={node => { node?.toggleAttribute('inert', flipped); }} className="relative overflow-hidden rounded-2xl bg-card p-4 shadow-card [backface-visibility:hidden] gradient-metric-tile">
          <span
            ref={glareRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 opacity-0"
          />

          <div className="relative z-20 space-y-4">
            {/* Pass header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="readout-label text-primary">
                  {flightCode || 'Boarding pass'}
                </span>
              </div>
              <span className={cn('inline-flex min-h-5 shrink-0 items-center rounded-full px-2 font-mono text-xs leading-5', statusTone)}>
                {status}
              </span>
            </div>

            {/* Airport codes + flight stats */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <DotMatrixText text={origin.toUpperCase()} size="md" className="text-foreground" />
                {originSub && (
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{originSub}</p>
                )}
              </div>

              <div className="flex shrink-0 flex-col items-center gap-1 px-2 text-center font-mono text-xs tabular-nums text-muted-foreground">
                {distanceLabel ? (
                  <>
                    <span className="font-medium text-foreground">{distanceLabel}</span>
                    {durationLabel && <span>{durationLabel}</span>}
                  </>
                ) : (
                  <Plane className="h-4 w-4 text-primary" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 text-right">
                <DotMatrixText text={destination.toUpperCase()} size="md" className="justify-end text-foreground" />
                {destinationSub && (
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{destinationSub}</p>
                )}
              </div>
            </div>

            {/* Embedded flight path map (or graceful dashed fallback) */}
            {hasMap && originCoord && destCoord ? (
              <FlightRouteMap
                origin={originCoord}
                destination={destCoord}
                originCode={origin}
                destCode={destination}
                originCountryCode={originCountryCode}
                destCountryCode={destCountryCode}
                trackPoints={trackPoints}
              />
            ) : (
              <div className="flex items-center gap-2 py-2 text-muted-foreground" aria-hidden="true">
                <span className="h-px flex-1 border-t border-dashed border-border" />
                <Plane className="h-4 w-4 shrink-0 text-primary" />
                <span className="h-px flex-1 border-t border-dashed border-border" />
              </div>
            )}

            {/* Stub metadata footer */}
            <div className="flex items-end justify-between gap-3 border-t border-dashed border-border/80 pt-4 font-mono text-xs">
              <div className="min-w-0">
                <p className="text-muted-foreground">Departs</p>
                <p className="truncate font-medium tabular-nums text-foreground">{departs}</p>
              </div>
              {seat && (
                <div className="shrink-0 text-right">
                  <p className="text-muted-foreground">Seat</p>
                  <p className="font-medium tabular-nums text-foreground">{seat}</p>
                </div>
              )}
              <span className="w-16 shrink-0" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* Back face: Arrival, aircraft, trip & notes */}
        <div ref={node => { node?.toggleAttribute('inert', !flipped); }} className="absolute inset-0 flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-primary/35 bg-popover p-4 font-mono text-xs shadow-md [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <div className="space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <span className="readout-label text-primary">Flight details</span>
              <span className="tabular-nums text-muted-foreground">{origin.toUpperCase()} → {destination.toUpperCase()}</span>
            </div>
            <p className="font-semibold text-foreground">{title}</p>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 tabular-nums">
              {arrives && (
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Arrives</dt>
                  <dd className="font-medium text-foreground">{arrives}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">Trip</dt>
                <dd className="font-medium text-foreground">{tripName && onOpenTrip
                  ? <span onClick={event => event.stopPropagation()}><OpenName className="underline-offset-2" onOpen={onOpenTrip}>{tripName}</OpenName></span>
                  : tripName ?? 'Not assigned'}</dd>
              </div>
              {(distanceLabel || durationLabel) && (
                <div>
                  <dt className="text-muted-foreground">Route</dt>
                  <dd className="truncate font-medium text-foreground">
                    {[distanceLabel, durationLabel].filter(Boolean).join(' · ')}
                  </dd>
                </div>
              )}
              {aircraft && (
                <div>
                  <dt className="text-muted-foreground">Aircraft</dt>
                  <dd className="truncate font-medium text-foreground">{aircraft}</dd>
                </div>
              )}
              {(cabin || seat) && (
                <div>
                  <dt className="text-muted-foreground">Cabin / Seat</dt>
                  <dd className="truncate font-medium text-foreground">
                    {[cabin, seat].filter(Boolean).join(' · ')}
                  </dd>
                </div>
              )}
            </dl>
            {notes && (
              <p className="line-clamp-3 text-muted-foreground">{notes}</p>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-border/50 pt-2 text-muted-foreground">
            <span className="truncate pr-16">{source ?? 'Travel journal'}</span>
          </div>
        </div>
      </div>
      {/* Over both faces, so it stays under the finger, and keeps the focus, as the pass turns. */}
      <button
        type="button"
        onClick={event => { event.stopPropagation(); setFlipped(v => !v); }}
        aria-label={`${flipped ? 'Front' : 'Flip'}: ${title} boarding pass`}
        className="absolute bottom-1 right-1 z-30 inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-mono text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <RotateCw className="h-3 w-3" aria-hidden="true" />
        {flipped ? 'Front' : 'Flip'}
      </button>
    </div>
  );
}
