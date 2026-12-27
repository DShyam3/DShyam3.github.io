import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { CategoryBar } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { useAuth } from '@/contexts/AuthContext';
import { useChoice, useShown } from '@/hooks/useChoice';
import { formatRelativeTime } from '@/lib/format-date';
import { safeHref } from '@/lib/safe-url';
import { cn } from '@/lib/utils';
import {
  BENCHMARK_IDS,
  BENCHMARK_META,
  arenaIsOpen,
  bestArenaByKey,
  catalogueByKey,
  formatBenchmarkScore,
  formatBillions,
  formatContext,
  formatPerMillion,
  licenceKind,
  modelKey,
  modelSize,
  unifiedBenchmarkRows,
  type AiModelRow,
  type ArenaScoreRow,
  type BenchmarkId,
} from './ai-catalogue';
import { ScoreVsPriceChart, TopModelsChart } from './BenchmarkVisuals';
import { fitModel, parseMachine, type InventoryDevice, type Verdict } from './local-fit';
import { Empty, LicenceChip, LoadFailed, LoadingRows, NewsSection, ShowMore } from './NewsParts';
import { FOLLOWED } from './follow';
import { FollowSite } from './FollowSite';
import { RunItYourself } from './RunItYourself';
import { SaveHeadline } from './SaveHeadline';
import { oldestSync, type OldestSync } from './sync-status';
import { useNewsData, type HeadlineRow, type NewsSourceRow } from './useNewsData';

const NEW_MODEL_DAYS = 30;
const PAGE = { models: 6, headlines: 7, leaderboard: 15 } as const;
const RUNNABLE = new Set<Verdict>(['great', 'usable', 'fits']);

/** Hover tints only where a fine pointer can hover, so a tap never leaves one stuck. */
const HOVER_CARD = '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/50';

function OverviewStrip({
  topText,
  recentModels,
  allModels,
  devices,
  synced,
  failed,
  loading,
}: {
  topText: ArenaScoreRow | null;
  recentModels: readonly AiModelRow[];
  allModels: readonly AiModelRow[];
  devices: readonly InventoryDevice[];
  synced: OldestSync | null;
  failed: { scores: boolean; models: boolean; devices: boolean };
  loading: boolean;
}) {
  const openRecent = useMemo(() => recentModels.filter((m) => m.is_open_weight).length, [recentModels]);
  const closedRecent = recentModels.length - openRecent;

  const localStats = useMemo(() => {
    const machines = devices.map(parseMachine).filter((m): m is NonNullable<typeof m> => m !== null);
    if (machines.length === 0) return null;
    const seen = new Set<string>();
    let runnable = 0;
    for (const model of allModels) {
      if (!model.is_open_weight) continue;
      const { totalB, activeB } = modelSize(model);
      if (totalB === null) continue;
      const key = model.hugging_face_id?.toLowerCase() ?? modelKey(model.name);
      if (seen.has(key)) continue;
      seen.add(key);
      if (machines.some((machine) => RUNNABLE.has(fitModel(machine, totalB, activeB).verdict))) {
        runnable += 1;
      }
    }
    return { runnable, machineCount: machines.length };
  }, [allModels, devices]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-6" aria-hidden="true">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-6">
      <section
        aria-label="Top ranked model"
        data-palette="peach"
        className="ambient-card flex flex-col justify-between gap-4 rounded-2xl p-4 sm:p-6"
      >
        <div className="flex items-baseline justify-between gap-2">
          <DotMatrixText text="TOP TEXT MODEL" size="xs" />
          {topText && (
            <span className="shrink-0 font-mono text-2xl font-bold tabular-nums text-foreground">
              {formatBenchmarkScore(topText.rating, 'text')}
            </span>
          )}
        </div>
        {topText ? (
          <div className="space-y-1">
            <p className="truncate text-base font-semibold leading-snug text-foreground">{topText.model_name}</p>
            <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="capitalize">{topText.organization ?? 'LMArena Text'}</span>
              <span className="font-mono">{arenaIsOpen(topText) ? 'Open' : 'Closed'}</span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{failed.scores ? 'Could not load the scores.' : 'No rankings yet.'}</p>
        )}
      </section>

      <section
        aria-label="New models this month"
        className="flex flex-col justify-between gap-4 rounded-2xl bg-card shadow-card p-4 sm:p-6"
      >
        <div className="flex items-baseline justify-between gap-2">
          <DotMatrixText text={`NEW IN ${NEW_MODEL_DAYS}D`} size="xs" />
          <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {failed.models ? '—' : recentModels.length}
          </span>
        </div>
        <CategoryBar
          ariaLabel={`${openRecent} open weight and ${closedRecent} closed models added in the last ${NEW_MODEL_DAYS} days`}
          segments={[
            { label: 'Open', value: openRecent, color: 'hsl(var(--positive))' },
            { label: 'Closed', value: closedRecent, color: 'hsl(var(--peach))' },
          ]}
          valueFormatter={(v) => String(v)}
        />
      </section>

      <section
        aria-label="Local hardware readiness"
        className="flex flex-col justify-between gap-4 rounded-2xl bg-card shadow-card p-4 sm:p-6"
      >
        <div className="flex items-baseline justify-between gap-2">
          <DotMatrixText text="LOCAL READY" size="xs" />
          <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {failed.models ? '—' : localStats ? localStats.runnable : allModels.filter((m) => m.is_open_weight).length}
          </span>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {localStats
              ? `Open models fit on ${localStats.machineCount} ${localStats.machineCount === 1 ? 'machine' : 'machines'}`
              : failed.devices ? 'Open models tracked. Could not load Inventory' : 'Open models tracked'}
          </span>
          {synced && (
            <span className={cn('font-mono tabular-nums', synced.staleLabel && 'text-foreground')}>
              {!synced.syncedAt ? `${synced.staleLabel} never synced` : (
                <>
                  {synced.staleLabel ? `${synced.staleLabel} last synced` : 'Synced'}{' '}
                  <time dateTime={synced.syncedAt}>{formatRelativeTime(synced.syncedAt)}</time>
                </>
              )}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}

type LicenceFilter = 'all' | 'open' | 'closed';
const LICENCE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'closed', label: 'Closed' },
] as const;

type LeaderboardMode = 'bars' | 'value' | 'table';
const LEADERBOARD_MODES = [
  { key: 'bars', label: 'Top 10' },
  { key: 'value', label: 'Score vs Price' },
  { key: 'table', label: 'Table' },
] as const;

const BENCHMARK_OPTIONS = [
  { key: 'text', label: 'Text' },
  { key: 'webdev', label: 'Code' },
  { key: 'vision', label: 'Vision' },
  { key: 'eci', label: 'ECI' },
] as const;

function Leaderboard({ benchmarks, models, pending, failed }: {
  benchmarks: Record<BenchmarkId, readonly ArenaScoreRow[]>;
  models: readonly AiModelRow[];
  pending: Record<BenchmarkId, boolean>;
  failed: Record<BenchmarkId, boolean>;
}) {
  const [mode, setMode] = useChoice<LeaderboardMode>('scores', LEADERBOARD_MODES.map((option) => option.key), 'bars');
  const [benchmark, setBenchmark] = useChoice<BenchmarkId>('benchmark', BENCHMARK_OPTIONS.map((option) => option.key), 'text');
  const [filter, setFilter] = useChoice<LicenceFilter>('licence', LICENCE_FILTERS.map((option) => option.key), 'all');
  const [shown, setShown] = useShown('ranked', PAGE.leaderboard);
  const priced = useMemo(() => catalogueByKey(models), [models]);

  const filteredActive = useMemo(
    () => benchmarks[benchmark].filter((row) => filter === 'all' || (filter === 'open') === arenaIsOpen(row)),
    [benchmarks, benchmark, filter],
  );

  const unified = useMemo(
    () => unifiedBenchmarkRows(benchmarks, benchmark).filter((row) => filter === 'all' || (filter === 'open') === row.isOpen),
    [benchmarks, benchmark, filter],
  );

  return (
    <NewsSection
      id="news-leaderboard"
      title="LEADERBOARD"
      info={
        <div className="space-y-2">
          <p>
            <strong>LMArena</strong> (Text, Code, Vision) ranks models by blind head-to-head human votes.
          </p>
          <p>
            <strong>Epoch ECI</strong> combines 57 objective benchmarks into one index from Epoch AI (CC BY 4.0).
            Blended price uses a 3:1 input-to-output ratio from OpenRouter.
          </p>
        </div>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <PillSwitch
            label="Chart view"
            options={LEADERBOARD_MODES}
            value={mode}
            onChange={(value) => { setMode(value); setShown(PAGE.leaderboard); }}
          />
          <PillSwitch
            label="Benchmark"
            options={BENCHMARK_OPTIONS}
            value={benchmark}
            onChange={(value) => { setBenchmark(value); setShown(PAGE.leaderboard); }}
          />
          <PillSwitch
            label="Licence"
            options={LICENCE_FILTERS}
            value={filter}
            onChange={(value) => { setFilter(value); setShown(PAGE.leaderboard); }}
          />
        </div>
      }
    >
      {(mode === 'table' ? BENCHMARK_IDS.some((id) => pending[id]) : pending[benchmark]) ? <LoadingRows rows={6} /> : failed[benchmark] && (mode === 'table' ? unified : benchmarks[benchmark]).length === 0 ? (
        <LoadFailed what={`the ${BENCHMARK_META[benchmark].label} scores`} />
      ) : mode === 'bars' ? (
        <TopModelsChart rows={filteredActive} benchmark={benchmark} priced={priced} />
      ) : mode === 'value' ? (
        <ScoreVsPriceChart rows={filteredActive} benchmark={benchmark} priced={priced} />
      ) : unified.length === 0 ? (
        <Empty>No ranked models yet.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" role="region" aria-label="Leaderboard table" tabIndex={0}>
            <table className="w-full min-w-[46rem] text-sm">
              <caption className="sr-only">Models compared across LMArena Text, Code, Vision and Epoch ECI, with licence and price per million tokens</caption>
              <thead>
                <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">#</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Model</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Licence</th>
                  {BENCHMARK_IDS.map((id) => {
                    const active = benchmark === id;
                    return (
                      <th
                        key={id}
                        scope="col"
                        aria-sort={active ? 'descending' : 'none'}
                        className="py-1 pr-3 text-right font-medium"
                      >
                        <button
                          type="button"
                          onClick={() => { setBenchmark(id); setShown(PAGE.leaderboard); }}
                          className={cn(
                            'inline-flex min-h-8 items-center justify-end gap-1 rounded px-2 font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
                            active
                              ? 'text-foreground'
                              : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                          )}
                        >
                          {BENCHMARK_META[id].label}
                          {active && <span aria-hidden="true">↓</span>}
                        </button>
                      </th>
                    );
                  })}
                  <th scope="col" className="py-2 text-right font-medium">Price in / out</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {unified.slice(0, shown).map((row, index) => {
                  const model = priced.get(row.key);
                  const kind = licenceKind(row.isOpen, row.isOpen ? row.license : null);
                  return (
                    <tr key={row.key} className="align-top">
                      <td className="py-2 pr-3 font-mono tabular-nums text-muted-foreground">{index + 1}</td>
                      <td className="py-2 pr-3">
                        <span className="block break-words font-medium leading-snug">{row.modelName}</span>
                        {row.organization && <span className="text-xs capitalize text-muted-foreground">{row.organization}</span>}
                      </td>
                      <td className="py-2 pr-3"><LicenceChip kind={kind} licence={row.isOpen ? row.license : null} /></td>
                      {BENCHMARK_IDS.map((id) => {
                        const score = row.scores[id];
                        return (
                          <td
                            key={id}
                            className={cn(
                              'whitespace-nowrap py-2 pr-3 text-right font-mono tabular-nums',
                              score
                                ? benchmark === id ? 'font-semibold text-foreground' : 'text-foreground'
                                : 'text-muted-foreground',
                            )}
                          >
                            {score ? formatBenchmarkScore(score.rating, id) : '—'}
                          </td>
                        );
                      })}
                      <td className="whitespace-nowrap py-2 text-right font-mono tabular-nums">
                        {model ? `${formatPerMillion(model.input_usd_per_mtok)} / ${formatPerMillion(model.output_usd_per_mtok)}` : <span className="text-muted-foreground">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ShowMore shown={shown} total={unified.length} noun="models" onMore={() => setShown(shown + PAGE.leaderboard)} />
        </>
      )}
    </NewsSection>
  );
}

function Headlines({ items, sources, loading, failed }: {
  items: readonly HeadlineRow[];
  sources: readonly NewsSourceRow[];
  loading: boolean;
  failed: boolean;
}) {
  const { isAdmin } = useAuth();
  const [shown, setShown] = useShown('headlines', PAGE.headlines);
  const sourceName = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources]);

  const topSources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.source_id, (counts.get(item.source_id) ?? 0) + 1);
    }
    const followed = new Set(sources.filter((source) => source.topic === FOLLOWED).map((source) => source.id));
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      // A followed site keeps its button however little it posts.
      .filter(([id], place) => place < 5 || followed.has(id))
      .map(([id, count]) => ({ id, name: sourceName.get(id) ?? id, count }));
  }, [items, sources, sourceName]);
  const [sourceFilter, setSourceFilter] = useChoice<string>('source', topSources.map((source) => source.id), 'all');

  const filtered = useMemo(
    () => (sourceFilter === 'all' ? items : items.filter((item) => item.source_id === sourceFilter)),
    [items, sourceFilter],
  );

  const lead = filtered[0] ?? null;
  const rest = filtered.slice(1, shown);

  return (
    <NewsSection
      id="news-headlines"
      title="HEADLINES"
      info={sources.length ? <p>Checked every two hours across {sources.map((s) => s.name).join(', ')}.</p> : undefined}
      actions={isAdmin && <FollowSite sources={sources} />}
    >
      {loading ? <LoadingRows rows={5} /> : items.length === 0 ? (failed ? <LoadFailed what="the headlines" /> : <Empty>No headlines yet.</Empty>) : (
        <div className="space-y-4">
          {topSources.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter headlines by source">
              <button
                type="button"
                aria-pressed={sourceFilter === 'all'}
                onClick={() => { setSourceFilter('all'); setShown(PAGE.headlines); }}
                className={cn(
                  'inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
                  sourceFilter === 'all'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border/70 bg-card text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                )}
              >
                All ({items.length})
              </button>
              {topSources.map((src) => {
                const active = sourceFilter === src.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setSourceFilter(src.id); setShown(PAGE.headlines); }}
                    className={cn(
                      'inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/70 bg-card text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                    )}
                  >
                    {src.name}
                  </button>
                );
              })}
            </div>
          )}

          {lead && (() => {
            const href = safeHref(lead.url);
            const leadBody = (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex min-h-5 items-center rounded-full bg-primary/10 px-2 font-medium text-primary">
                    {sourceName.get(lead.source_id) ?? lead.source_id}
                  </span>
                  <span className="flex items-center gap-1 font-mono tabular-nums">
                    {lead.published_at && <time dateTime={lead.published_at}>{formatRelativeTime(lead.published_at)}</time>}
                    {href && <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </span>
                </div>
                <p className="break-words text-base font-semibold leading-snug text-foreground">{lead.title}</p>
                {lead.summary && (
                  <p className="line-clamp-2 break-words text-xs leading-relaxed text-muted-foreground">{lead.summary}</p>
                )}
              </div>
            );
            return href ? (
              <div className="flex items-start rounded-xl bg-well">
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'block min-w-0 flex-1 rounded-xl p-4 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    HOVER_CARD,
                  )}
                >
                  {leadBody}
                </a>
                {isAdmin && <SaveHeadline headline={lead} source={sourceName.get(lead.source_id) ?? lead.source_id} />}
              </div>
            ) : (
              <div className="rounded-xl bg-well p-4">{leadBody}</div>
            );
          })()}

          {rest.length > 0 && (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {rest.map((item) => {
                const href = safeHref(item.url);
                const cardBody = (
                  <div className="flex h-full flex-col justify-between gap-4">
                    <span className="line-clamp-3 break-words text-sm font-medium leading-snug text-foreground">
                      {item.title}
                    </span>
                    <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">{sourceName.get(item.source_id) ?? item.source_id}</span>
                      <span className="flex shrink-0 items-center gap-1 font-mono tabular-nums">
                        {item.published_at && <time dateTime={item.published_at}>{formatRelativeTime(item.published_at)}</time>}
                        {href && <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      </span>
                    </span>
                  </div>
                );
                return (
                  <li key={item.id} className="flex min-w-0 items-start rounded-xl bg-well">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          'block h-full min-w-0 flex-1 rounded-xl p-3 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          HOVER_CARD,
                        )}
                      >
                        {cardBody}
                      </a>
                    ) : (
                      <div className="h-full min-w-0 flex-1 p-3">{cardBody}</div>
                    )}
                    {isAdmin && href && <SaveHeadline headline={item} source={sourceName.get(item.source_id) ?? item.source_id} />}
                  </li>
                );
              })}
            </ul>
          )}

          <ShowMore shown={shown} total={filtered.length} noun="headlines" onMore={() => setShown(shown + PAGE.headlines)} />
        </div>
      )}
    </NewsSection>
  );
}

function NewModels({ recent, arenaByKey, loading, failed }: {
  recent: readonly AiModelRow[];
  arenaByKey: Map<string, ArenaScoreRow>;
  loading: boolean;
  failed: boolean;
}) {
  const [shown, setShown] = useShown('catalogue', PAGE.models);

  return (
    <NewsSection
      id="news-new-models"
      title="NEW RELEASES"
      info={<p>Models added to OpenRouter in the last {NEW_MODEL_DAYS} days, with price per million tokens (input / output).</p>}
    >
      {loading ? <LoadingRows rows={5} /> : recent.length === 0 ? (failed ? <LoadFailed what="the models" /> : <Empty>No new models in the last {NEW_MODEL_DAYS} days.</Empty>) : (
        <div className="space-y-4">
          <ul className="space-y-4">
            {recent.slice(0, shown).map((model) => {
              const kind = licenceKind(model.is_open_weight, model.license);
              const score = arenaByKey.get(modelKey(model.name));
              const size = modelSize(model);
              return (
                <li
                  key={model.id}
                  className="space-y-2 rounded-xl bg-well p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold leading-snug text-foreground">{model.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {model.author} · <time dateTime={model.listed_at ?? undefined}>{formatRelativeTime(model.listed_at)}</time>
                      </p>
                    </div>
                    {score && (
                      <span className="inline-flex min-h-5 shrink-0 items-center rounded-full bg-primary/10 px-2 font-mono text-xs font-semibold tabular-nums text-primary">
                        {Math.round(score.rating)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <LicenceChip kind={kind} licence={model.license} />
                    {size.totalB !== null && kind !== 'closed' && (
                      <span className="inline-flex min-h-5 items-center rounded-full bg-muted/60 px-2 font-mono text-xs tabular-nums">
                        {formatBillions(size.totalB)}
                      </span>
                    )}
                    <span className="inline-flex min-h-5 items-center rounded-full bg-muted/60 px-2 font-mono text-xs tabular-nums">
                      {formatContext(model.context_length)} ctx
                    </span>
                    <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
                      {model.input_usd_per_mtok === 0 && model.output_usd_per_mtok === 0
                        ? 'Free'
                        : `${formatPerMillion(model.input_usd_per_mtok)} / ${formatPerMillion(model.output_usd_per_mtok)}`}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <ShowMore shown={shown} total={recent.length} noun="models" onMore={() => setShown(shown + PAGE.models)} />
        </div>
      )}
    </NewsSection>
  );
}

export default function NewsPage() {
  const {
    headlines, headlinesPending, headlinesFailed, sources, models, syncStatus, benchmarks, benchmarksPending, benchmarksFailed, inventory, failed, retrying, retry,
  } = useNewsData();
  const modelRows = useMemo(() => models.data ?? [], [models.data]);
  const arenaByKey = useMemo(() => bestArenaByKey(benchmarks.text), [benchmarks.text]);

  const topText = useMemo(() => {
    const sorted = Array.from(arenaByKey.values()).sort((a, b) => b.rating - a.rating);
    return sorted[0] ?? null;
  }, [arenaByKey]);

  const recentModels = useMemo(() => {
    const since = Date.now() - NEW_MODEL_DAYS * 86_400_000;
    return modelRows.filter((m) => m.listed_at && Date.parse(m.listed_at) >= since);
  }, [modelRows]);

  const synced = useMemo(() => oldestSync(syncStatus.data ?? [], sources.data ?? []), [syncStatus.data, sources.data]);

  // A failed refresh still has the rows from last time; only a read with none is missing.
  const noModels = models.isError && !models.data;
  const noDevices = inventory.isError && !inventory.data;

  return (
    <AppShell title="News" subtitle="AI models, benchmarks and headlines">
      <div className="space-y-4 py-4 sm:space-y-6 sm:py-6">
        {failed.length > 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <p className="min-w-0 grow basis-48">Could not load: {failed.join(', ')}.</p>
            <Button variant="outline" size="sm" aria-disabled={retrying} onClick={retrying ? undefined : retry}>{retrying ? 'Trying…' : 'Try again'}</Button>
          </div>
        )}

        <OverviewStrip
          topText={topText}
          recentModels={recentModels}
          allModels={modelRows}
          devices={inventory.data ?? []}
          synced={synced}
          failed={{ scores: benchmarksFailed.text, models: noModels, devices: noDevices }}
          loading={models.isPending || benchmarksPending.text || inventory.isPending}
        />

        <Leaderboard benchmarks={benchmarks} models={modelRows} pending={benchmarksPending} failed={benchmarksFailed} />

        <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <Headlines items={headlines} sources={sources.data ?? []} loading={headlinesPending} failed={headlinesFailed} />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <NewModels recent={recentModels} arenaByKey={arenaByKey} loading={models.isPending} failed={models.isError} />
          </div>
        </div>

        <RunItYourself
          models={modelRows}
          arenaByKey={arenaByKey}
          devices={inventory.data ?? []}
          loading={models.isPending || inventory.isPending}
          failed={{ models: noModels, devices: noDevices }}
        />
      </div>
    </AppShell>
  );
}
