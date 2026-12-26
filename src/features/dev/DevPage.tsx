import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, History, RefreshCw } from 'lucide-react';
import { LoadingPanel } from './LoadingPanel';
import { AppShell } from '@/components/layout/AppShell';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { CategoryBar } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { flushClientUsage, getSessionUsageSamples } from '@/integrations/supabase/api-usage-fetch';
import { useChoice } from '@/hooks/useChoice';
import { cn } from '@/lib/utils';
import {
  HEALTH_TONE,
  RANGE_MS,
  SERVICES,
  callBuckets,
  formatDuration,
  liveWindow,
  serviceForProvider,
  serviceStatus,
  summarise,
  topEndpoints,
  usageRowFromDay,
  type ServiceId,
  type TimeRange,
  type UsageDayRow,
  type UsageRow,
} from './api-status';
import { LogStreamPanel } from './LogStreamPanel';
import { HistoryOverview } from './HistoryOverview';
import { CallLogTable, SessionCallsTable } from './HistoryCallTables';
import { ServiceCard, type ServiceCardProps } from './ServiceCard';
import { TrafficChartSection } from './TrafficChartSection';
import { bucketLabel, bucketSpan, type ChartPoint, type InlineRange } from './usage-chart';
import { BASE_USAGE_COLUMNS, fetchErrorLogRows, fetchRecentLogRows } from './usage-log';

/** Newest rows read per API for its current status. Enough to cover a burst, small enough to poll. */
const STATUS_ROWS = 50;
const HISTORY_ROW_LIMIT = 5000;

const TONE_ORDER = {
  problem: 0,
  warning: 1,
  good: 2,
  neutral: 3,
} as const;

type HistoryTab = 'overview' | 'log' | 'session';
type StatusFilter = 'all' | 'attention' | 'healthy' | 'idle';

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

  const recentLogQuery = useQuery({
    queryKey: ['dev', 'recent-log'],
    enabled: isAdmin,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: fetchRecentLogRows,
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

  const recentLogRows = useMemo(() => recentLogQuery.data ?? [], [recentLogQuery.data]);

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
        <TrafficChartSection
          inlineRange={inlineRange}
          setInlineRange={setInlineRange}
          inlineTrafficQuery={inlineTrafficQuery}
          inlineSummary={inlineSummary}
          inlineChartPoints={inlineChartPoints}
        />

        {/* Full-width Expandable Logs & Debugger */}
        <LogStreamPanel
          errorRows={errorLogRows}
          recentRows={recentLogRows}
          sessionSamples={sessionSamples}
          selectedService={logServiceFilter}
          onSelectService={setLogServiceFilter}
          errorsQuery={errorLogQuery}
          recentQuery={recentLogQuery}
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
              <HistoryOverview
                historySummary={historySummary}
                historyQuery={historyQuery}
                historyRange={historyRange}
                chartPoints={chartPoints}
                historyEndpoints={historyEndpoints}
                nowMs={nowMs}
              />
            )}

            {historyTab === 'log' && !historyQuery.isError && (
              <CallLogTable historyRows={historyRows} historyQuery={historyQuery} historyTimeoutMs={historyTimeoutMs} />
            )}

            {historyTab === 'session' && <SessionCallsTable sessionSamples={sessionSamples} />}
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
