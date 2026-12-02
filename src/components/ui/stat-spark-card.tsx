import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { PillSwitch } from '@/features/finance/components/PillSwitch';
import {
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  SPRINGS,
  stepSpring,
} from '@/lib/motion/springs';
import { cn } from '@/lib/utils';

export interface StatSparkSeries {
  key: string;
  label: string;
  value: number;
  deltaLabel?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  /** Up to 12 normalized or raw numeric points for the spring-morphed curve. */
  points: readonly number[];
}

export interface StatSparkCardProps {
  title: string;
  series: readonly StatSparkSeries[];
  formatValue?: ComponentProps<typeof AnimatedNumber>['format'];
  prefix?: string;
  suffix?: string;
  className?: string;
}

const CHART_W = 280;
const CHART_H = 72;
const PAD_Y = 8;

function buildSmoothPath(ys: number[]): { line: string; area: string } {
  if (ys.length === 0) return { line: '', area: '' };
  const stepX = ys.length > 1 ? CHART_W / (ys.length - 1) : CHART_W;
  const pts = ys.map((y, i) => [i * stepX, y] as const);
  let line = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = ((x0 + x1) / 2).toFixed(2);
    line += ` C ${cx} ${y0.toFixed(2)}, ${cx} ${y1.toFixed(2)}, ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  const area = `${line} L ${CHART_W} ${CHART_H} L 0 ${CHART_H} Z`;
  return { line, area };
}

/**
 * Reusable Spring Stat Card (Design Bookmark Stat Card): 12 spring-driven chart points
 * that morph smoothly left-to-right on range change, rolling numeric total, and a stretchy PillSwitch.
 */
export function StatSparkCard({
  title,
  series,
  formatValue,
  prefix,
  suffix,
  className,
}: StatSparkCardProps) {
  const gradId = useId();
  const [activeKey, setActiveKey] = useState(series[0]?.key ?? '');
  const active = series.find(s => s.key === activeKey) ?? series[0];

  const lineRef = useRef<SVGPathElement>(null);
  const areaRef = useRef<SVGPathElement>(null);
  const springsRef = useRef<ReturnType<typeof createSpring>[]>([]);

  useEffect(() => {
    if (!active) return;
    const pts = active.points;
    if (pts.length === 0) return;

    const reduced = prefersReducedMotion();
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = Math.max(max - min, 0.0001);
    const targetYs = pts.map(v => CHART_H - PAD_Y - ((v - min) / span) * (CHART_H - PAD_Y * 2));

    if (springsRef.current.length !== targetYs.length) {
      springsRef.current = targetYs.map(y => createSpring(y, SPRINGS.soft, reduced));
    }
    const springs = springsRef.current;
    const timers: number[] = [];
    let rafId: number | null = null;
    let lastTs = 0;

    const render = () => {
      const { line, area } = buildSmoothPath(springs.map(s => s.x));
      if (lineRef.current) lineRef.current.setAttribute('d', line);
      if (areaRef.current) areaRef.current.setAttribute('d', area);
    };

    const tick = (now: number) => {
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
      lastTs = now;
      springs.forEach(s => stepSpring(s, dt));
      render();
      if (springs.every(s => isSpringSettled(s, 0.08, 0.3))) {
        rafId = null;
        lastTs = 0;
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (rafId === null) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    targetYs.forEach((y, i) => {
      if (reduced) {
        snapSpring(springs[i], y);
      } else {
        timers.push(
          window.setTimeout(() => {
            springs[i].t = y;
            wake();
          }, i * 18),
        );
      }
    });

    render();
    if (!reduced) wake();

    return () => {
      timers.forEach(t => window.clearTimeout(t));
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [active]);

  if (!active) return null;

  return (
    <div className={cn('rounded-2xl border border-border/60 bg-card p-4 space-y-3', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <p className="readout-label text-muted-foreground">{title}</p>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
              {prefix}
              <AnimatedNumber value={active.value} format={formatValue} />
              {suffix}
            </span>
            {active.deltaLabel && (
              <span
                className={cn(
                  'inline-flex min-h-5 items-center rounded-full px-2 font-mono text-xs leading-5 font-medium',
                  active.deltaTone === 'positive' && 'bg-positive/10 text-positive',
                  active.deltaTone === 'negative' && 'bg-destructive/10 text-destructive',
                  (!active.deltaTone || active.deltaTone === 'neutral') && 'bg-secondary text-muted-foreground',
                )}
              >
                {active.deltaLabel}
              </span>
            )}
          </div>
        </div>

        {series.length > 1 && (
          <PillSwitch
            label={`${title} range`}
            options={series.map(s => ({ key: s.key, label: s.label }))}
            value={active.key}
            onChange={setActiveKey}
          />
        )}
      </div>

      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="h-20 w-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.24" />
            <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path ref={areaRef} fill={`url(#${gradId})`} />
        <path
          ref={lineRef}
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
