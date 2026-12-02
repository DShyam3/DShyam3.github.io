import { useEffect, useRef, useState } from 'react';
import { Plane, RotateCw } from 'lucide-react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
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

const TICKET_TILT_DEG = 14;
const TICKET_DEPTH_PX = 12;
const TICKET_FLIP_SPRING = [170, 15] as const;

export interface BoardingPassProps {
  /** Flight title / airline + flight number (e.g. "BA 7 · London to Tokyo"). */
  title: string;
  /** Origin airport code or city (e.g. "LHR"). */
  origin: string;
  /** Destination airport code or city (e.g. "HND"). */
  destination: string;
  /** Optional origin country label. */
  originSub?: string;
  /** Optional destination country label. */
  destinationSub?: string;
  /** Departure date/time summary. */
  departs: string;
  /** Optional arrival date/time summary. */
  arrives?: string;
  /** Status label (e.g. "Completed", "Planned"). */
  status: string;
  /** Optional trip name shown on the back face. */
  tripName?: string;
  /** Optional notes shown on the back face. */
  notes?: string;
  /** Optional source label shown on the back face. */
  source?: string;
  className?: string;
}

/**
 * Tactile 3D Parallax Boarding Pass (Design Bookmark Parallax Ticket: 14deg tilt,
 * 12px layered depth, cursor glare, spring 170/15 flip to reveal flight details/notes).
 * Styled with Sovereign Folio tokens + Doto/Space Mono. Respects prefers-reduced-motion.
 */
export function BoardingPass({
  title,
  origin,
  destination,
  originSub,
  destinationSub,
  departs,
  arrives,
  status,
  tripName,
  notes,
  source,
  className,
}: BoardingPassProps) {
  const [flipped, setFlipped] = useState(false);
  const stageRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const frontLayerRef = useRef<HTMLDivElement>(null);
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
      const front = frontLayerRef.current;
      const glare = glareRef.current;
      if (card) {
        card.style.transform = `perspective(960px) rotateX(${st.rx.x.toFixed(2)}deg) rotateY(${(st.ry.x + st.flip.x).toFixed(2)}deg)`;
      }
      if (front && !st.reduced) {
        const dx = (st.ry.x / TICKET_TILT_DEG) * TICKET_DEPTH_PX;
        const dy = (-st.rx.x / TICKET_TILT_DEG) * TICKET_DEPTH_PX;
        front.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
      }
      if (glare && !st.reduced) {
        glare.style.opacity = clamp(st.ga.x, 0, 1).toFixed(3);
        glare.style.background = `radial-gradient(circle at ${st.gx.x.toFixed(1)}% ${st.gy.x.toFixed(1)}%, hsl(var(--brass) / 0.24), transparent 62%)`;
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

  return (
    <button
      ref={stageRef}
      type="button"
      onClick={() => setFlipped(v => !v)}
      aria-pressed={flipped}
      aria-label={`${title} boarding pass. Click to ${flipped ? 'show flight route' : 'flip for notes and trip details'}.`}
      className={cn(
        'group block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-2xl',
        className,
      )}
    >
      <div
        ref={cardRef}
        className="relative w-full min-h-[12rem] [transform-style:preserve-3d] will-change-transform"
      >
        {/* Front face: Route & departure */}
        <div className="relative overflow-hidden rounded-2xl border border-border/70 bg-card p-4 shadow-md [backface-visibility:hidden] gradient-metric-tile">
          <span
            ref={glareRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 opacity-0"
          />

          <div ref={frontLayerRef} className="relative z-20 space-y-4 will-change-transform">
            <div className="flex items-center justify-between gap-2">
              <span className="readout-label text-primary">Boarding pass</span>
              <span className="inline-flex min-h-5 items-center gap-1 rounded-full bg-secondary px-2 font-mono text-xs leading-5 text-foreground">
                <span>{status}</span>
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <DotMatrixText text={origin.toUpperCase()} size="md" className="text-foreground" />
                {originSub && (
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{originSub}</p>
                )}
              </div>

              <div className="flex flex-1 items-center gap-2 text-muted-foreground" aria-hidden="true">
                <span className="h-px flex-1 border-t border-dashed border-border" />
                <Plane className="h-4 w-4 shrink-0 text-primary" />
                <span className="h-px flex-1 border-t border-dashed border-border" />
              </div>

              <div className="min-w-0 text-right">
                <DotMatrixText text={destination.toUpperCase()} size="md" className="text-foreground justify-end" />
                {destinationSub && (
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{destinationSub}</p>
                )}
              </div>
            </div>

            <div className="flex items-end justify-between gap-2 border-t border-dashed border-border/70 pt-3 font-mono text-xs">
              <div className="min-w-0">
                <p className="text-muted-foreground">Departs</p>
                <p className="truncate font-medium text-foreground">{departs}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                <RotateCw className="h-3 w-3" aria-hidden="true" />
                <span>Flip</span>
              </span>
            </div>
          </div>
        </div>

        {/* Back face: Arrival, trip & notes */}
        <div className="absolute inset-0 overflow-hidden rounded-2xl border border-primary/35 bg-popover p-4 shadow-md [backface-visibility:hidden] [transform:rotateY(180deg)] flex flex-col justify-between gap-3 font-mono text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="readout-label text-primary">Flight details</span>
              <span className="text-muted-foreground">{origin} → {destination}</span>
            </div>
            <p className="font-semibold text-foreground">{title}</p>
            {arrives && (
              <p className="text-muted-foreground">
                Arrives: <span className="text-foreground">{arrives}</span>
              </p>
            )}
            <p className="text-muted-foreground">
              Trip: <span className="text-foreground">{tripName ?? 'Not assigned'}</span>
            </p>
            {notes && (
              <p className="line-clamp-3 text-muted-foreground">{notes}</p>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-border/50 pt-2 text-muted-foreground">
            <span>{source ?? 'Travel journal'}</span>
            <span className="inline-flex items-center gap-1">
              <RotateCw className="h-3 w-3" aria-hidden="true" />
              <span>Front</span>
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}
