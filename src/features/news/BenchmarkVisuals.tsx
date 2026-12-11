import { useMemo } from 'react';
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { cn } from '@/lib/utils';
import {
  BENCHMARK_META,
  arenaIsOpen,
  bestArenaByKey,
  formatBenchmarkScore,
  formatPerMillion,
  modelKey,
  valueScatterPoints,
  type AiModelRow,
  type ArenaScoreRow,
  type BenchmarkId,
  type ValueScatterPoint,
} from './ai-catalogue';
import { Empty } from './NewsParts';

const OPEN_COLOR = 'hsl(var(--positive))';
const CLOSED_COLOR = 'hsl(var(--peach))';
const AXIS_TICK = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };

function ChartLegend() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: CLOSED_COLOR }} />
        Closed
      </span>
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="h-2 w-2 rotate-45 rounded-none" style={{ backgroundColor: OPEN_COLOR }} />
        Open weights
      </span>
    </div>
  );
}

/**
 * Top 10 models on a benchmark as proportional bars scaled to the active range
 * so narrow gaps between #1 and #10 read at a glance.
 */
export function TopModelsChart({
  rows,
  benchmark,
  priced,
  limit = 10,
}: {
  rows: readonly ArenaScoreRow[];
  benchmark: BenchmarkId;
  priced: Map<string, AiModelRow>;
  limit?: number;
}) {
  const top = useMemo(() => {
    const deduped = Array.from(bestArenaByKey(rows).values()).sort((a, b) => b.rating - a.rating);
    return deduped.slice(0, limit);
  }, [rows, limit]);

  if (top.length === 0) return <Empty>No ranked models yet.</Empty>;

  const maxRating = top[0].rating;
  const minRating = top[top.length - 1].rating;
  const spread = Math.max(maxRating - minRating, BENCHMARK_META[benchmark].decimals === 1 ? 5 : 20);
  // Floor sits below the lowest visible bar so #10 still has a clear bar while gaps stay legible.
  const floor = Math.max(0, minRating - spread * 0.35);
  const range = Math.max(maxRating - floor, 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChartLegend />
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          Scale {formatBenchmarkScore(floor, benchmark)}–{formatBenchmarkScore(maxRating, benchmark)}
        </span>
      </div>

      <ol className="space-y-3" aria-label={`Top ${top.length} models on ${BENCHMARK_META[benchmark].title}`}>
        {top.map((row, index) => {
          const open = arenaIsOpen(row);
          const pct = Math.max(8, Math.min(100, ((row.rating - floor) / range) * 100));
          const model = priced.get(modelKey(row.model_name));
          const color = open ? OPEN_COLOR : CLOSED_COLOR;
          const isLeader = index === 0;

          return (
            <li key={row.model_name} className="space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span
                    className={cn(
                      'inline-flex w-6 shrink-0 font-mono text-xs tabular-nums',
                      isLeader ? 'font-bold text-primary' : 'text-muted-foreground',
                    )}
                  >
                    #{index + 1}
                  </span>
                  <span className={cn('truncate text-sm', isLeader ? 'font-semibold text-foreground' : 'font-medium text-foreground')}>
                    {row.model_name}
                  </span>
                  {row.organization && (
                    <span className="hidden truncate text-xs capitalize text-muted-foreground sm:inline">
                      {row.organization}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-baseline gap-3 font-mono text-xs tabular-nums">
                  {model && (
                    <span className="hidden text-muted-foreground sm:inline">
                      {formatPerMillion(model.input_usd_per_mtok)} / {formatPerMillion(model.output_usd_per_mtok)}
                    </span>
                  )}
                  <span className="font-semibold text-foreground">
                    {formatBenchmarkScore(row.rating, benchmark)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pl-8">
                <div
                  aria-hidden="true"
                  className="h-2 flex-1 overflow-hidden rounded-full bg-muted/50"
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: isLeader ? color : `color-mix(in srgb, ${color} 72%, transparent)`,
                    }}
                  />
                </div>
                <span className="w-12 shrink-0 text-right font-mono text-xs text-muted-foreground">
                  {open ? 'Open' : 'Closed'}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ScatterTooltip({
  active,
  payload,
  benchmark,
}: {
  active?: boolean;
  payload?: { payload: ValueScatterPoint }[];
  benchmark: BenchmarkId;
}) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  return (
    <div className="min-w-48 rounded-lg border border-border/60 bg-popover p-3 font-mono text-xs text-foreground shadow-xl">
      <p className="font-semibold leading-snug">{point.name}</p>
      <p className="mt-1 text-muted-foreground">
        {point.organization ? `${point.organization} · ` : ''}{point.isOpen ? 'Open weights' : 'Closed'}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-border/40 pt-2 tabular-nums">
        <dt className="text-muted-foreground">{BENCHMARK_META[benchmark].label}</dt>
        <dd className="text-right font-semibold">{formatBenchmarkScore(point.rating, benchmark)}</dd>
        <dt className="text-muted-foreground">Blended</dt>
        <dd className="text-right">{formatPerMillion(point.blendedUsd)} / 1M</dd>
        <dt className="text-muted-foreground">In / Out</dt>
        <dd className="text-right">{formatPerMillion(point.inputUsd)} / {formatPerMillion(point.outputUsd)}</dd>
      </dl>
    </div>
  );
}

/**
 * Score vs blended price (3:1 input/output, log X-axis). Top-left is best value:
 * high benchmark score at low per-million-token cost.
 */
export function ScoreVsPriceChart({
  rows,
  benchmark,
  priced,
}: {
  rows: readonly ArenaScoreRow[];
  benchmark: BenchmarkId;
  priced: Map<string, AiModelRow>;
}) {
  const points = useMemo(() => valueScatterPoints(rows, priced), [rows, priced]);
  const closedPoints = useMemo(() => points.filter((p) => !p.isOpen), [points]);
  const openPoints = useMemo(() => points.filter((p) => p.isOpen), [points]);

  if (points.length < 2) {
    return <Empty>Not enough priced models on {BENCHMARK_META[benchmark].title} to plot yet.</Empty>;
  }

  const ratings = points.map((p) => p.rating);
  const minY = Math.min(...ratings);
  const maxY = Math.max(...ratings);
  const padY = Math.max((maxY - minY) * 0.12, BENCHMARK_META[benchmark].decimals === 1 ? 2 : 10);

  const prices = points.map((p) => p.blendedUsd);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const logTicks = [0.01, 0.05, 0.1, 0.5, 1, 5, 10, 50, 100].filter(
    (t) => t >= minPrice * 0.5 && t <= maxPrice * 2,
  );
  const xDomain: [number, number] = [
    Math.min(minPrice * 0.75, logTicks[0] ?? minPrice),
    Math.max(maxPrice * 1.35, logTicks[logTicks.length - 1] ?? maxPrice),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChartLegend />
        <span className="font-mono text-xs text-muted-foreground">
          Top-left = best value · {points.length} priced models
        </span>
      </div>

      <div
        className="h-72 w-full sm:h-80"
        role="img"
        aria-label={`Scatter plot of ${BENCHMARK_META[benchmark].title} score versus blended price per million tokens for ${points.length} models`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 12, right: 16, bottom: 28, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis
              type="number"
              dataKey="blendedUsd"
              name="Blended price"
              scale="log"
              domain={xDomain}
              ticks={logTicks.length >= 2 ? logTicks : undefined}
              tickFormatter={(v: number) => formatPerMillion(v)}
              tick={AXIS_TICK}
              stroke="hsl(var(--border))"
              label={{
                value: 'Blended $/1M tokens (log)',
                position: 'insideBottom',
                offset: -16,
                fontSize: 12,
                fill: 'hsl(var(--muted-foreground))',
              }}
            />
            <YAxis
              type="number"
              dataKey="rating"
              name={BENCHMARK_META[benchmark].label}
              domain={[Math.floor(minY - padY), Math.ceil(maxY + padY)]}
              tickFormatter={(v: number) => formatBenchmarkScore(v, benchmark)}
              tick={AXIS_TICK}
              stroke="hsl(var(--border))"
              width={48}
            />
            <ZAxis range={[64, 64]} />
            <Tooltip
              cursor={{ strokeDasharray: '3 3', stroke: 'hsl(var(--muted-foreground))' }}
              content={<ScatterTooltip benchmark={benchmark} />}
            />
            {closedPoints.length > 0 && (
              <Scatter name="Closed" data={closedPoints} fill={CLOSED_COLOR} shape="circle" />
            )}
            {openPoints.length > 0 && (
              <Scatter name="Open weights" data={openPoints} fill={OPEN_COLOR} shape="diamond" />
            )}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
