import { useEffect, useRef, useState } from 'react';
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

export interface BreakdownSegment {
  id: string;
  label: string;
  /** Numeric share value (same unit across all segments, e.g. hours, GBP, count, GB). */
  value: number;
  /** Formatted value string shown beside the label (e.g. "2,738 h" or "£1,240"). */
  formatted: string;
  /** CSS colour token (e.g. "hsl(var(--chart-1))"). */
  color: string;
  /** Optional detail line shown when this segment is selected. */
  detail?: string;
}

export interface BreakdownMeterProps {
  /** Heading label for the breakdown card. */
  title: string;
  /** Formatted total displayed on the right of the header. */
  totalLabel: string;
  /** Total denominator; defaults to the sum of all segment values. */
  capacity?: number;
  segments: readonly BreakdownSegment[];
  className?: string;
}

/**
 * Reusable spring-animated proportional meter (Design Bookmark Storage Meter, generalised
 * for any breakdown: time, budget, net worth, tax slices, watchlist stats, or storage).
 * Each slice width runs on `--spring-soft` (260/24); picking a slice swells it on
 * `--spring-pop` (520/16) while dimming siblings and keeping the card's height steady.
 */
export function BreakdownMeter({
  title,
  totalLabel,
  capacity,
  segments,
  className,
}: BreakdownMeterProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const segRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const sum = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const denom = Math.max(capacity ?? sum, 0.0001);

  const widthSpringsRef = useRef<ReturnType<typeof createSpring>[]>([]);
  const popSpringsRef = useRef<ReturnType<typeof createSpring>[]>([]);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    if (widthSpringsRef.current.length !== segments.length) {
      widthSpringsRef.current = segments.map(s =>
        createSpring((Math.max(0, s.value) / denom) * 100, SPRINGS.soft, reduced),
      );
      popSpringsRef.current = segments.map(() => createSpring(1, SPRINGS.pop, reduced));
    }

    const ws = widthSpringsRef.current;
    const ps = popSpringsRef.current;

    segments.forEach((seg, i) => {
      const pct = (Math.max(0, seg.value) / denom) * 100;
      ws[i].t = pct;
      const isSelected = selectedId === seg.id;
      ps[i].t = isSelected ? 1.18 : 1;
      if (reduced) {
        snapSpring(ws[i], pct);
        snapSpring(ps[i], isSelected ? 1.06 : 1);
      }
    });

    let rafId: number | null = null;
    let lastTs = 0;

    const render = () => {
      segments.forEach((seg, i) => {
        const el = segRefs.current[i];
        if (!el) return;
        const pct = clamp(ws[i].x, 0, 100);
        const sy = clamp(ps[i].x, 0.85, 1.3);
        el.style.flex = `${(pct / 100).toFixed(5)} 0 0`;
        el.style.transform = `scaleY(${sy.toFixed(4)})`;
        const dimmed = selectedId !== null && selectedId !== seg.id;
        el.style.opacity = dimmed ? '0.38' : '1';
      });
    };

    const tick = (now: number) => {
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
      lastTs = now;
      ws.forEach(s => stepSpring(s, dt));
      ps.forEach(s => stepSpring(s, dt));
      render();
      const settled =
        ws.every(s => isSpringSettled(s, 0.05, 0.2)) &&
        ps.every(s => isSpringSettled(s, 0.005, 0.02));
      if (settled) {
        rafId = null;
        lastTs = 0;
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    render();
    lastTs = performance.now();
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [segments, denom, selectedId]);

  const active = segments.find(s => s.id === selectedId) ?? null;

  return (
    <div className={cn('rounded-2xl bg-card p-4 sm:p-6 shadow-card space-y-4', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="readout-label text-foreground">{title}</p>
        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
          {totalLabel}
        </span>
      </div>

      {/* Segmented spring bar */}
      <div
        role="group"
        aria-label={`${title} breakdown`}
        className="flex h-4 w-full items-center gap-1"
      >
        {segments.map((seg, i) => {
          const isSelected = selectedId === seg.id;
          const pct = Math.round((Math.max(0, seg.value) / denom) * 100);
          return (
            <button
              key={seg.id}
              ref={el => {
                segRefs.current[i] = el;
              }}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${seg.label}: ${seg.formatted} (${pct}%)`}
              onClick={() => setSelectedId(prev => (prev === seg.id ? null : seg.id))}
              className="h-full !min-w-2 cursor-pointer transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring will-change-transform"
            >
              {/* On a span of its own, or the ticks would cut the focus ring too. */}
              <span aria-hidden="true" className="ticks block h-full" style={{ backgroundColor: seg.color }} />
            </button>
          );
        })}
      </div>

      {/* Steady-height detail strip */}
      <div className="min-h-8 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/40 px-3 py-2 font-mono text-xs">
        {active ? (
          <>
            <span className="flex items-center gap-2 font-medium text-foreground">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: active.color }}
              />
              {active.label}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {active.formatted}
              {active.detail ? ` · ${active.detail}` : ''}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">
            Tap any slice to inspect its share.
          </span>
        )}
      </div>

      {/* Legend pills */}
      <div className="flex flex-wrap gap-2">
        {segments.map(seg => {
          const isSelected = selectedId === seg.id;
          return (
            <button
              key={seg.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedId(prev => (prev === seg.id ? null : seg.id))}
              className={cn(
                't-press inline-flex items-center gap-2 rounded-full border px-3 min-h-7 [@media(pointer:coarse)]:min-h-11 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isSelected
                  ? 'border-primary/50 bg-primary/10 text-foreground font-medium'
                  : 'border-border/60 bg-background/50 text-muted-foreground hover:text-foreground',
              )}
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span>{seg.label}</span>
              <span className="tabular-nums text-foreground">{seg.formatted}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
