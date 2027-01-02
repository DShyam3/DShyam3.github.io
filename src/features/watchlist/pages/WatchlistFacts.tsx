import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clapperboard,
  Clock,
  Film,
  ListVideo,
  Loader2,
  Search,
  Trophy,
  Tv,
  Users,
  X,
} from '@/components/ui/icons';
import { AppShell } from '@/components/layout/AppShell';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { BarList, CategoryBar } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { MetricTile } from '@/features/watchlist/components/metric-tile';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { SegmentedControl } from '@/components/shared/SegmentedControl';
import { PlatformLogo, hasPlatformLogo } from '@/features/watchlist/components/PlatformLogo';
import { SectionFailure } from '@/features/watchlist/components/SectionFailure';
import { DecadesChartCard } from '@/features/watchlist/components/facts/DecadesChartCard';
import { HighestRatedSection } from '@/features/watchlist/components/facts/HighestRatedSection';
import { PersonLeaderboardCard } from '@/features/watchlist/components/facts/PeopleLeaderboard';
import { WhenYouWatchSection } from '@/features/watchlist/components/facts/WhenYouWatchSection';
import { EYEBROW, RecordCard } from '@/features/watchlist/components/facts/RecordCard';
import {
  computeCoolFacts,
  type WatchedPersonStat,
} from '@/features/watchlist/cool-facts';
import { fetchWatchlistCreditsIndex } from '@/features/watchlist/cool-facts-query';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { buildWhenWatched } from '@/features/watchlist/when-watched';
import { useAuth } from '@/contexts/AuthContext';
import { useChoice } from '@/hooks/useChoice';
import { personLink } from '@/features/watchlist/useTitleInAddress';
import { tabAddress } from '@/lib/last-address';
import { cn } from '@/lib/utils';

type DiarySubTab = 'diary' | 'year' | 'stats';
const DIARY_SUB_TABS: { key: DiarySubTab; label: string }[] = [
  { key: 'diary', label: 'Diary' },
  { key: 'year', label: 'Year in review' },
  { key: 'stats', label: 'Stats' },
];

type PeopleTab = 'all' | 'cast' | 'directors' | 'creators';

const PEOPLE_TABS: readonly { key: PeopleTab; label: string }[] = [
  { key: 'all', label: 'All roles' },
  { key: 'cast', label: 'Cast' },
  { key: 'directors', label: 'Directors' },
  { key: 'creators', label: 'Creators' },
];

function formatRuntimeHoursMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours <= 0) return `${mins}m`;
  if (mins <= 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

/** Cool facts: most-watched cast, directors, creators, genres, and watch time. */
export default function WatchlistFacts() {
  const { watchlist, loading: libraryLoading } = useWatchlist();
  const { isAdmin } = useAuth();
  const [peopleTab, setPeopleTab] = useChoice('people', PEOPLE_TABS.map((tab) => tab.key), 'all');
  const [personQuery, setPersonQuery] = useState('');

  // Skip the separate credits fetch when titleDetailsQuery has already
  // hydrated directors/creators/top_cast onto the library items.
  const hasHydratedCredits = useMemo(
    () => watchlist.every((item) => item.descriptionLoaded === true),
    [watchlist],
  );

  const creditsQuery = useQuery({
    queryKey: ['watchlist-credits-index'],
    queryFn: fetchWatchlistCreditsIndex,
    staleTime: 10 * 60_000,
    enabled: !libraryLoading && !hasHydratedCredits,
  });

  const facts = useMemo(
    () => computeCoolFacts(watchlist, hasHydratedCredits ? new Map() : creditsQuery.data ?? new Map()),
    [watchlist, hasHydratedCredits, creditsQuery.data],
  );

  // Hidden titles are the owner's own shelf, as in the Diary.
  const when = useMemo(
    () => buildWhenWatched(watchlist.filter((item) => isAdmin || item.library_state !== 'hidden')),
    [watchlist, isAdmin],
  );

  const watchedHours = Math.round(facts.totalWatchedMinutes / 60);
  const movieHours = Math.round(facts.movieWatchedMinutes / 60);
  const showHours = Math.round(facts.showWatchedMinutes / 60);
  const watchedDays = (facts.totalWatchedMinutes / (60 * 24)).toFixed(1);
  const underAnHour = facts.totalWatchedMinutes > 0 && facts.totalWatchedMinutes < 60;
  const totalWatchedTitles = facts.watchedMoviesCount + facts.watchedShowsCount;
  const finishedPct =
    facts.watchedShowsCount > 0
      ? Math.round((facts.completedShowsCount / facts.watchedShowsCount) * 100)
      : 0;
  const episodesPerSeries =
    facts.watchedShowsCount > 0 ? Math.round(facts.watchedEpisodesCount / facts.watchedShowsCount) : 0;
  const loading = libraryLoading || (!hasHydratedCredits && creditsQuery.isLoading);

  const normalizedPersonQuery = personQuery.trim().toLowerCase();
  const filterPeople = (list: WatchedPersonStat[]) =>
    normalizedPersonQuery
      ? list.filter(
          (p) =>
            p.name.toLowerCase().includes(normalizedPersonQuery) ||
            p.sampleItems.some((s) => s.title.toLowerCase().includes(normalizedPersonQuery)),
        )
      : list;

  const filteredCast = useMemo(
    () => filterPeople(facts.topCast),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterPeople reads normalizedPersonQuery.
    [facts.topCast, normalizedPersonQuery],
  );
  const filteredDirectors = useMemo(
    () => filterPeople(facts.topDirectors),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterPeople reads normalizedPersonQuery.
    [facts.topDirectors, normalizedPersonQuery],
  );
  const filteredCreators = useMemo(
    () => filterPeople(facts.topCreators),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterPeople reads normalizedPersonQuery.
    [facts.topCreators, normalizedPersonQuery],
  );

  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;
  const openPerson = (name: string) => {
    const { to, state } = personLink(location, name);
    navigate(to, { state, preventScrollReset: true });
  };
  const handleDiaryTab = (next: DiarySubTab) => {
    if (next === 'stats') return;
    // The Diary as it was left, on the half just asked for.
    const params = new URLSearchParams(tabAddress('/watchlist/diary', pathname).split('?')[1]);
    if (next === 'year') params.set('tab', 'year');
    else params.delete('tab');
    navigate({ pathname: '/watchlist/diary', search: params.toString() });
  };

  const toolbar = (
    <div className="watchlist-toolbar space-y-2 py-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <WatchlistNav current="diary" />
      </div>
    </div>
  );

  return (
    <AppShell
      title="Watchlist"
      subtitle="Stats"
      toolbar={toolbar}
    >
      <div className="space-y-8 pb-8 pt-4">
        <SegmentedControl label="Diary view" options={DIARY_SUB_TABS} value="stats" onChange={handleDiaryTab} />
        {!hasHydratedCredits && creditsQuery.isError ? (
          <SectionFailure>
            Could not load credits index.
          </SectionFailure>
        ) : null}

        {loading ? (
          <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Crunching your watch stats…</span>
          </div>
        ) : (
          <>
            <div className="space-y-4 lg:space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
                <section
                  aria-labelledby="facts-total-label"
                  className="ambient-card gradient-metric-tile col-span-2 flex flex-col justify-between gap-4 lg:gap-6 border p-4 [container-type:inline-size] sm:p-6 lg:row-span-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h2 id="facts-total-label" className={EYEBROW}>Total watch time</h2>
                    <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </div>

                  <div className="space-y-2">
                    <p className="flex items-baseline gap-2 font-matrix font-black leading-none tracking-tight tabular-nums text-foreground text-6xl [@container(min-width:26rem)]:text-8xl">
                      {underAnHour ? (
                        <AnimatedNumber value={facts.totalWatchedMinutes} suffix="m" />
                      ) : (
                        <>
                          <AnimatedNumber value={watchedHours} />
                          <span className="text-3xl text-muted-foreground [@container(min-width:26rem)]:text-4xl">
                            hours
                          </span>
                        </>
                      )}
                    </p>
                    <p className="font-mono text-sm tabular-nums text-muted-foreground">
                      ≈ {watchedDays} days of screen time
                    </p>
                  </div>

                  {facts.totalWatchedMinutes > 0 ? (
                    <CategoryBar
                      ariaLabel="Screen-time split between films and series"
                      segments={[
                        {
                          label: 'Films',
                          value: facts.movieWatchedMinutes,
                          color: 'hsl(var(--chart-1))',
                        },
                        {
                          label: 'Series',
                          value: facts.showWatchedMinutes,
                          color: 'hsl(var(--chart-2))',
                        },
                      ]}
                      valueFormatter={(val, pct) => `${Math.round(val / 60).toLocaleString('en-GB')}h (${pct.toFixed(0)}%)`}
                    />
                  ) : null}
                </section>

                <MetricTile
                  label="Films watched"
                  ink="bg-chart-1"
                  value={facts.watchedMoviesCount}
                  icon={<Film className="h-4 w-4" aria-hidden="true" />}
                  detail={
                    facts.averageMovieMinutes > 0
                      ? `${movieHours.toLocaleString('en-GB')}h · avg ${formatRuntimeHoursMinutes(facts.averageMovieMinutes)}`
                      : `${movieHours.toLocaleString('en-GB')}h of film`
                  }
                />
                <MetricTile
                  label="Series started"
                  ink="bg-chart-2"
                  value={facts.watchedShowsCount}
                  icon={<Tv className="h-4 w-4" aria-hidden="true" />}
                  detail={`${showHours.toLocaleString('en-GB')}h of episodes`}
                />
                <MetricTile
                  label="Series finished"
                  ink="bg-positive"
                  value={facts.completedShowsCount}
                  icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                  detail={facts.watchedShowsCount > 0 ? `${finishedPct}% of series started` : undefined}
                />
                <MetricTile
                  label="Episodes watched"
                  ink="bg-chart-4"
                  value={facts.watchedEpisodesCount}
                  icon={<ListVideo className="h-4 w-4" aria-hidden="true" />}
                  detail={episodesPerSeries > 0 ? `avg ${episodesPerSeries} per series` : undefined}
                />
              </div>

              {facts.mostWatchedShow || facts.longestWatchedMovie ? (
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4 lg:gap-6">
                  {facts.mostWatchedShow ? (
                    <RecordCard
                      label="Most binged series"
                      item={{ id: facts.mostWatchedShow.id, category: 'TV Shows' }}
                      icon={Trophy}
                      title={facts.mostWatchedShow.title}
                      imageUrl={facts.mostWatchedShow.imageUrl}
                      figure={facts.mostWatchedShow.episodes.toLocaleString('en-GB')}
                      unit={facts.mostWatchedShow.episodes === 1 ? 'episode' : 'episodes'}
                      detail={
                        facts.mostWatchedShow.minutes > 0
                          ? `${Math.round(facts.mostWatchedShow.minutes / 60).toLocaleString('en-GB')}h watched`
                          : undefined
                      }
                    />
                  ) : null}
                  {facts.longestWatchedMovie ? (
                    <RecordCard
                      label="Longest film watched"
                      item={{ id: facts.longestWatchedMovie.id, category: 'Movies' }}
                      icon={Film}
                      title={facts.longestWatchedMovie.title}
                      imageUrl={facts.longestWatchedMovie.imageUrl}
                      figure={formatRuntimeHoursMinutes(facts.longestWatchedMovie.minutes)}
                      detail={[
                        facts.longestWatchedMovie.year,
                        `${facts.longestWatchedMovie.minutes} min`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>

            {when && <WhenYouWatchSection when={when} showTime={isAdmin} />}

            <HighestRatedSection highestRated={facts.highestRated} />

            <section aria-labelledby="facts-people-heading" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/50 pb-4">
                <div className="flex min-w-0 items-center gap-2">
                  <h2 id="facts-people-heading" className="text-[1.4rem] leading-tight">
                    <DotMatrixText text="People & collaborators" size="sm" />
                  </h2>
                  <InfoTip title="People and collaborators">
                    <p>Select a row to open that person’s library titles and TMDB filmography.</p>
                  </InfoTip>
                </div>

                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input
                      type="search"
                      value={personQuery}
                      onChange={(e) => setPersonQuery(e.target.value)}
                      placeholder="Name or title…"
                      aria-label="Filter people"
                      className={cn('h-11 pl-9', personQuery && 'pr-10')}
                    />
                    {personQuery ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="group/clear absolute right-0 top-0 h-11 w-11 text-muted-foreground hover:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
                        aria-label="Clear people filter"
                        onClick={() => setPersonQuery('')}
                      >
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors group-hover/clear:bg-secondary group-hover/clear:text-secondary-foreground group-focus-visible/clear:ring-2 group-focus-visible/clear:ring-ring">
                          <X className="h-4 w-4" />
                        </span>
                      </Button>
                    ) : null}
                  </div>

                  <Select value={peopleTab} onValueChange={(value) => setPeopleTab(value as PeopleTab)}>
                    <SelectTrigger aria-label="Filter people category" className="h-11 w-auto sm:hidden">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PEOPLE_TABS.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <SegmentedControl
                    label="Filter people category"
                    options={PEOPLE_TABS}
                    value={peopleTab}
                    onChange={setPeopleTab}
                    className="hidden sm:inline-flex"
                  />
                </div>
              </div>

              <div
                className={cn(
                  'grid grid-cols-1 gap-4 lg:gap-6',
                  peopleTab === 'all' ? 'xl:grid-cols-3' : 'max-w-3xl',
                )}
              >
                {(peopleTab === 'all' || peopleTab === 'cast') && (
                  <PersonLeaderboardCard
                    title="Most watched cast"
                    description="From the top three cast stored for each title."
                    icon={Users}
                    people={filteredCast}
                    expandedByDefault={peopleTab === 'cast' || normalizedPersonQuery.length > 0}
                    onSelectPerson={openPerson}
                  />
                )}
                {(peopleTab === 'all' || peopleTab === 'directors') && (
                  <PersonLeaderboardCard
                    title="Most watched directors"
                    icon={Clapperboard}
                    people={filteredDirectors}
                    expandedByDefault={peopleTab === 'directors' || normalizedPersonQuery.length > 0}
                    onSelectPerson={openPerson}
                  />
                )}
                {(peopleTab === 'all' || peopleTab === 'creators') && (
                  <PersonLeaderboardCard
                    title="Most watched creators"
                    icon={Tv}
                    people={filteredCreators}
                    expandedByDefault={peopleTab === 'creators' || normalizedPersonQuery.length > 0}
                    onSelectPerson={openPerson}
                  />
                )}
              </div>
            </section>

            <section aria-labelledby="facts-taste-heading" className="space-y-4">
              <div className="border-b border-border/50 pb-4">
                <h2 id="facts-taste-heading" className="text-[1.4rem] leading-tight">
                  <DotMatrixText text="Taste, platforms & eras" size="sm" />
                </h2>
              </div>

              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(18rem,calc(50%_-_0.75rem))),1fr))] gap-4 lg:gap-6">
                <Card className="surface-card">
                  <CardHeader>
                    <CardTitle className="text-base">Top genres</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <BarList
                      emptyLabel="No watched data yet."
                      maxValue={totalWatchedTitles}
                      data={facts.topGenres.map((row) => {
                        const share =
                          totalWatchedTitles > 0
                            ? Math.round((row.count / totalWatchedTitles) * 100)
                            : 0;
                        return {
                          key: row.label,
                          name: row.label,
                          value: row.count,
                          meta: share > 0 ? `${share}%` : undefined,
                          color: 'hsl(var(--chart-1))',
                        };
                      })}
                    />
                  </CardContent>
                </Card>

                <Card className="surface-card">
                  <CardHeader>
                    <CardTitle className="text-base">Top platforms</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <BarList
                      emptyLabel="No watched data yet."
                      maxValue={totalWatchedTitles}
                      data={facts.topPlatforms.map((row) => {
                        const share =
                          totalWatchedTitles > 0
                            ? Math.round((row.count / totalWatchedTitles) * 100)
                            : 0;
                        return {
                          key: row.label,
                          name: row.label,
                          value: row.count,
                          meta: share > 0 ? `${share}%` : undefined,
                          color: 'hsl(var(--chart-2))',
                          icon: hasPlatformLogo(row.label) ? (
                            <PlatformLogo platform={row.label} size={14} maxWidth={56} className="shrink-0" />
                          ) : undefined,
                        };
                      })}
                    />
                  </CardContent>
                </Card>

                <DecadesChartCard rows={facts.topDecades} />
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
