import { useMemo, useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { PillSwitch } from '@/features/finance/components/PillSwitch';
import { formatDate, formatRelativeTime } from '@/lib/format-date';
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
import { Empty, LicenceChip, LoadingRows, NewsSection, ShowMore } from './NewsParts';
import { RunItYourself } from './RunItYourself';
import { useNewsData, type HeadlineRow, type NewsSourceRow } from './useNewsData';

const NEW_MODEL_DAYS = 30;
const PAGE = { models: 8, headlines: 12, leaderboard: 15 } as const;

/** Hover tints only where a fine pointer can hover, so a tap never leaves one stuck. */
const HOVER_ROW = '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/50';

function NewModels({ models, arenaByKey, loading }: {
  models: readonly AiModelRow[];
  arenaByKey: Map<string, ArenaScoreRow>;
  loading: boolean;
}) {
  const [shown, setShown] = useState<number>(PAGE.models);
  const recent = useMemo(() => {
    const since = Date.now() - NEW_MODEL_DAYS * 86_400_000;
    return models.filter((m) => m.listed_at && Date.parse(m.listed_at) >= since);
  }, [models]);

  return (
    <NewsSection
      id="news-new-models"
      title="NEW MODELS"
      caption={`Added to OpenRouter in the last ${NEW_MODEL_DAYS} days, with price per million tokens (input / output).`}
    >
      {loading ? <LoadingRows /> : recent.length === 0 ? <Empty>No new models in the last {NEW_MODEL_DAYS} days.</Empty> : (
        <>
          <ul className="divide-y divide-border/40">
            {recent.slice(0, shown).map((model) => {
              const kind = licenceKind(model.is_open_weight, model.license);
              const score = arenaByKey.get(modelKey(model.name));
              const size = modelSize(model.name, model.parameters_b);
              return (
                <li key={model.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 grow basis-48 space-y-2">
                    <div>
                      <p className="break-words text-sm font-medium leading-snug">{model.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {model.author} · listed <time dateTime={model.listed_at ?? undefined}>{formatRelativeTime(model.listed_at)}</time>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <LicenceChip kind={kind} licence={model.license} />
                      {size.totalB !== null && kind !== 'closed' && (
                        <span className="inline-flex min-h-5 items-center rounded-full bg-muted/50 px-2 font-mono text-xs">
                          {formatBillions(size.totalB)}{size.activeB !== null && size.activeB < size.totalB && ` · ${formatBillions(size.activeB)} active`}
                        </span>
                      )}
                      <span className="inline-flex min-h-5 items-center rounded-full bg-muted/50 px-2 font-mono text-xs">
                        {formatContext(model.context_length)} context
                      </span>
                    </div>
                  </div>
                  <dl className="grid shrink-0 grid-cols-[auto_auto] gap-x-3 gap-y-1 text-right font-mono text-xs tabular-nums">
                    <dt className="text-muted-foreground">Price</dt>
                    <dd>{formatPerMillion(model.input_usd_per_mtok)} / {formatPerMillion(model.output_usd_per_mtok)}</dd>
                    <dt className="text-muted-foreground">Arena</dt>
                    <dd>{score ? Math.round(score.rating) : 'Not rated yet'}</dd>
                  </dl>
                </li>
              );
            })}
          </ul>
          <ShowMore shown={shown} total={recent.length} noun="models" onMore={() => setShown((n) => n + PAGE.models)} />
        </>
      )}
    </NewsSection>
  );
}

function Headlines({ items, sources, loading }: {
  items: readonly HeadlineRow[];
  sources: readonly NewsSourceRow[];
  loading: boolean;
}) {
  const [shown, setShown] = useState<number>(PAGE.headlines);
  const sourceName = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources]);

  return (
    <NewsSection
      id="news-headlines"
      title="HEADLINES"
      caption={sources.length ? `Latest from ${sources.length} sources.` : undefined}
      info={sources.length ? <p>{sources.map((s) => s.name).join(', ')}. Checked every two hours.</p> : undefined}
    >
      {loading ? <LoadingRows rows={6} /> : items.length === 0 ? <Empty>No headlines yet.</Empty> : (
        <>
          <ul className="-mx-2 space-y-1">
            {items.slice(0, shown).map((item) => {
              const href = safeHref(item.url);
              const body = (
                <>
                  <span className="block break-words text-sm font-medium leading-snug">{item.title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {sourceName.get(item.source_id) ?? item.source_id}
                    {item.published_at && <> · <time dateTime={item.published_at}>{formatRelativeTime(item.published_at)}</time></>}
                  </span>
                  {item.summary && <span className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">{item.summary}</span>}
                </>
              );
              return (
                <li key={item.id}>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        'block rounded-lg px-2 py-2 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        HOVER_ROW,
                      )}
                    >
                      {body}
                    </a>
                  ) : <div className="px-2 py-2">{body}</div>}
                </li>
              );
            })}
          </ul>
          <ShowMore shown={shown} total={items.length} noun="headlines" onMore={() => setShown((n) => n + PAGE.headlines)} />
        </>
      )}
    </NewsSection>
  );
}

type LicenceFilter = 'all' | 'open' | 'closed';
const LICENCE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'closed', label: 'Closed' },
] as const;

type LeaderboardView = 'overview' | BenchmarkId;
const BENCHMARK_VIEWS = [
  { key: 'overview', label: 'Overview' },
  { key: 'text', label: 'Text' },
  { key: 'webdev', label: 'Code' },
  { key: 'vision', label: 'Vision' },
  { key: 'eci', label: 'ECI' },
] as const;

function Leaderboard({ benchmarks, models, loading }: {
  benchmarks: Record<BenchmarkId, readonly ArenaScoreRow[]>;
  models: readonly AiModelRow[];
  loading: boolean;
}) {
  const [view, setView] = useState<LeaderboardView>('overview');
  const [sortBy, setSortBy] = useState<BenchmarkId>('text');
  const [filter, setFilter] = useState<LicenceFilter>('all');
  const [shown, setShown] = useState<number>(PAGE.leaderboard);
  const priced = useMemo(() => catalogueByKey(models), [models]);

  const unified = useMemo(
    () => unifiedBenchmarkRows(benchmarks, sortBy).filter((row) => filter === 'all' || (filter === 'open') === row.isOpen),
    [benchmarks, sortBy, filter],
  );
  const activeRows = useMemo(
    () => (view === 'overview' ? [] : benchmarks[view].filter((row) => filter === 'all' || (filter === 'open') === arenaIsOpen(row))),
    [benchmarks, view, filter],
  );

  const meta = view === 'overview' ? null : BENCHMARK_META[view];
  const published = view === 'overview' ? null : benchmarks[view].find((row) => row.published_on)?.published_on ?? null;
  const caption = view === 'overview'
    ? 'Four public benchmarks side by side: LMArena Text, Code, Vision, and Epoch Capabilities Index.'
    : published
      ? `${meta?.title}, ${view === 'eci' ? 'latest model' : 'published'} ${formatDate(published)}.`
      : `${meta?.title}.`;
  const totalCount = view === 'overview' ? unified.length : activeRows.length;

  return (
    <NewsSection
      id="news-leaderboard"
      title="LEADERBOARD"
      caption={caption}
      info={
        <div className="space-y-2">
          <p>
            <strong>LMArena</strong> (Text, Code, Vision) ranks models by blind head-to-head human votes, with
            answer length and formatting controlled for on Text and Vision.
          </p>
          <p>
            <strong>Epoch ECI</strong> combines 57 objective benchmarks (reasoning, coding, maths, science) into one
            index from Epoch AI (CC BY 4.0). ± is the 95% interval. Price comes from OpenRouter where the same model
            is listed there.
          </p>
        </div>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <PillSwitch
            label="Benchmark"
            options={BENCHMARK_VIEWS}
            value={view}
            onChange={(value) => { setView(value); setShown(PAGE.leaderboard); }}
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
      {loading ? <LoadingRows rows={6} /> : totalCount === 0 ? <Empty>No ranked models yet.</Empty> : (
        <>
          <div className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" role="region" aria-label="Leaderboard table" tabIndex={0}>
            {view === 'overview' ? (
              <table className="w-full min-w-[46rem] text-sm">
                <caption className="sr-only">Models compared across LMArena Text, Code, Vision and Epoch ECI, with licence and price per million tokens</caption>
                <thead>
                  <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">#</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Model</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Licence</th>
                    {BENCHMARK_IDS.map((id) => {
                      const active = sortBy === id;
                      return (
                        <th
                          key={id}
                          scope="col"
                          aria-sort={active ? 'descending' : 'none'}
                          className="py-1 pr-3 text-right font-medium"
                        >
                          <button
                            type="button"
                            onClick={() => { setSortBy(id); setShown(PAGE.leaderboard); }}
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
                                  ? sortBy === id ? 'font-medium text-foreground' : 'text-foreground'
                                  : 'text-muted-foreground',
                              )}
                            >
                              {score ? formatBenchmarkScore(score.rating, id) : '—'}
                            </td>
                          );
                        })}
                        <td className="whitespace-nowrap py-2 text-right font-mono tabular-nums">
                          {model ? `${formatPerMillion(model.input_usd_per_mtok)} / ${formatPerMillion(model.output_usd_per_mtok)}` : <span className="text-muted-foreground">Not on OpenRouter</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full min-w-[40rem] text-sm">
                <caption className="sr-only">Models ranked by {meta?.title}, with licence and price per million tokens</caption>
                <thead>
                  <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Rank</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Model</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Licence</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Score</th>
                    {meta?.hasVotes && <th scope="col" className="py-2 pr-3 text-right font-medium">Votes</th>}
                    <th scope="col" className="py-2 text-right font-medium">Price in / out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {activeRows.slice(0, shown).map((row) => {
                    const model = priced.get(modelKey(row.model_name));
                    const open = arenaIsOpen(row);
                    const kind = licenceKind(open, open ? row.license : null);
                    const spread = row.rating_lower !== null && row.rating_upper !== null
                      ? (row.rating_upper - row.rating_lower) / 2
                      : null;
                    const formattedSpread = spread !== null
                      ? meta?.decimals === 1 ? spread.toFixed(1) : String(Math.round(spread))
                      : null;
                    return (
                      <tr key={row.model_name} className="align-top">
                        <td className="py-2 pr-3 font-mono tabular-nums text-muted-foreground">{row.rank ?? '—'}</td>
                        <td className="py-2 pr-3">
                          <span className="block break-words font-medium leading-snug">{row.model_name}</span>
                          {row.organization && <span className="text-xs capitalize text-muted-foreground">{row.organization}</span>}
                        </td>
                        <td className="py-2 pr-3"><LicenceChip kind={kind} licence={open ? row.license : null} /></td>
                        <td className="whitespace-nowrap py-2 pr-3 text-right font-mono tabular-nums">
                          {formatBenchmarkScore(row.rating, view)}
                          {formattedSpread !== null && <span className="text-xs text-muted-foreground"> ±{formattedSpread}</span>}
                        </td>
                        {meta?.hasVotes && (
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-muted-foreground">
                            {row.votes !== null ? row.votes.toLocaleString('en-GB') : '—'}
                          </td>
                        )}
                        <td className="whitespace-nowrap py-2 text-right font-mono tabular-nums">
                          {model ? `${formatPerMillion(model.input_usd_per_mtok)} / ${formatPerMillion(model.output_usd_per_mtok)}` : <span className="text-muted-foreground">Not on OpenRouter</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <ShowMore shown={shown} total={totalCount} noun="models" onMore={() => setShown((n) => n + PAGE.leaderboard)} />
        </>
      )}
    </NewsSection>
  );
}

export default function NewsPage() {
  const { headlines, sources, models, benchmarks, benchmarksPending, benchmarksError, inventory } = useNewsData();
  const modelRows = useMemo(() => models.data ?? [], [models.data]);
  const arenaByKey = useMemo(() => bestArenaByKey(benchmarks.text), [benchmarks.text]);
  const syncedAt = useMemo(
    () => modelRows.reduce<string | null>((latest, m) => (!latest || m.updated_at > latest ? m.updated_at : latest), null),
    [modelRows],
  );
  const failed = [headlines, sources, models].some((q) => q.isError) || benchmarksError;

  return (
    <AppShell title="News" subtitle="AI models, benchmarks and headlines">
      <div className="space-y-4 sm:space-y-6">
        <p className="text-sm text-muted-foreground">
          New models, how they rank and what they cost, and which open ones your own machines can run.
          {syncedAt && <> Synced <time dateTime={syncedAt}>{formatRelativeTime(syncedAt)}</time>.</>}
        </p>
        {failed && <Empty>Some of this page could not load. It will try again shortly.</Empty>}
        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
          <NewModels models={modelRows} arenaByKey={arenaByKey} loading={models.isPending} />
          <Headlines items={headlines.data ?? []} sources={sources.data ?? []} loading={headlines.isPending} />
        </div>
        <Leaderboard benchmarks={benchmarks} models={modelRows} loading={benchmarksPending} />
        <RunItYourself
          models={modelRows}
          arenaByKey={arenaByKey}
          devices={inventory.data ?? []}
          loading={models.isPending || inventory.isPending}
        />
      </div>
    </AppShell>
  );
}
