import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CellBar } from '@/components/ui/chart-cells';
import { formatRelativeTime } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import {
  formatDuration,
  labelForProvider,
  type TimeRange,
  type summarise,
  type topEndpoints,
} from '@/features/dev/api-status';
import { BucketTooltip } from '@/features/dev/BucketTooltip';
import { OUTCOME_SERIES, type ChartPoint } from '@/features/dev/usage-chart';

interface HistoryOverviewProps {
  historySummary: ReturnType<typeof summarise>;
  historyQuery: { isPending: boolean };
  historyRange: TimeRange;
  chartPoints: ChartPoint[];
  historyEndpoints: ReturnType<typeof topEndpoints>;
  nowMs: number;
}

export function HistoryOverview({ historySummary, historyQuery, historyRange, chartPoints, historyEndpoints, nowMs }: HistoryOverviewProps) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {([
          ['Calls', historySummary.calls.toLocaleString(), 'text-foreground'],
          ['Rate limited', historySummary.rateLimited.toLocaleString(), historySummary.rateLimited > 0 ? 'text-chart-4' : 'text-foreground'],
          ['Errors', historySummary.errors.toLocaleString(), historySummary.errors > 0 ? 'text-destructive' : 'text-foreground'],
          ['Average time', historySummary.avgMs != null ? formatDuration(historySummary.avgMs) : '—', 'text-foreground'],
        ] as const).map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border border-border/60 bg-card/50 px-3 py-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn('mt-1 font-mono text-lg font-semibold tabular-nums', tone)}>
              {historyQuery.isPending ? '…' : value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
        <h3 className="font-mono text-xs text-muted-foreground">
          Calls per {historyRange === '1h' ? '5 minutes' : historyRange === '24h' ? 'hour' : 'day'}
        </h3>
        {historyQuery.isPending ? (
          <p className="text-sm text-muted-foreground">Loading history…</p>
        ) : historySummary.calls === 0 ? (
          <p className="text-sm text-muted-foreground">No calls recorded in this range.</p>
        ) : (
          <div
            className="h-64 w-full"
            role="img"
            aria-label={`${historySummary.calls} calls in the last ${historyRange}: ${historySummary.rateLimited} rate limited, ${historySummary.errors} errors.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartPoints} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="20%">
                <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                  axisLine={{ stroke: 'hsl(var(--border))' }}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  width={44}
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
                    stackId="calls"
                    fill={series.color}
                    maxBarSize={28}
                    shape={<CellBar />}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
        <h3 className="font-mono text-xs text-muted-foreground">Busiest endpoints</h3>
        {historyEndpoints.length === 0 ? (
          <p className="text-sm text-muted-foreground">{historyQuery.isPending ? 'Loading…' : 'No endpoints recorded in this range.'}</p>
        ) : (
          <div className="app-scroll overflow-x-auto overflow-y-hidden overscroll-y-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="border-b border-border/60 text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">API</th>
                  <th className="py-2 pr-3 font-medium">Endpoint</th>
                  <th className="py-2 pr-3 font-medium">From</th>
                  <th className="py-2 pr-3 text-right font-medium">Calls</th>
                  <th className="py-2 pr-3 text-right font-medium">429</th>
                  <th className="py-2 pr-3 text-right font-medium">Errors</th>
                  <th className="py-2 pr-3 text-right font-medium">Avg</th>
                  <th className="py-2 text-right font-medium">Last</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {historyEndpoints.map((ep) => (
                  <tr key={ep.key}>
                    <td className="whitespace-nowrap py-2 pr-3">{labelForProvider(ep.provider)}</td>
                    <td className="break-all py-2 pr-3">{ep.endpoint}</td>
                    <td className="py-2 pr-3 text-muted-foreground">{ep.source}</td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{ep.calls.toLocaleString()}</td>
                    <td className={cn('py-2 pr-3 text-right tabular-nums', ep.rateLimited > 0 && 'text-chart-4')}>{ep.rateLimited}</td>
                    <td className={cn('py-2 pr-3 text-right tabular-nums', ep.errors > 0 && 'text-destructive')}>{ep.errors}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{ep.avgMs != null ? formatDuration(ep.avgMs) : '—'}</td>
                    <td className="whitespace-nowrap py-2 text-right text-muted-foreground">{formatRelativeTime(ep.lastSeen, nowMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
