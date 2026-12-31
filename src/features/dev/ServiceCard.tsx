import { AlertTriangle, CheckCircle2, CircleDashed, Filter, History, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { formatRelativeTime } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import {
  HEALTH_LABELS,
  HEALTH_TONE,
  describeResult,
  formatDuration,
  type ApiHealth,
  type ServiceDefinition,
  type UsageRow,
  type liveWindow,
  type serviceStatus,
} from '@/features/dev/api-status';

const HEARTBEAT_BARS = 24;
const budgetReset = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
});

const TONE_STYLES = {
  good: 'bg-positive/10 text-positive',
  warning: 'bg-chart-4/10 text-chart-4',
  problem: 'bg-destructive/10 text-destructive',
  neutral: 'bg-secondary text-muted-foreground',
} as const;

function HealthIcon({ health, className }: { health: ApiHealth; className?: string }) {
  const tone = HEALTH_TONE[health];
  if (tone === 'good') return <CheckCircle2 className={className} aria-hidden="true" />;
  if (tone === 'warning') return <AlertTriangle className={className} aria-hidden="true" />;
  if (tone === 'problem') return <XCircle className={className} aria-hidden="true" />;
  return <CircleDashed className={className} aria-hidden="true" />;
}

function HealthPill({ health }: { health: ApiHealth }) {
  return (
    <span className={cn('inline-flex min-h-5 shrink-0 items-center gap-1 rounded-full px-2 font-mono text-xs font-medium', TONE_STYLES[HEALTH_TONE[health]])}>
      <HealthIcon health={health} className="h-3 w-3" />
      {HEALTH_LABELS[health]}
    </span>
  );
}

export interface ServiceCardProps {
  svc: ServiceDefinition;
  rows: readonly UsageRow[];
  live: ReturnType<typeof liveWindow>;
  state: 'ok' | 'pending' | 'error';
  status: ReturnType<typeof serviceStatus>;
  nowMs: number;
  onHistory: () => void;
  onDebug: () => void;
}

export function ServiceCard({ svc, rows, live, state, status, nowMs, onHistory, onDebug }: ServiceCardProps) {
  const { lastCall, lastProblem, latestAvgMs } = status;
  const tone = state === 'error' ? 'problem' : HEALTH_TONE[status.health];
  const livePct = live ? Math.min(100, Math.round((live.count / live.cap) * 100)) : 0;
  const speedPct = latestAvgMs != null ? Math.max(6, Math.min(100, Math.round((latestAvgMs / svc.slowMs) * 100))) : 0;
  const recentBars = rows.slice(0, HEARTBEAT_BARS).reverse();

  return (
    <article
      aria-labelledby={`api-${svc.id}`}
      className={cn(
        'flex flex-col justify-between gap-4 rounded-xl border bg-well p-4',
        tone === 'problem'
          ? 'border-destructive/50'
          : tone === 'warning'
            ? 'border-chart-4/50'
            : 'border-transparent',
      )}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 basis-48 items-center gap-2">
            <h3 id={`api-${svc.id}`} className="break-words text-sm font-semibold text-foreground">
              {svc.name}
            </h3>
            <InfoTip title={svc.name}>
              <div className="space-y-2">
                <p>{svc.description}</p>
                <p><strong>How:</strong> {svc.howUsed}</p>
                <p><strong>Why:</strong> {svc.whyUsed}</p>
                <p className="font-mono text-xs text-muted-foreground">
                  Timeout: {svc.timeoutLabel} · Limit: {svc.limitLabel}
                </p>
              </div>
            </InfoTip>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {state === 'pending' ? (
              <span className="inline-flex min-h-5 items-center rounded-full bg-secondary px-2 font-mono text-xs text-muted-foreground">Checking…</span>
            ) : state === 'error' ? (
              <span className="inline-flex min-h-5 items-center rounded-full bg-destructive/10 px-2 font-mono text-xs text-destructive">Unavailable</span>
            ) : (
              <HealthPill health={status.health} />
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onDebug}
              className="h-8 w-8 p-0"
              aria-label={`Filter logs for ${svc.name}`}
              title="Filter logs"
            >
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onHistory}
              className="h-8 w-8 p-0"
              aria-label={`${svc.name} history`}
              title="Open history"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <p className={cn('break-words font-mono text-xs', tone === 'problem' ? 'text-destructive' : tone === 'warning' ? 'text-chart-4' : 'text-muted-foreground')}>
          {state === 'error'
            ? 'Could not read recent calls'
            : state === 'pending'
              ? 'Loading status…'
              : lastCall && lastCall.provider !== 'tmdb_proxy' && !svc.budgetPeriod
                ? `${status.reason} · ${formatRelativeTime(lastCall.occurred_at, nowMs)}`
                : status.health === 'idle' ? 'No calls recorded yet' : status.reason}
        </p>
      </div>

      <div className="space-y-2">
        <div
          className="flex h-5 items-end gap-1 rounded-lg bg-muted/30 px-2 py-1"
          role="img"
          aria-label={recentBars.length > 0 ? `${recentBars.length} most recent recorded calls` : 'No recent calls'}
        >
          {recentBars.length === 0 ? (
            <span className="m-auto font-mono text-xs text-muted-foreground">No activity</span>
          ) : (
            recentBars.map((row) => {
              const colorClass = row.outcome === 'error'
                ? 'bg-destructive'
                : row.outcome === 'rate_limited'
                  ? 'bg-chart-4'
                  : 'bg-positive';
              return (
                <span
                  key={row.id}
                  title={`${formatRelativeTime(row.occurred_at, nowMs)} · ${describeResult(row, svc.timeoutMs)}${row.duration_ms != null ? ` · ${formatDuration(row.duration_ms)}` : ''}`}
                  className={cn('h-full flex-1 rounded-sm', colorClass)}
                />
              );
            })
          )}
        </div>

        {latestAvgMs != null && (
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono text-xs tabular-nums text-muted-foreground">
              <span>Speed</span>
              <span className={cn(latestAvgMs >= svc.slowMs ? 'font-semibold text-chart-4' : 'text-foreground')}>
                {formatDuration(latestAvgMs)} / {formatDuration(svc.slowMs)}
              </span>
            </div>
            <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-muted/50">
              <div
                className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                style={{
                  width: `${speedPct}%`,
                  backgroundColor: latestAvgMs >= svc.slowMs ? 'hsl(var(--chart-4))' : 'hsl(var(--positive))',
                }}
              />
            </div>
          </div>
        )}

        {svc.budgetPeriod && lastCall && (
          <p className="font-mono text-xs text-muted-foreground">Last call · {describeResult(lastCall, svc.timeoutMs)} · {formatRelativeTime(lastCall.occurred_at, nowMs)}</p>
        )}
        {live && (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-x-2 font-mono text-xs tabular-nums text-muted-foreground">
              <span>{live.budgetResetsAt ? `${Math.max(0, live.cap - live.count)} remaining` : live.bucket ?? 'Rate limit'}</span>
              <span className="text-foreground">
                {live.count}/{live.cap}{live.budgetResetsAt ? ' reserved' : live.resetsInSec != null && ` · ${live.resetsInSec}s`}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-muted/50"
              role="meter"
              aria-label={`${svc.name} ${live.budgetResetsAt ? 'requests reserved' : `calls ${live.bucket ?? 'this minute'}`}`}
              aria-valuemin={0}
              aria-valuemax={live.cap}
              aria-valuenow={Math.min(live.count, live.cap)}
            >
              <div
                className={cn('h-full rounded-full transition-[width]', livePct >= 100 ? 'bg-destructive' : livePct >= 75 ? 'bg-chart-4' : 'bg-primary')}
                style={{ width: `${livePct}%` }}
              />
            </div>
            {live.budgetResetsAt && (
              <div className="space-y-1 font-mono text-xs tabular-nums text-muted-foreground">
                <p>{live.recorded === undefined ? 'Full call count unavailable' : `${live.recorded} calls logged this ${svc.budgetPeriod === 'month' ? 'cycle' : 'UTC day'}`}</p>
                {svc.id === 'streaming' && <p>{live.reported
                  ? `RapidAPI reported ${live.reported.used}/1,000 on ${budgetReset.format(live.reported.at)} UTC`
                  : 'No RapidAPI reading this cycle'}</p>}
                <p>Resets {budgetReset.format(live.budgetResetsAt)} UTC</p>
              </div>
            )}
          </div>
        )}

        {lastProblem && (
          <p className={cn('truncate rounded-lg px-2 py-1 font-mono text-xs', lastProblem.outcome === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-chart-4/10 text-chart-4')}>
            Last issue: {describeResult(lastProblem, svc.timeoutMs)} · {formatRelativeTime(lastProblem.occurred_at, nowMs)}
          </p>
        )}
      </div>
    </article>
  );
}
