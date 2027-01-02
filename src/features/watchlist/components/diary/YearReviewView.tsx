import { useState } from 'react';
import { Calendar, Clock, Film, Flame, Trophy, Star, Tv } from '@/components/ui/icons';
import type { YearReview } from '@/features/watchlist/year-review';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MetricTile } from '@/features/watchlist/components/metric-tile';
import { BarList, CategoryBar } from '@/components/ui/bar-list';
import { InfoTip } from '@/components/ui/info-tip';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { PlatformLogo, hasPlatformLogo } from '@/features/watchlist/components/PlatformLogo';
import { PosterCarousel } from '@/features/watchlist/components/PosterCarousel';
import { TitleLink } from '@/features/watchlist/components/TitleLink';
import { cn } from '@/lib/utils';
import { formatDayHeading, formatMinutes, formatTotal } from './format';

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(new Date(2000, i, 1)),
);

const FULL_MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(2000, i, 1)),
);

function PosterThumb({ src, alt, kind }: { src: string | null; alt: string; kind: 'movie' | 'tv' }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="aspect-[2/3] w-full overflow-hidden rounded-lg bg-muted">
      {src && !broken ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="missing-art flex h-full w-full items-center justify-center">
          {kind === 'movie' ? <Film className="h-5 w-5" aria-hidden="true" /> : <Tv className="h-5 w-5" aria-hidden="true" />}
        </div>
      )}
    </div>
  );
}

function MonthChart({ months }: { months: YearReview['months'] }) {
  const max = Math.max(...months.map((m) => m.minutes), 1);
  const peak = months.reduce((best, m) => (m.minutes > best.minutes ? m : best), months[0]);
  const [activeMonth, setActiveMonth] = useState<number | null>(null);
  const focused = activeMonth !== null ? months.find((m) => m.month === activeMonth) ?? null : null;

  return (
    <Card className="surface-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Monthly rhythm</CardTitle>
          {focused ? (
            <span className="font-mono text-xs tabular-nums text-foreground">
              {FULL_MONTH_NAMES[focused.month - 1]}: {formatMinutes(focused.minutes)}
              {focused.films > 0 ? ` · ${focused.films} film${focused.films === 1 ? '' : 's'}` : ''}
              {focused.episodes > 0 ? ` · ${focused.episodes} ep` : ''}
            </span>
          ) : peak && peak.minutes > 0 ? (
            <span className="inline-flex min-h-6 items-center rounded-full border border-border/60 bg-secondary/60 px-3 font-mono text-xs tabular-nums text-foreground">
              Peak: {MONTH_NAMES[peak.month - 1]} · {formatMinutes(peak.minutes)}
            </span>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="relative h-44">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 top-6 flex flex-col justify-between"
          >
            <div className="border-t border-border/40" />
            <div className="border-t border-border/40" />
            <div className="border-t border-border/40" />
            <div />
          </div>
          <div
            className="relative flex h-full items-end sm:gap-3"
            role="group"
            aria-label="Minutes watched per month, values in the table below"
          >
            {months.map((m) => {
              const isPeak = peak && m.month === peak.month && m.minutes > 0;
              const isSelected = activeMonth === m.month;
              const barPx = m.minutes > 0 ? Math.max(6, Math.round((m.minutes / max) * 128)) : 2;
              const hours = Math.round(m.minutes / 60);
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => setActiveMonth(isSelected ? null : m.month)}
                  aria-pressed={isSelected}
                  aria-label={`${FULL_MONTH_NAMES[m.month - 1]}: ${formatMinutes(m.minutes)}, ${m.films} film${m.films === 1 ? '' : 's'}, ${m.episodes} episode${m.episodes === 1 ? '' : 's'}`}
                  className="group flex h-full !min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'hidden font-mono text-xs leading-none tabular-nums transition-colors duration-200 motion-reduce:transition-none sm:inline',
                      isPeak || isSelected
                        ? 'font-bold text-primary'
                        : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-foreground',
                    )}
                  >
                    {m.minutes > 0 ? (hours > 0 ? `${hours}h` : `${m.minutes}m`) : ''}
                  </span>
                  <div
                    aria-hidden="true"
                    className={cn(
                      'w-5/6 max-w-10 rounded-t-sm sm:w-full transition-colors duration-200 motion-reduce:transition-none',
                      m.minutes === 0
                        ? 'bg-muted/60'
                        : isPeak || isSelected
                          ? 'bg-primary'
                          : 'bg-primary/40 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-primary/70',
                    )}
                    style={{ height: `${barPx}px` }}
                  />
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex border-t border-border/70 pt-2 sm:gap-3" aria-hidden="true">
          {months.map((m) => {
            const isPeak = peak && m.month === peak.month && m.minutes > 0;
            const isSelected = activeMonth === m.month;
            return (
              <span
                key={m.month}
                className={cn(
                  'min-w-0 flex-1 text-center font-mono text-xs',
                  isPeak || isSelected ? 'font-semibold text-foreground' : 'text-muted-foreground',
                )}
              >
                {MONTH_NAMES[m.month - 1].slice(0, 1)}
                <span className="hidden sm:inline">{MONTH_NAMES[m.month - 1].slice(1)}</span>
              </span>
            );
          })}
        </div>
        {/* The box is hidden, not the table: a table ignores the 1px width and widens the page. */}
        <div className="sr-only">
          <table>
            <caption>Time watched per month</caption>
            <thead>
              <tr>
                <th>Month</th>
                <th>Time watched</th>
                <th>Films</th>
                <th>Episodes</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <td>{FULL_MONTH_NAMES[m.month - 1]}</td>
                  <td>{formatMinutes(m.minutes)}</td>
                  <td>{m.films}</td>
                  <td>{m.episodes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function RatedCard({ title, things }: { title: string; things: YearReview['topRatedFilms'] }) {
  if (things.length === 0) return null;
  return (
    <Card className="surface-card">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">{title}</CardTitle>
          <Star className="h-4 w-4 text-primary" aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent>
        <ol className="divide-y divide-border/50">
          {things.map((t, idx) => (
            <li
              key={`${t.kind}:${t.titleId}:${t.seasonNumber ?? ''}`}
              className="relative flex min-h-11 items-center gap-3 py-2 first:pt-0 last:pb-0"
            >
              <span className="w-5 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                #{idx + 1}
              </span>
              <div className="w-9 shrink-0">
                <PosterThumb src={t.poster} alt="" kind={t.kind === 'movie' ? 'movie' : 'tv'} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-serif text-sm font-medium text-foreground">
                  <TitleLink item={{ id: t.titleId, category: t.kind === 'movie' ? 'Movies' : 'TV Shows' }}>{t.title}</TitleLink>
                </p>
                {t.kind === 'season' && (
                  <p className="text-xs text-muted-foreground">Season {t.seasonNumber}</p>
                )}
              </div>
              <span className="inline-flex min-h-6 shrink-0 items-center rounded-full border border-border/60 bg-secondary/60 px-2 font-mono text-xs font-semibold tabular-nums text-foreground">
                {t.rating}/10
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

export function YearReviewView({ review }: { review: YearReview }) {
  const { totals } = review;
  const totalHours = Math.round(totals.minutes / 60);
  const totalDays = (totals.minutes / (60 * 24)).toFixed(1);
  const underAnHour = totals.minutes < 60;
  const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Hero Bento */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        <section
          aria-labelledby="year-review-hero-label"
          className="ambient-card gradient-metric-tile col-span-2 flex flex-col justify-between gap-4 lg:gap-6 border p-4 [container-type:inline-size] sm:p-6 lg:row-span-2"
        >
          <div className="flex items-start justify-between gap-2">
            <h2
              id="year-review-hero-label"
              className="text-xs font-medium text-muted-foreground"
            >
              {review.year} watch time
            </h2>
            <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <p className="flex items-baseline gap-2 font-matrix font-black leading-none tracking-tight tabular-nums text-foreground text-5xl [@container(min-width:24rem)]:text-7xl">
              {underAnHour ? (
                <AnimatedNumber value={totals.minutes} suffix="m" />
              ) : (
                <>
                  <AnimatedNumber value={totalHours} />
                  <span className="text-2xl text-muted-foreground [@container(min-width:24rem)]:text-3xl">
                    hours
                  </span>
                </>
              )}
            </p>
            <p className="font-mono text-sm tabular-nums text-muted-foreground">
              {totals.unknownRuntime > 0
                ? `At least ${formatTotal(totals.minutes, 0)} · ≈ ${totalDays} days`
                : `≈ ${totalDays} days of screen time`}
            </p>
          </div>

          {totals.minutes > 0 && (totals.filmMinutes > 0 || totals.episodeMinutes > 0) ? (
            <CategoryBar
              ariaLabel="Screen-time split between films and series"
              segments={[
                { label: 'Films', value: totals.filmMinutes, color: 'hsl(var(--chart-1))' },
                { label: 'Series', value: totals.episodeMinutes, color: 'hsl(var(--chart-2))' },
              ]}
              valueFormatter={(val, pct) => `${formatMinutes(val)} (${pct.toFixed(0)}%)`}
            />
          ) : null}
        </section>

        <MetricTile
          label="Films"
          ink="bg-chart-1"
          value={totals.films}
          icon={<Film className="h-4 w-4" aria-hidden="true" />}
          detail={totals.filmMinutes > 0 ? formatMinutes(totals.filmMinutes) : undefined}
        />
        <MetricTile
          label="Episodes"
          ink="bg-chart-2"
          value={totals.episodes}
          icon={<Tv className="h-4 w-4" aria-hidden="true" />}
          detail={totals.episodeMinutes > 0 ? formatMinutes(totals.episodeMinutes) : undefined}
        />
        <MetricTile label="Shows" ink="bg-chart-4" value={totals.shows} />
        <MetricTile
          label="Active days"
          ink="bg-positive"
          value={totals.days}
          icon={<Calendar className="h-4 w-4" aria-hidden="true" />}
        />
      </div>

      {/* Highlights Strip */}
      {(review.busiestDay || review.longestStreak) && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-6">
          {review.busiestDay && (
            <Card className="surface-card">
              <CardContent className="flex items-start justify-between gap-4 p-4 sm:p-6">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Busiest day
                  </p>
                  <p className="font-matrix text-3xl font-black tabular-nums text-foreground">
                    {formatMinutes(review.busiestDay.minutes)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDayHeading(review.busiestDay.day)} · {review.busiestDay.records} watch
                    {review.busiestDay.records === 1 ? '' : 'es'}
                  </p>
                </div>
                <Trophy className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              </CardContent>
            </Card>
          )}
          {review.longestStreak && (
            <Card className="surface-card">
              <CardContent className="flex items-start justify-between gap-4 p-4 sm:p-6">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Longest streak
                  </p>
                  <p className="font-matrix text-3xl font-black tabular-nums text-foreground">
                    {days(review.longestStreak.days)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDayHeading(review.longestStreak.start)} to {formatDayHeading(review.longestStreak.end)}
                  </p>
                </div>
                <Flame className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Monthly activity */}
      <MonthChart months={review.months} />

      {/* Poster-led Top Shows carousel */}
      {review.topShows.length > 0 && (
        <section aria-labelledby="year-top-shows">
          <PosterCarousel
            ariaLabel="Top shows"
            resetKey={review.year}
            headerStart={
              <h2 id="year-top-shows" className="leading-tight">
                <DotMatrixText text="Top shows" size="sm" />
              </h2>
            }
          >
            {review.topShows.map((s, idx) => (
              <li
                key={s.titleId}
                className={cn(
                  'relative flex w-44 shrink-0 snap-start flex-col gap-2 rounded-2xl border bg-card p-3 shadow-card sm:w-48 lg:w-52',
                  idx === 0 ? 'border-primary/60' : 'border-transparent',
                )}
              >
                <div className="relative">
                  <PosterThumb src={s.poster} alt={s.title} kind="tv" />
                  <span className="absolute left-2 top-2 rounded-full bg-background/90 px-2 py-1 font-mono text-xs font-semibold tabular-nums text-foreground shadow-sm">
                    #{idx + 1}
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="truncate font-serif text-sm font-semibold text-foreground" title={s.title}>
                    <TitleLink item={{ id: s.titleId, category: 'TV Shows' }}>{s.title}</TitleLink>
                  </p>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {s.episodes} ep · {formatMinutes(s.minutes)}
                  </p>
                </div>
              </li>
            ))}
          </PosterCarousel>
        </section>
      )}

      {/* Top rated films & seasons */}
      {(review.topRatedFilms.length > 0 || review.topRatedSeasons.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6">
          <RatedCard title="Top rated films" things={review.topRatedFilms} />
          <RatedCard title="Top rated seasons" things={review.topRatedSeasons} />
        </div>
      )}

      {/* Genres & Streaming */}
      {(review.genres.length > 0 || review.platforms.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6">
          {review.genres.length > 0 && (
            <Card className="surface-card">
              <CardHeader>
                <CardTitle className="text-base">Genres</CardTitle>
              </CardHeader>
              <CardContent>
                <BarList
                  data={review.genres.map((g) => {
                    const percent = Math.round(g.share * 100);
                    return {
                      key: g.genre,
                      name: g.genre,
                      value: percent,
                      valueLabel: `${percent}%`,
                      color: 'hsl(var(--chart-1))',
                    };
                  })}
                  maxValue={100}
                />
              </CardContent>
            </Card>
          )}

          {review.platforms.length > 0 && (
            <Card className="surface-card">
              <CardHeader>
                <div className="flex min-w-0 items-center gap-2">
                  <CardTitle className="text-base">Where they stream now</CardTitle>
                  <InfoTip title="Where they stream now">
                    <p>Where each title streams today, not where you watched it.</p>
                  </InfoTip>
                </div>
              </CardHeader>
              <CardContent>
                <BarList
                  data={review.platforms.map((p) => ({
                    key: p.platform,
                    name: p.platform,
                    value: p.minutes,
                    valueLabel: formatMinutes(p.minutes),
                    color: 'hsl(var(--chart-2))',
                    icon: hasPlatformLogo(p.platform) ? (
                      <PlatformLogo platform={p.platform} size={14} maxWidth={56} className="shrink-0" />
                    ) : undefined,
                  }))}
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Dated watches only.
        {review.undated > 0 && ` ${review.undated} watched with no date — not counted.`}
      </p>
    </div>
  );
}
