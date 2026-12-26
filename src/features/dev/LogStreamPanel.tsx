import { useMemo, useState } from 'react';
import { Check, CheckCircle2, ChevronDown, ChevronRight, Copy, Search, Terminal, X } from 'lucide-react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Skeleton } from '@/components/ui/skeleton';
import { PillSwitch } from '@/components/shared/PillSwitch';
import type { ClientUsageSample } from '@/integrations/supabase/api-usage-fetch';
import { useChoice } from '@/hooks/useChoice';
import { formatRelativeTime } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import {
  SERVICES,
  callsIn,
  debugHint,
  describeResult,
  explainError,
  formatDuration,
  labelForProvider,
  serviceForProvider,
  type ServiceId,
  type UsageRow,
} from './api-status';

type LogMode = 'errors' | 'all' | 'session';

const LOG_MODES = [
  { key: 'errors', label: 'Errors & 429s' },
  { key: 'all', label: 'All calls' },
  { key: 'session', label: 'This tab' },
] as const;

const HOVER_ROW = '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/50';

interface UnifiedLogRow {
  key: string;
  occurred_at: string;
  provider: string;
  serviceId: ServiceId | null;
  serviceName: string;
  endpoint: string;
  source: string;
  status_code: number | null;
  outcome: string;
  duration_ms: number | null;
  request_count: number;
  error_message: string | null;
  trace_id: string | null;
  timeoutMs: number | null;
}

const toUnifiedFromUsage = (row: UsageRow): UnifiedLogRow => {
  const svc = serviceForProvider(row.provider);
  return {
    key: `db-${row.id}`,
    occurred_at: row.occurred_at,
    provider: row.provider,
    serviceId: svc?.id ?? null,
    serviceName: svc?.name ?? labelForProvider(row.provider),
    endpoint: row.endpoint,
    source: row.source,
    status_code: row.status_code,
    outcome: row.outcome,
    duration_ms: row.duration_ms,
    request_count: callsIn(row),
    error_message: row.error_message ?? null,
    trace_id: row.trace_id ?? null,
    timeoutMs: svc?.timeoutMs ?? null,
  };
};

const toUnifiedFromSession = (sample: ClientUsageSample, idx: number): UnifiedLogRow => {
  const svc = serviceForProvider(sample.provider);
  return {
    key: `tab-${sample.occurredAt}-${idx}`,
    occurred_at: sample.occurredAt,
    provider: sample.provider,
    serviceId: svc?.id ?? null,
    serviceName: svc?.name ?? labelForProvider(sample.provider),
    endpoint: sample.endpoint,
    source: 'client',
    status_code: sample.statusCode,
    outcome: sample.outcome,
    duration_ms: sample.durationMs,
    request_count: 1,
    error_message: sample.errorMessage ?? null,
    trace_id: sample.traceId ?? null,
    timeoutMs: svc?.timeoutMs ?? null,
  };
};

const formatExactTime = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

export function LogStreamPanel({
  errorRows,
  recentRows,
  sessionSamples,
  selectedService,
  onSelectService,
  errorsQuery,
  recentQuery,
  nowMs,
}: {
  errorRows: readonly UsageRow[];
  recentRows: readonly UsageRow[];
  sessionSamples: readonly ClientUsageSample[];
  selectedService: ServiceId | 'all';
  onSelectService: (id: ServiceId | 'all') => void;
  errorsQuery: { isPending: boolean; isError: boolean };
  recentQuery: { isPending: boolean; isError: boolean };
  nowMs: number;
}) {
  const [mode, setMode] = useChoice<LogMode>('calls', ['all', 'session'], 'errors');
  const [query, setQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const rawRows = useMemo<UnifiedLogRow[]>(() => {
    if (mode === 'errors') return errorRows.map(toUnifiedFromUsage);
    if (mode === 'all') return recentRows.map(toUnifiedFromUsage);
    return sessionSamples.map(toUnifiedFromSession);
  }, [mode, errorRows, recentRows, sessionSamples]);

  // "This tab" is held in memory, so it has nothing to wait for.
  const modeQuery = mode === 'errors' ? errorsQuery : mode === 'all' ? recentQuery : null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rawRows.filter((row) => {
      if (selectedService !== 'all' && row.serviceId !== selectedService) return false;
      if (!q) return true;
      const haystack = [
        row.serviceName,
        row.provider,
        row.endpoint,
        row.source,
        row.status_code != null ? String(row.status_code) : '',
        row.error_message ?? '',
        row.trace_id ?? '',
        describeResult(row, row.timeoutMs),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rawRows, selectedService, query]);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  };

  return (
    <section
      id="dev-log-debugger"
      aria-labelledby="dev-logs-heading"
      className="min-w-0 space-y-4 rounded-2xl bg-card shadow-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <h2 id="dev-logs-heading" className="text-[1.4rem] leading-none">
            <DotMatrixText text="LOGS & DEBUGGER" size="sm" />
          </h2>
          <InfoTip title="Logs & debugger">
            <p>
              Click any log row to inspect its exact timestamp, likely cause, and copy a JSON debug snippet or Grafana
              LogQL / TraceQL query.
            </p>
          </InfoTip>
        </div>

        <PillSwitch
          label="Log stream"
          options={LOG_MODES}
          value={mode}
          onChange={(next) => { setMode(next); setExpandedKey(null); }}
        />
      </div>

      {/* Search + service filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 grow basis-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by endpoint, status, message, or trace ID…"
            aria-label="Filter logs"
            className="h-9 w-full rounded-full border border-border/70 bg-background pl-8 pr-8 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-11"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear log filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {selectedService !== 'all' && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onSelectService('all')}
            className="rounded-full text-xs"
          >
            {SERVICES.find((s) => s.id === selectedService)?.name ?? selectedService}
            <X className="h-3 w-3" aria-hidden="true" />
          </Button>
        )}

        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
          {filtered.length} {filtered.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      {/* Log stream */}
      {modeQuery?.isPending ? (
        <div className="space-y-2" aria-hidden="true">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      ) : modeQuery?.isError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-xs text-destructive">
          Could not load log stream.
        </p>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-muted/20 p-6 text-center">
          <CheckCircle2 className="h-5 w-5 text-positive" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            {mode === 'errors' && !query && selectedService === 'all'
              ? 'No errors or rate limits recorded'
              : 'No matching log events'}
          </p>
          <p className="text-xs text-muted-foreground">
            {mode === 'errors' && !query && selectedService === 'all'
              ? 'Every recent call answered cleanly.'
              : 'Try clearing the search filter or switching tabs.'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border/40 rounded-xl border border-border/60 bg-background/40" aria-label="API log stream">
          {filtered.map((row) => {
            const isError = row.outcome === 'error';
            const isRateLimit = row.outcome === 'rate_limited';
            const expanded = expandedKey === row.key;
            const badgeClass = isError
              ? 'bg-destructive/10 text-destructive'
              : isRateLimit
                ? 'bg-chart-4/10 text-chart-4'
                : 'bg-positive/10 text-positive';
            const summary = row.outcome === 'ok'
              ? row.endpoint
              : explainError(row, row.timeoutMs);

            const debugPayload = JSON.stringify(
              {
                time: row.occurred_at,
                service: row.serviceName,
                provider: row.provider,
                endpoint: row.endpoint,
                source: row.source,
                outcome: row.outcome,
                status_code: row.status_code,
                duration_ms: row.duration_ms,
                request_count: row.request_count,
                error_message: row.error_message,
                trace_id: row.trace_id,
              },
              null,
              2,
            );

            const grafanaQuery = row.trace_id
              ? `{ trace:id = "${row.trace_id}" }`
              : `{service_name="dhyans-website-edge"} |= "${row.provider}"`;

            return (
              <li key={row.key} className="min-w-0">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedKey(expanded ? null : row.key)}
                  className={cn(
                    'flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    HOVER_ROW,
                  )}
                >
                  {expanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}

                  <span className={cn('inline-flex min-h-5 shrink-0 items-center rounded-full px-2 font-mono text-xs font-medium', badgeClass)}>
                    {describeResult(row, row.timeoutMs)}
                  </span>

                  <span className="shrink-0 text-xs font-semibold text-foreground">
                    {row.serviceName}
                  </span>

                  <span className="min-w-0 grow basis-48 truncate text-xs text-muted-foreground">
                    {summary}
                  </span>

                  <span className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums text-muted-foreground">
                    {row.request_count > 1 && <span>×{row.request_count}</span>}
                    {row.duration_ms != null && <span>{formatDuration(row.duration_ms)}</span>}
                    <span>{formatRelativeTime(row.occurred_at, nowMs)}</span>
                  </span>
                </button>

                {expanded && (
                  <div className="space-y-4 border-t border-border/40 bg-muted/20 p-4 text-xs">
                    {row.outcome !== 'ok' && (
                      <div className="rounded-lg bg-well p-3">
                        <p className="font-mono text-xs font-semibold text-foreground">Suggested next step</p>
                        <p className="mt-1 leading-relaxed text-muted-foreground">
                          {debugHint(row, row.timeoutMs)}
                        </p>
                      </div>
                    )}

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono sm:grid-cols-4">
                      <div>
                        <dt className="text-muted-foreground">Exact time</dt>
                        <dd className="text-foreground">{formatExactTime(row.occurred_at)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Endpoint</dt>
                        <dd className="break-all text-foreground">{row.endpoint}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Source</dt>
                        <dd className="text-foreground">{row.source} ({row.provider})</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Duration</dt>
                        <dd className="tabular-nums text-foreground">
                          {row.duration_ms != null ? formatDuration(row.duration_ms) : '—'}
                          {row.timeoutMs != null ? ` / ${formatDuration(row.timeoutMs)}` : ''}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => copyText(`${row.key}-json`, debugPayload)}
                      >
                        {copiedId === `${row.key}-json` ? (
                          <Check className="h-3.5 w-3.5 text-positive" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Copy debug JSON
                      </Button>

                      {row.source !== 'client' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => copyText(`${row.key}-q`, grafanaQuery)}
                      >
                        {copiedId === `${row.key}-q` ? (
                          <Check className="h-3.5 w-3.5 text-positive" aria-hidden="true" />
                        ) : (
                          <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {row.trace_id ? 'Copy TraceQL' : 'Copy LogQL'}
                      </Button>
                      )}

                      {row.trace_id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => copyText(`${row.key}-trace`, row.trace_id as string)}
                          className="font-mono text-xs"
                        >
                          {copiedId === `${row.key}-trace` ? (
                            <Check className="h-3.5 w-3.5 text-positive" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {row.source === 'client' ? 'Local ID' : 'Trace'} {row.trace_id.slice(0, 8)}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
