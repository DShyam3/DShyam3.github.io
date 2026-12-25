import { OUTCOME_SERIES, type ChartPoint } from '@/features/dev/usage-chart';

export function BucketTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartPoint }> }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  const total = point.ok + point.rate_limited + point.error;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 font-mono text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{point.span}</p>
      <p className="text-muted-foreground">{total.toLocaleString()} call{total === 1 ? '' : 's'}</p>
      {total > 0 && (
        <ul className="mt-1 space-y-1">
          {OUTCOME_SERIES.map((series) => (
            <li key={series.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: series.color }} />
                {series.label}
              </span>
              <span className="tabular-nums">{point[series.key].toLocaleString()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
