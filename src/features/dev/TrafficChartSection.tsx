import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { InfoTip } from '@/components/ui/info-tip';
import { Skeleton } from '@/components/ui/skeleton';
import { PillSwitch } from '@/components/shared/PillSwitch';
import type { summarise } from '@/features/dev/api-status';
import { BucketTooltip } from '@/features/dev/BucketTooltip';
import { OUTCOME_SERIES, type ChartPoint, type InlineRange } from '@/features/dev/usage-chart';

const INLINE_RANGES = [
  { key: '1h', label: '1h' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
] as const;

interface TrafficChartSectionProps {
  inlineRange: InlineRange;
  setInlineRange: (range: InlineRange) => void;
  inlineTrafficQuery: { isPending: boolean; isError: boolean };
  inlineSummary: ReturnType<typeof summarise>;
  inlineChartPoints: ChartPoint[];
  /** Set when the range holds more rows than were read. */
  cappedAt: number | null;
}

export function TrafficChartSection({ inlineRange, setInlineRange, inlineTrafficQuery, inlineSummary, inlineChartPoints, cappedAt }: TrafficChartSectionProps) {
  return (
    <section
      aria-labelledby="dev-traffic-heading"
      className="min-w-0 space-y-4 rounded-2xl bg-card shadow-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <h2 id="dev-traffic-heading" className="text-[1.4rem] leading-none">
            <DotMatrixText text="TRAFFIC & ERRORS" size="sm" />
          </h2>
          <InfoTip title="Traffic & errors">
            <p>
              Stacked API calls across all services. Edge Functions also export OpenTelemetry traces, logs, and
              metrics to Grafana Cloud (LGTM) when <code>OTEL_EXPORTER_OTLP_ENDPOINT</code> is configured.
            </p>
          </InfoTip>
        </div>
        <PillSwitch
          label="Traffic range"
          options={INLINE_RANGES}
          value={inlineRange}
          onChange={setInlineRange}
        />
      </div>

      {cappedAt != null && (
        <p className="text-xs text-muted-foreground">
          Only the newest {cappedAt.toLocaleString()} records are counted, so these figures leave out older calls.
        </p>
      )}

      {inlineTrafficQuery.isPending ? (
        <Skeleton className="h-56 w-full rounded-xl" />
      ) : inlineTrafficQuery.isError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-xs text-destructive">
          Could not load traffic chart.
        </p>
      ) : inlineSummary.calls === 0 ? (
        <p className="rounded-xl bg-muted/25 p-6 text-center text-xs text-muted-foreground">
          No calls recorded in the last {inlineRange}.
        </p>
      ) : (
        <div
          className="h-56 w-full"
          role="img"
          aria-label={`${inlineSummary.calls} calls in the last ${inlineRange}: ${inlineSummary.rateLimited} rate limited, ${inlineSummary.errors} errors.`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={inlineChartPoints} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="20%">
              <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                axisLine={{ stroke: 'hsl(var(--border))' }}
                tickLine={false}
                minTickGap={16}
              />
              <YAxis
                width={40}
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip cursor={{ fill: 'hsl(var(--muted-foreground) / 0.08)' }} content={<BucketTooltip />} />
              <Legend
                verticalAlign="top"
                align="right"
                iconType="square"
                iconSize={8}
                wrapperStyle={{ fontSize: '12px', paddingBottom: '8px' }}
                formatter={(value: string) => <span className="text-muted-foreground">{value}</span>}
              />
              {OUTCOME_SERIES.map((series) => (
                <Bar
                  key={series.key}
                  dataKey={series.key}
                  name={series.label}
                  stackId="inline-calls"
                  fill={series.color}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
