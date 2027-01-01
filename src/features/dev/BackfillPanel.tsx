import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { useBackfill } from './useDevHealth';
import { formatRelativeTime } from '@/lib/format-date';
import { Fold } from './Fold';
import { EpisodeRatingAudit } from './EpisodeRatingAudit';
import { isRunning, formatCount, percent, type coverageRows, type Snapshot } from './backfill';

const groups = [
  { title: 'Watchlist', path: '/watchlist', job: 'watchlist-cron-sync', unit: 'titles', fields: {
    imdb: 'IMDb ratings', episodes: 'IMDb · aired episodes', streaming: 'Direct streaming links',
    rt: 'Rotten Tomatoes', metascore: 'Metacritic', tmdb: 'TMDB ratings', trailers: 'Trailers', cast: 'Cast', posters: 'Posters',
  } },
  { title: 'Books', path: '/books', job: 'books-nightly-fill', unit: 'tasks', fields: {
    books_cover: 'Covers', books_description: 'Descriptions', books_pages: 'Page counts', books_isbn: 'ISBNs',
  } },
  { title: 'Finance', path: '/finance', job: 'merchant-logo-nightly', unit: 'logos', fields: {
    logos: 'Logos · indexed merchants', bank_history: 'Bank history · connections',
  } },
  { title: 'Links', path: '/links', job: 'links-daily-check', unit: 'links', fields: { links: 'Current URLs checked' } },
  { title: 'News', path: '/news', job: 'news-sync', unit: 'source groups', fields: {} },
];

function Trend({ points }: { points: Snapshot[] }) {
  const values = points.filter(p => p.total > 0);
  if (values.length < 2) return <span>History starts after two daily readings.</span>;
  const first = values[0];
  const last = values[values.length - 1];
  const start = Date.parse(first.day);
  const span = Date.parse(last.day) - start;
  const path = values.map((p, i) => {
    const gap = i === 0 || Date.parse(p.day) - Date.parse(values[i - 1].day) > 86_400_000;
    return (gap ? 'M' : 'L') + (Date.parse(p.day) - start) * 200 / span + ' ' + (36 - 32 * p.filled / p.total);
  }).join(' ');
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <svg className="h-10 w-48 max-w-full text-primary" aria-hidden="true" viewBox="0 0 200 40">
        <path d="M0 36 H200 M0 4 H200" stroke="currentColor" opacity=".2" />
        <path d={path} fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
      <span>{first.day} · {percent(first.filled, first.total)} → {last.day} · {percent(last.filled, last.total)}</span>
    </div>
  );
}

type Props = {
  query: ReturnType<typeof useBackfill>;
  metrics: ReturnType<typeof coverageRows>;
  now: number;
  stalled: number;
};

export function BackfillPanel({ query, metrics, now, stalled }: Props) {
  const [episodesOpen, setEpisodesOpen] = useState(false);
  const work = query.data?.work;
  const paused = metrics.get('streaming')?.budget === null;
  const running = groups.flatMap(group => {
    const run = query.data?.runs.find(r => r.job === group.job && isRunning(r, now));
    if (!run) return [];
    const name = group.job === 'merchant-logo-nightly' ? 'Logos' : group.title;
    return [name + (run.total ? ' ' + formatCount(run.done) + '/' + formatCount(run.total) : ' running')];
  });
  const summary = [...running, stalled && stalled + ' stalled', paused && 'Streaming paused',
    work?.episode_shared && formatCount(work.episode_shared) + ' episodes held'].filter(Boolean).join(' · ');
  return (
    <Fold id="dev-backfill" title="BACKFILLS" alert={query.isError || stalled > 0}
      note={query.isPending ? 'Checking…' : query.isError ? 'Could not load' : !query.data ? 'Not set up' : summary || 'Coverage and recent runs'}>
      {query.isPending ? <p role="status">Reading progress…</p> : query.isError ? (
        <p role="alert">Could not read progress. Try Refresh.</p>
      ) : !query.data ? <p>Apply the backfill migration to see progress.</p> : (
        <>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Coverage shows saved data. Outstanding counts first checks and retries. One lookup can fill several fields.
          </p>
          {groups.map(group => {
            const run = query.data.runs.find(r => r.job === group.job);
            const active = run && isRunning(run, now);
            return (
              <section key={group.job} className="min-w-0">
                <h3 className="flex flex-wrap items-center justify-between gap-x-4">
                  <Link className="inline-flex min-h-11 items-center rounded text-sm font-semibold underline underline-offset-4 focus-visible:outline-ring" to={group.path}>{group.title} ↗</Link>
                  {run && <span className="break-words font-mono text-xs font-normal tabular-nums text-muted-foreground">
                    {group.job === 'merchant-logo-nightly' && 'Logos · '}
                    {active ? 'Running' : run.finished_at ? 'Last run ' + formatRelativeTime(run.finished_at, now) : 'Interrupted'}
                    {run.total > 0 && ' · ' + formatCount(run.done) + '/' + formatCount(run.total) + ' ' + group.unit}
                    {run.filled > 0 && ' · ' + formatCount(run.filled) + ' filled'}
                    {active && run.total > 0 && run.done === run.total && ' · finishing'}
                    {run.failed > 0 && ' · ' + formatCount(run.failed) + ' failed'}
                  </span>}
                </h3>
                {work && group.job === 'books-nightly-fill' && (
                  <p className="text-sm tabular-nums text-muted-foreground">
                    {formatCount(work.books)} distinct books awaiting a first check · {formatCount(work.books_ready)} ready now
                  </p>
                )}
                {work && group.job === 'watchlist-cron-sync' && (
                  <p className="text-sm tabular-nums text-muted-foreground">
                    {formatCount(work.title_refresh)} unique titles due for a ratings refresh across IMDb, Rotten Tomatoes and Metacritic
                  </p>
                )}
                {group.job === 'news-sync' && <p className="text-xs text-muted-foreground">Ongoing feed. See Scheduled jobs for the next refresh.</p>}
                <div className="divide-y divide-border/50">
                  {Object.entries(group.fields).map(([id, name]) => {
                    const entry = metrics.get(id);
                    if (!entry) return null;
                    const { row, points, estimate, budget } = entry;
                    const { total, filled, checked, retry, refresh } = row;
                    return (
                      <details key={id} className="group/metric text-xs tabular-nums"
                        open={id === 'episodes' ? episodesOpen : undefined}
                        onToggle={id === 'episodes' ? event => setEpisodesOpen(event.currentTarget.open) : undefined}>
                        <summary className="min-h-11 cursor-pointer list-none space-y-2 rounded py-3 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                          <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <span className="text-sm font-medium">{name}</span>
                            <span className="font-mono font-semibold">{percent(filled, total)} <span aria-hidden="true" className="group-open/metric:hidden">+</span><span aria-hidden="true" className="hidden group-open/metric:inline">−</span></span>
                          </span>
                          <span className="block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <span className="block h-full rounded-full bg-primary" style={{ width: (total ? filled * 100 / total : 0) + '%' }} />
                          </span>
                          <span className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-muted-foreground">
                            <span>{total ? formatCount(filled) + ' of ' + formatCount(total) + ' · ' + formatCount(total - filled) + ' missing' : 'No eligible records'}</span>
                            {checked != null && checked > filled && <span>{formatCount(checked - filled)} checked without a result</span>}
                            {checked != null && total > 0 && <span>{formatCount(total - checked)} outstanding</span>}
                          </span>
                          {total > filled && <span className={estimate.stalled ? 'block text-destructive' : 'block text-muted-foreground'}>{estimate.label}</span>}
                          {id === 'episodes' && !!work?.episode_shared && <span className="block">First checks on hold for {formatCount(work.episode_shared)} episodes sharing an IMDb ID.</span>}
                        </summary>
                        <div className="space-y-2 pb-4 leading-relaxed text-muted-foreground">
                          {work && id === 'episodes' && <p>First checks · {formatCount(work.episode_ids)} distinct episode IDs · {formatCount(work.episode_seasons)} seasons with missing IDs</p>}
                          {work && id === 'streaming' && <p>{formatCount(work.streaming)} distinct IMDb IDs awaiting a first check</p>}
                          {!!retry && <p>{formatCount(retry)} of the outstanding checks are retries and may still be in cooldown.</p>}
                          {!!refresh && <p>{formatCount(refresh)} due for another check</p>}
                          {budget && <p>{formatCount(Math.max(0, budget.cap - budget.count))} of {formatCount(budget.cap)} shared requests left · resets {new Date(budget.budgetResetsAt!).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} UTC</p>}
                          {estimate.range && (
                            <p>
                              {estimate.steady ? 'Steady pace' : 'Rough estimate'} · {estimate.range.filter((n, i, a) => !i || n !== a[0]).map(n =>
                                new Date(now + n * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })).join(' – ')}
                            </p>
                          )}
                          <Trend points={points} />
                          {id === 'episodes' && episodesOpen && <EpisodeRatingAudit finishedAt={run?.finished_at} />}
                        </div>
                      </details>
                    );
                  })}
                </div>
              </section>
            );
          })}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Estimates compare the last seven days with up to 30 days of net progress, including new arrivals. They need at least eight daily readings. Missing results may stay unavailable. Refreshes are separate.
          </p>
        </>
      )}
    </Fold>
  );
}
