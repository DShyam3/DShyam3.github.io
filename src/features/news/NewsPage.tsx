import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, SlidersHorizontal } from '@/components/ui/icons';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { useAuth } from '@/contexts/AuthContext';
import { useChoice, useSearchText, useShown } from '@/hooks/useChoice';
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
import { askedShow, isOpen, toggleFold, type Fold } from './folds';
import { Empty, LicenceChip, LoadFailed, LoadingRows, NewsSection, NoteFailed, ShowMore, type SectionFold } from './NewsParts';
import { FOLLOWED } from './follow';
import { FollowSite } from './FollowSite';
import { RunItYourself } from './RunItYourself';
import { SaveHeadline } from './SaveHeadline';
import { hasWords, SEARCH_MAX_LENGTH, searchWords } from './search';
import { oldestSync } from './sync-status';
import { headlineSearchQuery, useNewsData, type HeadlineRow, type NewsSourceRow } from './useNewsData';

const NEW_MODEL_DAYS = 30;
/** A remembered source can sit past the edge of the phone's row. */
const intoView = (button: HTMLElement | null) => {
  const row = button?.parentElement;
  if (!button || !row) return;
  const [at, edge] = [button.getBoundingClientRect(), row.getBoundingClientRect()];
  if (at.right > edge.right || at.left < edge.left) row.scrollLeft += at.left - edge.left - 16;
};

const PAGE = { models: 6, headlines: 5, leaderboard: 15 } as const;

/** Hover tints only where a fine pointer can hover, so a tap never leaves one stuck. */
const HOVER_CARD = '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/50';
/** The newest story, on the app's own colour with its words in paper. */
const LEAD = 'bg-[hsl(var(--section-ink))] text-card [--muted-foreground:var(--card)]';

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

function Leaderboard({ benchmarks, models, pending, failed, fold }: {
  benchmarks: Record<BenchmarkId, readonly ArenaScoreRow[]>;
  models: readonly AiModelRow[];
  pending: Record<BenchmarkId, boolean>;
  failed: Record<BenchmarkId, boolean>;
  fold: SectionFold;
}) {
  // A board with no scores is no choice; one still loading or failed stays, so its state can be read.
  const boards = BENCHMARK_OPTIONS.filter(({ key }) => pending[key] || failed[key] || benchmarks[key].length > 0);
  const boardIds = boards.map((option) => option.key);
  const [mode, setMode] = useChoice<LeaderboardMode>('scores', LEADERBOARD_MODES.map((option) => option.key), 'bars');
  const [benchmark, setBenchmark] = useChoice<BenchmarkId>('benchmark', boardIds, boardIds[0] ?? 'text');
  const [filter, setFilter] = useChoice<LicenceFilter>('licence', LICENCE_FILTERS.map((option) => option.key), 'all');
  const [shown, setShown] = useShown('ranked', PAGE.leaderboard);
  const priced = useMemo(() => catalogueByKey(models), [models]);
  const leaderBoard = boardIds[0] ?? 'text';
  const leader = useMemo(
    () => Array.from(bestArenaByKey(benchmarks[leaderBoard]).values()).sort((a, b) => b.rating - a.rating)[0],
    [benchmarks, leaderBoard],
  );
  const filtersSet = Number(mode !== 'bars') + Number(filter !== 'all');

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
      title="Leaderboard"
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
      fold={fold}
      note={leader ? `${leader.model_name} · ${formatBenchmarkScore(leader.rating, leaderBoard)}`
        : pending[leaderBoard] ? undefined
        : failed[leaderBoard] ? <NoteFailed what="the scores" /> : 'No rankings yet'}
      actions={
        <div className="flex items-center justify-between gap-2">
          {boards.length > 1 ? (
            <PillSwitch
              label="Benchmark"
              options={boards}
              value={benchmark}
              onChange={(value) => { setBenchmark(value); setShown(PAGE.leaderboard); }}
              className="min-w-0 [&_button]:px-1 sm:[&_button]:px-4"
            />
          ) : <span />}
          <ResponsivePopover
            title="Filters"
            trigger={
              <Button variant="outline" className="min-w-11 shrink-0 px-3" aria-label={filtersSet ? `Filters, ${filtersSet} set` : 'Filters'}>
                <SlidersHorizontal aria-hidden="true" />
                <span className="hidden sm:inline">Filters</span>
                {filtersSet > 0 && <span className="font-mono tabular-nums">{filtersSet}</span>}
              </Button>
            }
          >
            <PillSwitch
              label="Chart view"
              options={LEADERBOARD_MODES}
              value={mode}
              onChange={(value) => { setMode(value); setShown(PAGE.leaderboard); }}
            />
            <PillSwitch
              label="Licence"
              options={LICENCE_FILTERS}
              value={filter}
              onChange={(value) => { setFilter(value); setShown(PAGE.leaderboard); }}
            />
          </ResponsivePopover>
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
                  {boardIds.map((id) => {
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
                      {boardIds.map((id) => {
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

function HeadlineItem({ item, source }: { item: HeadlineRow; source: string }) {
  const { isAdmin } = useAuth();
  const href = safeHref(item.url);
  const cardBody = (
    <div className="flex h-full flex-col justify-between gap-4">
      <span className="line-clamp-3 break-words text-sm font-medium leading-snug text-foreground">
        {item.title}
      </span>
      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">{source}</span>
        <span className="flex shrink-0 items-center gap-1 font-mono tabular-nums">
          {item.published_at && <time dateTime={item.published_at}>{formatRelativeTime(item.published_at)}</time>}
          {href && <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
        </span>
      </span>
    </div>
  );
  return (
    <li className="flex min-w-0 items-start rounded-xl bg-well">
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
      {isAdmin && href && <SaveHeadline headline={item} source={source} />}
    </li>
  );
}

function Headlines({ items, sources, syncedAt, loading, failed }: {
  items: readonly HeadlineRow[];
  sources: readonly NewsSourceRow[];
  /** Said quietly while every source is on schedule; a late one is named above the page. */
  syncedAt: string | null;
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
      title="Headlines"
      info={sources.length ? <p>Checked every hour across {sources.map((s) => s.name).join(', ')}.</p> : undefined}
      caption={syncedAt && <>Synced <time dateTime={syncedAt}>{formatRelativeTime(syncedAt)}</time></>}
      actions={isAdmin && <FollowSite sources={sources} />}
    >
      {loading ? <LoadingRows rows={5} /> : items.length === 0 ? (failed ? <LoadFailed what="the headlines" /> : <Empty>No headlines yet.</Empty>) : (
        <div className="space-y-4">
          {topSources.length > 1 && (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label="Filter headlines by source">
              <button
                type="button"
                aria-pressed={sourceFilter === 'all'}
                onClick={() => { setSourceFilter('all'); setShown(PAGE.headlines); }}
                className={cn(
                  'inline-flex min-h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
                  sourceFilter === 'all'
                    ? 'border-ribbon bg-ribbon text-ribbon-foreground'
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
                    ref={active ? intoView : undefined}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setSourceFilter(src.id); setShown(PAGE.headlines); }}
                    className={cn(
                      'inline-flex min-h-8 shrink-0 items-center text-left sm:shrink rounded-full border px-3 text-xs font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
                      active
                        ? 'border-ribbon bg-ribbon text-ribbon-foreground'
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
                  <span className="inline-flex min-h-5 items-center rounded-full bg-card px-2 font-medium text-foreground">
                    {sourceName.get(lead.source_id) ?? lead.source_id}
                  </span>
                  <span className="flex items-center gap-1 font-mono tabular-nums">
                    {lead.published_at && <time dateTime={lead.published_at}>{formatRelativeTime(lead.published_at)}</time>}
                    {href && <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </span>
                </div>
                <p className="break-words text-lg font-semibold leading-snug sm:text-2xl">{lead.title}</p>
                {lead.summary && (
                  <p className="line-clamp-2 break-words text-xs leading-relaxed text-muted-foreground">{lead.summary}</p>
                )}
              </div>
            );
            return href ? (
              <div className={cn('flex items-start rounded-xl', LEAD)}>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'block min-w-0 flex-1 rounded-xl p-4 underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-card',
                    '[@media(hover:hover)_and_(pointer:fine)]:hover:underline',
                  )}
                >
                  {leadBody}
                </a>
                {isAdmin && <SaveHeadline headline={lead} source={sourceName.get(lead.source_id) ?? lead.source_id} />}
              </div>
            ) : (
              <div className={cn('rounded-xl p-4', LEAD)}>{leadBody}</div>
            );
          })()}

          {rest.length > 0 && (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {rest.map((item) => (
                <HeadlineItem key={item.id} item={item} source={sourceName.get(item.source_id) ?? item.source_id} />
              ))}
            </ul>
          )}

          <ShowMore shown={shown} total={filtered.length} noun="headlines" onMore={() => setShown(shown + PAGE.headlines)} />
        </div>
      )}
    </NewsSection>
  );
}

function ModelRow({ model, arenaByKey }: { model: AiModelRow; arenaByKey: Map<string, ArenaScoreRow> }) {
  const kind = licenceKind(model.is_open_weight, model.license);
  const score = arenaByKey.get(modelKey(model.name));
  const size = modelSize(model);
  return (
    <li className="space-y-2 rounded-xl bg-well p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold leading-snug text-foreground">{model.name}</p>
          <p className="break-words text-xs text-muted-foreground">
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
}

function NewModels({ recent, arenaByKey, loading, failed, fold }: {
  recent: readonly AiModelRow[];
  arenaByKey: Map<string, ArenaScoreRow>;
  loading: boolean;
  failed: boolean;
  fold: SectionFold;
}) {
  const [shown, setShown] = useShown('catalogue', PAGE.models);
  const thisWeek = recent.filter((model) => Date.parse(model.listed_at ?? '') >= Date.now() - 7 * 86_400_000).length;

  return (
    <NewsSection
      id="news-new-models"
      title="New releases"
      fold={fold}
      note={loading ? undefined : failed && recent.length === 0 ? <NoteFailed what="the models" /> : thisWeek ? `${thisWeek} this week` : 'None this week'}
      info={<p>Models added to OpenRouter in the last {NEW_MODEL_DAYS} days, with price per million tokens (input / output).</p>}
    >
      {loading ? <LoadingRows rows={5} /> : recent.length === 0 ? (failed ? <LoadFailed what="the models" /> : <Empty>No new models in the last {NEW_MODEL_DAYS} days.</Empty>) : (
        <div className="space-y-4">
          <ul className="space-y-4">
            {recent.slice(0, shown).map((model) => <ModelRow key={model.id} model={model} arenaByKey={arenaByKey} />)}
          </ul>
          <ShowMore shown={shown} total={recent.length} noun="models" onMore={() => setShown(shown + PAGE.models)} />
        </div>
      )}
    </NewsSection>
  );
}

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** What stands in for the sections while there are words in the search box. */
function SearchResults({ text, words, sources, models, arenaByKey, modelsPending, modelsFailed, shown, onShow }: {
  text: string;
  words: readonly string[];
  sources: readonly NewsSourceRow[];
  models: readonly AiModelRow[];
  arenaByKey: Map<string, ArenaScoreRow>;
  modelsPending: boolean;
  modelsFailed: boolean;
  shown: number;
  onShow: (next: number) => void;
}) {
  // The address follows the typing after a pause, so asking for its words is the debounce.
  const asked = searchWords(new URLSearchParams(useLocation().search).get('q') ?? '');
  const search = useQuery(headlineSearchQuery(asked));
  const sourceName = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources]);
  const found = models.filter((model) => hasWords(`${model.name} ${model.author}`, words));
  const headlines = search.data?.rows ?? [];
  const failed = search.isError && !search.data;
  const newest = search.data?.full && `Newest ${headlines.length}`;
  // Until the answer is for these words, neither a count nor "nothing" can be said.
  const settled = asked.join(' ') === words.join(' ') && !search.isPending && !search.isPlaceholderData && !modelsPending;
  const nothing = settled && !failed && !modelsFailed && !headlines.length && !found.length;
  const summary = !settled ? ''
    : nothing ? `Nothing found for “${text.trim()}”`
    : [
      failed ? 'Could not load the headlines' : headlines.length > 0 && (newest ? `${newest} headlines` : counted(headlines.length, 'headline')),
      modelsFailed ? 'Could not load the models' : found.length > 0 && counted(found.length, 'model'),
    ].filter(Boolean).join(', ');

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* One live region: read out once, and seen only when it is the whole answer. */}
      <p role="status" className={nothing ? 'break-words rounded-lg bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground' : 'sr-only'}>{summary}</p>
      {failed ? (
        <div className="space-y-2 text-center">
          <LoadFailed what="the headlines" />
          <Button variant="outline" onClick={() => void search.refetch()}>Try again</Button>
        </div>
      ) : !search.data ? <LoadingRows rows={3} /> : headlines.length > 0 && (
        <NewsSection id="news-found-headlines" title="Headlines" caption={newest || counted(headlines.length, 'headline')}>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {headlines.map((item) => (
              <HeadlineItem key={item.id} item={item} source={sourceName.get(item.source_id) ?? item.source_id} />
            ))}
          </ul>
        </NewsSection>
      )}
      {modelsFailed ? <LoadFailed what="the models" /> : found.length > 0 && (
        <NewsSection id="news-found-models" title="Models" caption={counted(found.length, 'model')}>
          <ul className="space-y-4">
            {found.slice(0, shown).map((model) => <ModelRow key={model.id} model={model} arenaByKey={arenaByKey} />)}
          </ul>
          <ShowMore shown={shown} total={found.length} noun="models" onMore={() => onShow(shown + PAGE.models)} />
        </NewsSection>
      )}
    </div>
  );
}

export default function NewsPage() {
  const {
    headlines, headlinesPending, headlinesFailed, sources, models, syncStatus, benchmarks, benchmarksPending, benchmarksFailed, inventory, failed, retrying, retry,
  } = useNewsData();
  const modelRows = useMemo(() => models.data ?? [], [models.data]);
  const arenaByKey = useMemo(() => bestArenaByKey(benchmarks.text), [benchmarks.text]);

  const recentModels = useMemo(() => {
    const since = Date.now() - NEW_MODEL_DAYS * 86_400_000;
    return modelRows.filter((m) => m.listed_at && Date.parse(m.listed_at) >= since);
  }, [modelRows]);

  const synced = useMemo(() => oldestSync(syncStatus.data ?? [], sources.data ?? []), [syncStatus.data, sources.data]);

  const [shown, setShown] = useChoice<string>('show', /^[a-z,]+$/, '');
  const { hash } = useLocation();
  // A link or an old address that reaches into a folded part opens it.
  useEffect(() => {
    const next = askedShow(window.location.search, hash);
    if (next) setShown(next);
  }, [hash, setShown]);
  const foldOf = (key: Fold): SectionFold => ({ open: isOpen(shown, key), onToggle: () => setShown(toggleFold(shown, key)) });

  // A failed refresh still has the rows from last time; only a read with none is missing.
  const noModels = models.isError && !models.data;
  const noDevices = inventory.isError && !inventory.data;

  const [text, setText] = useSearchText();
  const [foundShown, setFoundShown] = useShown('found', PAGE.models);
  const words = searchWords(text);
  const search = (next: string) => {
    setText(next);
    setFoundShown(PAGE.models);
  };

  return (
    <AppShell title="News" subtitle="AI models, benchmarks and headlines">
      <div className="space-y-4 py-4 sm:space-y-6 sm:py-6">
        <Input
          type="search"
          name="q"
          autoComplete="off"
          aria-label="Search news"
          placeholder="Search"
          maxLength={SEARCH_MAX_LENGTH}
          className="min-h-11 sm:max-w-xs"
          value={text}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && search('')}
        />

        {failed.length > 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <p className="min-w-0 grow basis-48">Could not load: {failed.join(', ')}.</p>
            <Button variant="outline" size="sm" aria-disabled={retrying} onClick={retrying ? undefined : retry}>{retrying ? 'Trying…' : 'Try again'}</Button>
          </div>
        )}

        {synced?.staleLabel && (
          <p role="status" className="rounded-lg bg-muted/30 px-4 py-3 text-sm text-foreground">
            {synced.staleLabel}{' '}
            {synced.syncedAt ? <>last synced <time dateTime={synced.syncedAt}>{formatRelativeTime(synced.syncedAt)}</time></> : 'never synced'}
          </p>
        )}

        {words.length > 0 ? (
          <SearchResults
            text={text}
            words={words}
            sources={sources.data ?? []}
            models={modelRows}
            arenaByKey={arenaByKey}
            modelsPending={models.isPending}
            modelsFailed={noModels}
            shown={foundShown}
            onShow={setFoundShown}
          />
        ) : (
          <>
            <Headlines
              items={headlines}
              sources={sources.data ?? []}
              syncedAt={synced && !synced.staleLabel ? synced.syncedAt : null}
              loading={headlinesPending}
              failed={headlinesFailed}
            />

            <div className="space-y-4">
              <Leaderboard benchmarks={benchmarks} models={modelRows} pending={benchmarksPending} failed={benchmarksFailed} fold={foldOf('leaderboard')} />
              <NewModels recent={recentModels} arenaByKey={arenaByKey} loading={models.isPending} failed={models.isError} fold={foldOf('releases')} />
              <RunItYourself
                models={modelRows}
                arenaByKey={arenaByKey}
                devices={inventory.data ?? []}
                loading={models.isPending || inventory.isPending}
                failed={{ models: noModels, devices: noDevices }}
                fold={foldOf('run')}
              />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
