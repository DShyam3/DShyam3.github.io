import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CheckCircle2, CircleDashed, Filter, History, RefreshCw, XCircle } from 'lucide-react';
import { LoadingPanel } from '@/features/dev/LoadingPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { CategoryBar } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InfoTip } from '@/components/ui/info-tip';
import { Skeleton } from '@/components/ui/skeleton';
import { PillSwitch } from '@/features/finance/components/PillSwitch';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { flushClientUsage, getSessionUsageSamples } from '@/integrations/supabase/api-usage-fetch';
import { useChoice } from '@/hooks/useChoice';
import { formatRelativeTime } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import {
  HEALTH_LABELS,
  HEALTH_TONE,
  RANGE_MS,
  SERVICES,
  callBuckets,
  callsIn,
  describeResult,
  formatDuration,
  labelForProvider,
  liveWindow,
  serviceForProvider,
  serviceStatus,
  summarise,
  topEndpoints,
  usageRowFromDay,
  type ApiHealth,
  type ServiceDefinition,
  type ServiceId,
  type TimeRange,
  type UsageDayRow,
  type UsageRow,
} from '@/features/dev/api-status';
import { LogStreamPanel } from '@/features/dev/LogStreamPanel';

const BASE_USAGE_COLUMNS = 'id, occurred_at, provider, endpoint, source, status_code, outcome, duration_ms, request_count';
const FULL_USAGE_COLUMNS = `${BASE_USAGE_COLUMNS}, error_message, trace_id`;
/** Newest rows read per API for its current status. Enough to cover a burst, small enough to poll. */
const STATUS_ROWS = 50;
const HEARTBEAT_BARS = 24;
const ERROR_LOG_LIMIT = 40;
const HISTORY_ROW_LIMIT = 5000;
const CALL_LOG_ROWS = 100;

/** Status colours, from the site's own tokens: identity is never colour alone (icon + label + legend). */
const OUTCOME_SERIES = [
  { key: 'ok', label: 'OK', color: 'hsl(var(--positive))' },
  { key: 'rate_limited', label: 'Rate limited', color: 'hsl(var(--chart-4))' },
  { key: 'error', label: 'Error', color: 'hsl(var(--destructive))' },
] as const;

const TONE_STYLES = {
  good: 'bg-positive/10 text-positive',
  warning: 'bg-chart-4/10 text-chart-4',
  problem: 'bg-destructive/10 text-destructive',
  neutral: 'bg-secondary text-muted-foreground',
} as const;

const TONE_ORDER = {
  problem: 0,
  warning: 1,
  good: 2,
  neutral: 3,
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

const bucketLabel = (startMs: number, range: TimeRange) =>
  range === '1h' || range === '24h'
    ? new Date(startMs).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : new Date(startMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** What a bucket spans, for the tooltip: "14:00–15:00", or the day. */
const bucketSpan = (startMs: number, range: TimeRange) => {
  if (range === '7d' || range === '30d') {
    return new Date(startMs).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  const endMs = startMs + (range === '1h' ? 5 : 60) * 60 * 1000;
  return `${bucketLabel(startMs, range)}–${bucketLabel(endMs, range)}`;
};

const callTime = (iso: string) => {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
};

interface ChartPoint {
  start: number;
  label: string;
  span: string;
  ok: number;
  rate_limited: number;
  error: number;
}

function BucketTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartPoint }> }) {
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

type HistoryTab = 'overview' | 'log' | 'session';
type StatusFilter = 'all' | 'attention' | 'healthy' | 'idle';
type InlineRange = '1h' | '24h' | '7d';

const INLINE_RANGES = [
  { key: '1h', label: '1h' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
] as const;

const HISTORY_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'log', label: 'Call log' },
  { key: 'session', label: 'This tab' },
] as const;

const HISTORY_RANGES = [
  { key: '1h', label: '1h' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
  { key: '30d', label: '30d' },
] as const;

/** Fetches recent non-OK rows; falls back cleanly if error_message/trace_id migration is not pushed yet. */
async function fetchErrorLogRows(): Promise<UsageRow[]> {
  const first = await supabase
    .from('api_usage_events')
    .select(FULL_USAGE_COLUMNS)
    .neq('outcome', 'ok')
    .order('occurred_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(ERROR_LOG_LIMIT);
  if (!first.error) return (first.data ?? []) as UsageRow[];
  if (first.error.code === '42703' || first.error.message.includes('error_message')) {
    const fallback = await supabase
      .from('api_usage_events')
      .select(BASE_USAGE_COLUMNS)
      .neq('outcome', 'ok')
      .order('occurred_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(ERROR_LOG_LIMIT);
    if (fallback.error) throw fallback.error;
    return (fallback.data ?? []) as UsageRow[];
  }
  throw first.error;
}

export default function Dev() {
  const { isAdmin, isAuthLoading } = useAuth();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusFilter, setStatusFilter] = useChoice<StatusFilter>('status', ['attention', 'healthy', 'idle'], 'all');
  const [inlineRange, setInlineRange] = useChoice<InlineRange>('range', ['1h', '7d'], '24h');
  const [logServiceFilter, setLogServiceFilter] = useChoice<ServiceId | 'all'>('service', SERVICES.map((service) => service.id), 'all');

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyService, setHistoryService] = useState<ServiceId | 'all'>('all');
  const [historyRange, setHistoryRange] = useState<TimeRange>('24h');
  const [historyTab, setHistoryTab] = useState<HistoryTab>('overview');

  // Ticks every second so the rate-limit countdown and "2m ago" stay true.
  useEffect(() => {
    if (!isAdmin) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isAdmin]);

  const combined = useQuery({
    queryKey: ['dev', 'api-status'],
    enabled: isAdmin,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_api_status', { p_groups: SERVICES.map(s => s.providers) });
      // Keep the existing per-service reads working until the migration lands.
      if (error?.code === 'PGRST202') return null;
      if (error) throw error;
      return data;
    },
  });
  const legacy = useQueries({
    queries: SERVICES.map((svc) => ({
      queryKey: ['dev', 'api-status', svc.id],
      enabled: isAdmin && combined.data === null,
      staleTime: 30_000,
      refetchInterval: 60_000,
      queryFn: async (): Promise<UsageRow[]> => {
        const { data, error } = await supabase
          .from('api_usage_events')
          .select(BASE_USAGE_COLUMNS)
          .in('provider', svc.providers)
          .order('occurred_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(STATUS_ROWS);
        if (error) throw error;
        return (data ?? []) as UsageRow[];
      },
    })),
  });

  const statusQueries = combined.data === null ? legacy : SERVICES.map(svc => ({
    data: combined.data?.filter(row => svc.providers.includes(row.provider)),
    isPending: combined.isPending,
    isError: combined.isError,
  }));

  const rateLimitsQuery = useQuery({
    queryKey: ['dev', 'active-rate-limits'],
    enabled: isAdmin,
    staleTime: 10_000,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_active_rate_limits');
      if (error) throw error;
      return data ?? [];
    },
  });

  const inlineTrafficQuery = useQuery({
    queryKey: ['dev', 'inline-traffic', inlineRange],
    enabled: isAdmin,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async (): Promise<UsageRow[]> => {
      if (inlineRange === '7d') {
        const d = new Date(Date.now() - RANGE_MS['7d']);
        const since = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const result = await selectAllPages<UsageDayRow>(
          (from, to) =>
            supabase
              .from('api_usage_by_day')
              .select('day, provider, source, endpoint, outcome, status_code, requests, duration_total_ms, timed_requests, last_at', { count: 'exact' })
              .gte('day', since)
              .order('day').order('provider').order('source').order('endpoint').order('outcome').order('status_code')
              .range(from, to),
          (row) => [row.day, row.provider, row.source, row.endpoint, row.outcome, row.status_code].join('|'),
        );
        if (result.error) throw new Error(result.error.message);
        return result.data.map(usageRowFromDay);
      }
      const sinceIso = new Date(Date.now() - RANGE_MS[inlineRange]).toISOString();
      const { data, error } = await supabase
        .from('api_usage_events')
        .select(BASE_USAGE_COLUMNS)
        .gte('occurred_at', sinceIso)
        .order('occurred_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as UsageRow[];
    },
  });

  const errorLogQuery = useQuery({
    queryKey: ['dev', 'error-log'],
    enabled: isAdmin,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: fetchErrorLogRows,
  });

  const historyProviders = historyService === 'all' ? null : SERVICES.find((s) => s.id === historyService)?.providers ?? null;
  const historyQuery = useQuery({
    queryKey: ['dev', 'api-history', historyRange, historyService, historyTab === 'overview'],
    enabled: isAdmin && historyOpen && historyTab !== 'session',
    staleTime: 30_000,
    queryFn: async (): Promise<UsageRow[]> => {
      if (historyTab === 'overview' && (historyRange === '7d' || historyRange === '30d')) {
        const d = new Date(Date.now() - RANGE_MS[historyRange]);
        const since = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const result = await selectAllPages<UsageDayRow>(
          (from, to) => {
            let query = supabase
              .from('api_usage_by_day')
              .select('day, provider, source, endpoint, outcome, status_code, requests, duration_total_ms, timed_requests, last_at', { count: 'exact' })
              .gte('day', since);
            if (historyProviders) query = query.in('provider', historyProviders);
            return query
              .order('day').order('provider').order('source').order('endpoint').order('outcome').order('status_code')
              .range(from, to);
          },
          (row) => [row.day, row.provider, row.source, row.endpoint, row.outcome, row.status_code].join('|'),
        );
        if (result.error) throw new Error(result.error.message);
        return result.data.map(usageRowFromDay);
      }
      const PAGE_SIZE = 1000;
      const sinceIso = new Date(Date.now() - RANGE_MS[historyRange]).toISOString();
      const seen = new Set<number>();
      const collected: UsageRow[] = [];
      for (let offset = 0; offset < HISTORY_ROW_LIMIT; offset += PAGE_SIZE) {
        let query = supabase
          .from('api_usage_events')
          .select(BASE_USAGE_COLUMNS)
          .gte('occurred_at', sinceIso);
        if (historyProviders) query = query.in('provider', historyProviders);
        const { data, error } = await query
          .order('occurred_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, Math.min(offset + PAGE_SIZE - 1, HISTORY_ROW_LIMIT - 1));
        if (error) throw error;
        const page = (data ?? []) as UsageRow[];
        for (const row of page) {
          if (!seen.has(row.id)) {
            seen.add(row.id);
            collected.push(row);
          }
        }
        if (page.length < PAGE_SIZE) break;
      }
      return collected;
    },
  });

  const cards = SERVICES.map((svc, i) => {
    const query = statusQueries[i];
    const rows = query.data ?? [];
    const live = rateLimitsQuery.data ? liveWindow(svc, rateLimitsQuery.data, nowMs) : null;
    const state: ServiceCardProps['state'] = query.isError ? 'error' : query.isPending ? 'pending' : 'ok';
    return { svc, rows, live, state, status: serviceStatus(rows, svc, live) };
  });

  const anyPending = statusQueries.some((q) => q.isPending);
  const allStatusFailed = statusQueries.every((q) => q.isError);

  const counts = {
    healthy: cards.filter((c) => c.state === 'ok' && HEALTH_TONE[c.status.health] === 'good').length,
    warning: cards.filter((c) => c.state === 'ok' && HEALTH_TONE[c.status.health] === 'warning').length,
    problem: cards.filter((c) => c.state === 'error' || (c.state === 'ok' && HEALTH_TONE[c.status.health] === 'problem')).length,
    idle: cards.filter((c) => c.state === 'ok' && HEALTH_TONE[c.status.health] === 'neutral').length,
  };

  const alerts = cards.filter(
    (c) => c.state === 'error' || (c.state === 'ok' && (HEALTH_TONE[c.status.health] === 'problem' || HEALTH_TONE[c.status.health] === 'warning')),
  );

  const sortedCards = [...cards].sort((a, b) => {
    const toneA = a.state === 'error' ? 'problem' : HEALTH_TONE[a.status.health];
    const toneB = b.state === 'error' ? 'problem' : HEALTH_TONE[b.status.health];
    return TONE_ORDER[toneA] - TONE_ORDER[toneB];
  });

  const visibleCards = sortedCards.filter((c) => {
    if (statusFilter === 'all') return true;
    const tone = c.state === 'error' ? 'problem' : HEALTH_TONE[c.status.health];
    if (statusFilter === 'attention') return tone === 'problem' || tone === 'warning';
    if (statusFilter === 'healthy') return tone === 'good';
    return tone === 'neutral';
  });

  const filterOptions = [
    { key: 'all', label: `All (${cards.length})` },
    { key: 'attention', label: `Alerts (${alerts.length})` },
    { key: 'healthy', label: `Healthy (${counts.healthy})` },
    { key: 'idle', label: `Idle (${counts.idle})` },
  ] as const;

  const inlineRows = useMemo(() => inlineTrafficQuery.data ?? [], [inlineTrafficQuery.data]);
  const inlineReadAt = inlineTrafficQuery.dataUpdatedAt;
  const inlineChartPoints = useMemo<ChartPoint[]>(
    () => callBuckets(inlineRows, inlineRange, inlineReadAt || Date.now()).map((bucket) => ({
      ...bucket,
      label: bucketLabel(bucket.start, inlineRange),
      span: bucketSpan(bucket.start, inlineRange),
    })),
    [inlineRows, inlineRange, inlineReadAt],
  );
  const inlineSummary = useMemo(() => summarise(inlineRows), [inlineRows]);
  const errorRatePct = inlineSummary.calls > 0
    ? ((inlineSummary.errors + inlineSummary.rateLimited) / inlineSummary.calls) * 100
    : 0;

  const errorLogRows = useMemo(() => errorLogQuery.data ?? [], [errorLogQuery.data]);

  const historyRows = useMemo(() => historyQuery.data ?? [], [historyQuery.data]);
  const historyReadAt = historyQuery.dataUpdatedAt;
  const chartPoints = useMemo<ChartPoint[]>(
    () => callBuckets(historyRows, historyRange, historyReadAt || Date.now()).map((bucket) => ({
      ...bucket,
      label: bucketLabel(bucket.start, historyRange),
      span: bucketSpan(bucket.start, historyRange),
    })),
    [historyRows, historyRange, historyReadAt],
  );
  const historySummary = useMemo(() => summarise(historyRows), [historyRows]);
  const historyEndpoints = useMemo(() => topEndpoints(historyRows), [historyRows]);
  const sessionSamples = getSessionUsageSamples().slice(-30).reverse();

  const openHistoryFor = (serviceId: ServiceId | 'all') => {
    setHistoryService(serviceId);
    setHistoryTab('overview');
    setHistoryOpen(true);
  };

  const inspectLogsFor = (serviceId: ServiceId) => {
    setLogServiceFilter(serviceId);
    document.getElementById('dev-log-debugger')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await flushClientUsage();
      await queryClient.invalidateQueries({ queryKey: ['dev'] });
    } finally {
      setRefreshing(false);
    }
  };

  if (isAuthLoading) {
    return (
      <AppShell title="Dev" subtitle="Observability & API health">
        <p role="status" className="text-sm text-muted-foreground">Checking access…</p>
      </AppShell>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  const historyTitle = historyTab === 'session'
    ? 'Session calls (this tab)'
    : historyService === 'all'
      ? 'API history'
      : `${SERVICES.find((s) => s.id === historyService)?.name ?? historyService} history`;
  const historyTimeoutMs = (row: UsageRow) => serviceForProvider(row.provider)?.timeoutMs ?? null;

  const overallLabel = anyPending
    ? 'Checking…'
    : allStatusFailed
      ? 'Offline'
      : counts.problem > 0
        ? `${counts.problem} failing`
        : counts.warning > 0
          ? `${counts.warning} warning${counts.warning === 1 ? '' : 's'}`
          : 'All systems clear';

  const overallTone = counts.problem > 0 || allStatusFailed
    ? 'text-destructive'
    : counts.warning > 0
      ? 'text-chart-4'
      : 'text-positive';

  return (
    <AppShell title="Dev" subtitle="Observability & API health">
      <div className="space-y-4 py-4 sm:space-y-6 sm:py-6">
        {allStatusFailed && (
          <div role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            Could not reach Supabase to read API usage. Check that the `api_usage_events` migration is applied.
          </div>
        )}

        {/* Focal Hero Health Banner */}
        {anyPending ? (
          <Skeleton className="h-44 w-full rounded-3xl" aria-hidden="true" />
        ) : (
          <section
            aria-label="System health overview"
            data-palette="sage"
            className="ambient-card rounded-3xl p-4 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <DotMatrixText text="SYSTEM HEALTH" size="xs" />
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                  <h2 className={cn('font-mono text-2xl font-bold tracking-tight sm:text-3xl', overallTone)}>
                    {overallLabel}
                  </h2>
                  <span className="font-mono text-sm tabular-nums text-muted-foreground">
                    {counts.healthy} / {cards.length} healthy
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => openHistoryFor('all')}>
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  History
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => void handleRefresh()} disabled={refreshing}>
                  <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} aria-hidden="true" />
                  Refresh
                </Button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-6">
                <CategoryBar
                  ariaLabel={`${counts.healthy} healthy, ${counts.warning} warning, ${counts.problem} failing, ${counts.idle} idle`}
                  segments={[
                    { label: 'OK', value: counts.healthy, color: 'hsl(var(--positive))' },
                    { label: 'Warn', value: counts.warning, color: 'hsl(var(--chart-4))' },
                    { label: 'Fail', value: counts.problem, color: 'hsl(var(--destructive))' },
                    { label: 'Idle', value: counts.idle, color: 'hsl(var(--muted-foreground))' },
                  ]}
                  valueFormatter={(v) => String(v)}
                />
              </div>

              <dl className="grid grid-cols-2 gap-4 border-t border-border/50 pt-4 font-mono sm:grid-cols-4 lg:col-span-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div>
                  <dt className="text-xs text-muted-foreground">{inlineRange} calls</dt>
                  <dd className="mt-1 text-base font-semibold tabular-nums text-foreground">
                    {inlineTrafficQuery.isPending ? '…' : inlineSummary.calls.toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Error rate</dt>
                  <dd className={cn('mt-1 text-base font-semibold tabular-nums', errorRatePct > 0 ? 'text-destructive' : 'text-positive')}>
                    {inlineTrafficQuery.isPending ? '…' : `${errorRatePct.toFixed(errorRatePct > 0 && errorRatePct < 1 ? 1 : 0)}%`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Avg speed</dt>
                  <dd className="mt-1 text-base font-semibold tabular-nums text-foreground">
                    {inlineSummary.avgMs != null ? formatDuration(inlineSummary.avgMs) : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Alerts</dt>
                  <dd className={cn('mt-1 text-base font-semibold tabular-nums', alerts.length > 0 ? 'text-destructive' : 'text-positive')}>
                    {alerts.length}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        )}

        {/* Active Alerts Strip (only when attention is needed) */}
        {alerts.length > 0 && (
          <section
            aria-label="Active alerts"
            className="space-y-4 rounded-2xl border border-destructive/40 bg-destructive/10 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-destructive">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Needs attention ({alerts.length})
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {alerts.map((item) => (
                <li
                  key={item.svc.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">{item.svc.name}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">
                      {item.state === 'error' ? 'Unavailable' : item.status.reason}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => inspectLogsFor(item.svc.id)}
                    className="shrink-0 text-xs"
                  >
                    Debug
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Full-width Inline Traffic & Errors Chart */}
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

        {/* Full-width Expandable Logs & Debugger */}
        <LogStreamPanel
          errorRows={errorLogRows}
          recentRows={inlineRows}
          sessionSamples={sessionSamples}
          selectedService={logServiceFilter}
          onSelectService={setLogServiceFilter}
          loading={errorLogQuery.isPending}
          error={errorLogQuery.isError}
          nowMs={nowMs}
        />

        <LoadingPanel />

        {/* Service Health Grid */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <PillSwitch
              label="Filter APIs by status"
              options={filterOptions}
              value={statusFilter}
              onChange={setStatusFilter}
            />
            <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="h-2 w-2 rounded-sm bg-positive" /> OK
              </span>
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="h-2 w-2 rounded-sm bg-chart-4" /> 429
              </span>
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="h-2 w-2 rounded-sm bg-destructive" /> Err
              </span>
            </div>
          </div>

          {visibleCards.length === 0 ? (
            <p className="rounded-2xl bg-card shadow-card p-4 sm:p-6 text-center text-sm text-muted-foreground">
              No APIs match this filter.
            </p>
          ) : (
            <section aria-label="APIs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-6 xl:grid-cols-3">
              {visibleCards.map(({ svc, rows, live, state, status }) => (
                <ServiceCard
                  key={svc.id}
                  svc={svc}
                  rows={rows}
                  live={live}
                  state={state}
                  status={status}
                  nowMs={nowMs}
                  onHistory={() => openHistoryFor(svc.id)}
                  onDebug={() => inspectLogsFor(svc.id)}
                />
              ))}
            </section>
          )}
        </div>
      </div>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{historyTitle}</DialogTitle>
            <DialogDescription>Calls over time, busiest endpoints, and recent logs.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PillSwitch
                label="History view"
                options={HISTORY_TABS}
                value={historyTab}
                onChange={setHistoryTab}
              />
              {historyTab !== 'session' && (
                <PillSwitch
                  label="Time range"
                  options={HISTORY_RANGES}
                  value={historyRange}
                  onChange={setHistoryRange}
                />
              )}
            </div>

            {historyTab !== 'session' && (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="API">
                {([['all', 'All APIs'], ...SERVICES.map((svc) => [svc.id, svc.name])] as Array<[ServiceId | 'all', string]>).map(([id, name]) => {
                  const active = historyService === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setHistoryService(id)}
                      className={cn(
                        'inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border/70 bg-card text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                      )}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            )}

            {historyTab !== 'session' && historyQuery.isError && (
              <p role="alert" className="text-sm text-destructive">Could not load history.</p>
            )}
            {historyTab !== 'session' && !(historyTab === 'overview' && (historyRange === '7d' || historyRange === '30d')) && historyRows.length >= HISTORY_ROW_LIMIT && (
              <p className="text-xs text-muted-foreground">
                Showing the newest {HISTORY_ROW_LIMIT.toLocaleString()} records; pick one API or a shorter range to see all of it.
              </p>
            )}

            {historyTab === 'overview' && !historyQuery.isError && (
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
                  <h3 className="font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground">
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
                              isAnimationActive={false}
                            />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
                  <h3 className="font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground">Busiest endpoints</h3>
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
            )}

            {historyTab === 'log' && !historyQuery.isError && (
              <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
                <p className="text-xs text-muted-foreground">
                  Newest {CALL_LOG_ROWS} records in this range.
                </p>
                {historyRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{historyQuery.isPending ? 'Loading…' : 'No calls recorded in this range.'}</p>
                ) : (
                  <div className="app-scroll overflow-x-auto overflow-y-hidden overscroll-y-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-border/60 text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Time</th>
                          <th className="py-2 pr-3 font-medium">API</th>
                          <th className="py-2 pr-3 font-medium">Endpoint</th>
                          <th className="py-2 pr-3 font-medium">Result</th>
                          <th className="py-2 pr-3 text-right font-medium">Calls</th>
                          <th className="py-2 text-right font-medium">Time taken</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {historyRows.slice(0, CALL_LOG_ROWS).map((row) => (
                          <tr key={row.id}>
                            <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{callTime(row.occurred_at)}</td>
                            <td className="whitespace-nowrap py-2 pr-3">{labelForProvider(row.provider)}</td>
                            <td className="break-all py-2 pr-3">{row.endpoint}</td>
                            <td className={cn('whitespace-nowrap py-2 pr-3', row.outcome === 'error' ? 'text-destructive' : row.outcome === 'rate_limited' ? 'text-chart-4' : '')}>
                              {describeResult(row, historyTimeoutMs(row))}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">{callsIn(row)}</td>
                            <td className="whitespace-nowrap py-2 text-right tabular-nums text-muted-foreground">{formatDuration(row.duration_ms) || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {historyTab === 'session' && (
              <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
                <p className="text-xs text-muted-foreground">
                  Latest 30 calls made in this tab ({sessionSamples.length} captured).
                </p>
                {sessionSamples.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No calls captured in this tab yet.</p>
                ) : (
                  <div className="app-scroll overflow-x-auto overflow-y-hidden overscroll-y-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-border/60 text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Time</th>
                          <th className="py-2 pr-3 font-medium">API</th>
                          <th className="py-2 pr-3 font-medium">Endpoint</th>
                          <th className="py-2 pr-3 text-right font-medium">Status</th>
                          <th className="py-2 text-right font-medium">Time taken</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {sessionSamples.map((sample, idx) => (
                          <tr key={`${sample.occurredAt}-${idx}`}>
                            <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{callTime(sample.occurredAt)}</td>
                            <td className="whitespace-nowrap py-2 pr-3">{labelForProvider(sample.provider)}</td>
                            <td className="break-all py-2 pr-3">{sample.endpoint}</td>
                            <td
                              className={cn(
                                'whitespace-nowrap py-2 pr-3 text-right tabular-nums',
                                sample.outcome === 'error'
                                  ? 'text-destructive'
                                  : sample.outcome === 'rate_limited'
                                    ? 'text-chart-4'
                                    : '',
                              )}
                            >
                              {describeResult(
                                {
                                  outcome: sample.outcome,
                                  status_code: sample.statusCode,
                                  duration_ms: sample.durationMs,
                                },
                                serviceForProvider(sample.provider)?.timeoutMs ?? null,
                              )}
                            </td>
                            <td className="py-2 text-right tabular-nums text-muted-foreground">{formatDuration(sample.durationMs)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

interface ServiceCardProps {
  svc: ServiceDefinition;
  rows: readonly UsageRow[];
  live: ReturnType<typeof liveWindow>;
  state: 'ok' | 'pending' | 'error';
  status: ReturnType<typeof serviceStatus>;
  nowMs: number;
  onHistory: () => void;
  onDebug: () => void;
}

function ServiceCard({ svc, rows, live, state, status, nowMs, onHistory, onDebug }: ServiceCardProps) {
  const { lastCall, lastProblem, latestAvgMs } = status;
  const tone = state === 'error' ? 'problem' : HEALTH_TONE[status.health];
  const livePct = live ? Math.min(100, Math.round((live.count / live.cap) * 100)) : 0;
  const speedPct = latestAvgMs != null ? Math.max(6, Math.min(100, Math.round((latestAvgMs / svc.slowMs) * 100))) : 0;
  const recentBars = rows.slice(0, HEARTBEAT_BARS).reverse();

  return (
    <article
      aria-labelledby={`api-${svc.id}`}
      className={cn(
        'flex flex-col justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card',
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
            <h3 id={`api-${svc.id}`} className="truncate text-sm font-semibold text-foreground">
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

        <p className={cn('truncate font-mono text-xs', tone === 'problem' ? 'text-destructive' : tone === 'warning' ? 'text-chart-4' : 'text-muted-foreground')}>
          {state === 'error'
            ? 'Could not read recent calls'
            : state === 'pending'
              ? 'Loading status…'
              : lastCall
                ? `${status.reason} · ${formatRelativeTime(lastCall.occurred_at, nowMs)}`
                : 'No calls recorded yet'}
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

        {live && (
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono text-xs tabular-nums text-muted-foreground">
              <span>Rate limit</span>
              <span className="text-foreground">
                {live.count}/{live.cap}{live.resetsInSec != null ? ` · ${live.resetsInSec}s` : ''}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-muted/50"
              role="meter"
              aria-label={`${svc.name} calls this minute`}
              aria-valuemin={0}
              aria-valuemax={live.cap}
              aria-valuenow={live.count}
            >
              <div
                className={cn('h-full rounded-full transition-[width]', livePct >= 100 ? 'bg-destructive' : livePct >= 75 ? 'bg-chart-4' : 'bg-primary')}
                style={{ width: `${livePct}%` }}
              />
            </div>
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
