import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Clock,
  Film,
  ListVideo,
  Loader2,
  Search,
  Trophy,
  Tv,
  User,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { BarList, CategoryBar } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { MetricTile } from '@/components/ui/metric-tile';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { SegmentedControl } from '@/features/watchlist/components/SegmentedControl';
import { PersonFilmographyDialog } from '@/features/watchlist/components/PersonFilmographyDialog';
import { PlatformLogo, hasPlatformLogo } from '@/features/watchlist/components/PlatformLogo';
import { SectionFailure } from '@/features/watchlist/components/SectionFailure';
import {
  computeCoolFacts,
  type LabelCount,
  type WatchedPersonStat,
} from '@/features/watchlist/cool-facts';
import { fetchWatchlistCreditsIndex } from '@/features/watchlist/cool-facts-query';
import { fetchTmdbPersonProfileUrl } from '@/features/watchlist/person-credits-query';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { cn } from '@/lib/utils';

type DiarySubTab = 'diary' | 'year' | 'stats';
const DIARY_SUB_TABS: { key: DiarySubTab; label: string }[] = [
  { key: 'diary', label: 'DIARY' },
  { key: 'year', label: 'YEAR IN REVIEW' },
  { key: 'stats', label: 'STATS' },
];

type PeopleTab = 'all' | 'cast' | 'directors' | 'creators';

const PEOPLE_TABS: readonly { key: PeopleTab; label: string }[] = [
  { key: 'all', label: 'All roles' },
  { key: 'cast', label: 'Cast' },
  { key: 'directors', label: 'Directors' },
  { key: 'creators', label: 'Creators' },
];

const INITIAL_PEOPLE_LIMIT = 5;
/** Avatars are a TMDB lookup each; only the top of every board asks for one. */
const AVATAR_FETCH_LIMIT = 6;

const EYEBROW = 'font-mono text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground';

function formatRuntimeHoursMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours <= 0) return `${mins}m`;
  if (mins <= 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function personBreakdown(person: WatchedPersonStat): string {
  return [
    person.movieCount > 0 ? `${person.movieCount} ${person.movieCount === 1 ? 'film' : 'films'}` : null,
    person.showCount > 0 ? `${person.showCount} series` : null,
    person.episodeCount > 0 ? `${person.episodeCount.toLocaleString('en-GB')} ep` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const AVATAR_SIZE = {
  sm: { box: 'h-8 w-8', icon: 'h-4 w-4' },
  xl: { box: 'h-14 w-14', icon: 'h-6 w-6' },
} as const;

function PersonAvatar({
  name,
  fetchPhoto,
  size = 'sm',
}: {
  name: string;
  fetchPhoto: boolean;
  size?: keyof typeof AVATAR_SIZE;
}) {
  const { data: profileUrl } = useQuery({
    queryKey: ['tmdb-person-avatar', name],
    queryFn: () => fetchTmdbPersonProfileUrl(name),
    enabled: fetchPhoto,
    staleTime: 60 * 60_000,
    retry: false,
  });

  const dims = AVATAR_SIZE[size];

  if (profileUrl) {
    return (
      <img
        src={profileUrl}
        alt=""
        loading="lazy"
        className={cn(dims.box, 'shrink-0 rounded-full border border-border/60 bg-muted object-cover')}
      />
    );
  }
  return (
    <span className={cn(dims.box, 'flex shrink-0 items-center justify-center rounded-full bg-secondary')}>
      <User className={cn(dims.icon, 'text-muted-foreground')} aria-hidden="true" />
    </span>
  );
}

/** Rank one gets the room: big face, poster fan, the titles that earned it. */
function LeaderSpotlight({
  person,
  onSelect,
}: {
  person: WatchedPersonStat;
  onSelect: (name: string) => void;
}) {
  const posters = person.sampleItems.filter((s) => s.imageUrl).slice(0, 4);
  const titles = person.titleCount === 1 ? 'title' : 'titles';

  return (
    <button
      type="button"
      onClick={() => onSelect(person.name)}
      aria-label={`Inspect ${person.name}, rank 1 (${person.titleCount} watched ${titles})`}
      className={cn(
        't-press group flex w-full flex-col gap-4 rounded-sm border border-primary/30 bg-primary/5 p-4 text-left transition-colors',
        '[@media(hover:hover)_and_(pointer:fine)]:hover:border-primary/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-primary/10',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <span className="flex w-full items-start gap-3">
        <span className="relative shrink-0">
          <PersonAvatar name={person.name} fetchPhoto size="xl" />
          <span
            aria-hidden="true"
            className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold tabular-nums text-primary-foreground ring-2 ring-card"
          >
            1
          </span>
        </span>
        <span className="min-w-0 flex-1 space-y-1 pt-1">
          <span className="block text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere] [@media(hover:hover)_and_(pointer:fine)]:group-hover:underline">
            {person.name}
          </span>
          <span className="block font-mono text-xs tabular-nums text-muted-foreground">
            {personBreakdown(person)}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-matrix text-4xl font-black leading-none tabular-nums text-primary">
            {person.titleCount}
          </span>
          <span className="mt-1 block font-mono text-xs text-muted-foreground">{titles}</span>
        </span>
      </span>

      {person.sampleItems.length > 0 ? (
        <span className="flex w-full items-center gap-3">
          {posters.length > 0 ? (
            <span className="flex shrink-0 -space-x-3" aria-hidden="true">
              {posters.map((sample, idx) => (
                <img
                  key={`${sample.title}-${idx}`}
                  src={sample.imageUrl}
                  alt=""
                  loading="lazy"
                  className="h-12 w-8 rounded-sm bg-muted object-cover shadow-sm ring-2 ring-card"
                />
              ))}
            </span>
          ) : null}
          <span className="line-clamp-2 min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
            {person.sampleItems.map((s) => s.title).join(', ')}
          </span>
        </span>
      ) : null}
    </button>
  );
}

function PersonRow({
  person,
  rank,
  maxCount,
  onSelect,
}: {
  person: WatchedPersonStat;
  rank: number;
  maxCount: number;
  onSelect: (name: string) => void;
}) {
  const pct = Math.max(6, Math.round((person.titleCount / maxCount) * 100));
  const titles = person.titleCount === 1 ? 'title' : 'titles';

  return (
    <button
      type="button"
      onClick={() => onSelect(person.name)}
      aria-label={`Inspect ${person.name}, rank ${rank} (${person.titleCount} watched ${titles})`}
      className={cn(
        't-press group -mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-sm px-2 py-2 text-left transition-colors',
        '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/40',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <span
        className={cn(
          'w-5 shrink-0 text-right font-mono text-xs tabular-nums',
          rank <= 3 ? 'font-bold text-primary' : 'text-muted-foreground',
        )}
      >
        {rank}
      </span>
      <PersonAvatar name={person.name} fetchPhoto={rank <= AVATAR_FETCH_LIMIT} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground [@media(hover:hover)_and_(pointer:fine)]:group-hover:underline">
          {person.name}
        </span>
        <span className="block truncate font-mono text-xs tabular-nums text-muted-foreground">
          {personBreakdown(person)}
        </span>
      </span>
      <span className="flex w-12 shrink-0 flex-col items-end gap-1">
        <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
          {person.titleCount}
        </span>
        <span className="h-1 w-full overflow-hidden rounded-full bg-secondary" aria-hidden="true">
          <span
            className="block h-full rounded-full bg-primary/70 transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </span>
      </span>
    </button>
  );
}

function PersonLeaderboardCard({
  title,
  description,
  icon: Icon,
  people,
  expandedByDefault = false,
  onSelectPerson,
}: {
  title: string;
  description?: string;
  icon: typeof Users;
  people: WatchedPersonStat[];
  expandedByDefault?: boolean;
  onSelectPerson: (name: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const showAll = expandedByDefault || expanded || people.length <= INITIAL_PEOPLE_LIMIT;
  const visiblePeople = showAll ? people : people.slice(0, INITIAL_PEOPLE_LIMIT);
  const maxCount = people[0]?.titleCount ?? 1;

  return (
    <Card className="surface-card flex flex-col overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-primary/25 bg-primary/10 text-primary">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>{title}</span>
            </CardTitle>
            {description && <InfoTip title={title}><p>{description}</p></InfoTip>}
          </div>
          <span className="inline-flex min-h-5 items-center rounded-full bg-muted px-2 font-mono text-xs tabular-nums text-muted-foreground">
            {people.length}
          </span>
        </div>
      </CardHeader>

      <CardContent className="flex-1">
        {people.length === 0 ? (
          <p className="py-4 text-xs text-muted-foreground">No matching watched credits found.</p>
        ) : (
          <ol>
            {visiblePeople.map((person, index) => (
              <li
                key={person.name}
                className={cn(index === 0 ? 'pb-2' : index > 1 && 'border-t border-border/50')}
              >
                {index === 0 ? (
                  <LeaderSpotlight person={person} onSelect={onSelectPerson} />
                ) : (
                  <PersonRow
                    person={person}
                    rank={index + 1}
                    maxCount={maxCount}
                    onSelect={onSelectPerson}
                  />
                )}
              </li>
            ))}
          </ol>
        )}
      </CardContent>

      {!expandedByDefault && people.length > INITIAL_PEOPLE_LIMIT ? (
        <div className="border-t border-border/50 px-4 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={showAll}
            onClick={() => setExpanded((prev) => !prev)}
            className="w-full justify-center font-mono text-xs text-muted-foreground hover:text-foreground"
          >
            <span>{showAll ? 'Show top 5' : `Show all ${people.length}`}</span>
            <ChevronDown data-open={showAll} className="t-chevron-flip h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/** One superlative, poster first, figure loud. */
function RecordCard({
  label,
  icon: Icon,
  title,
  imageUrl,
  figure,
  unit,
  detail,
}: {
  label: string;
  icon: typeof Trophy;
  title: string;
  imageUrl?: string;
  figure: string;
  unit?: string;
  detail?: string;
}) {
  return (
    <Card className="surface-card relative overflow-hidden">
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/5 scale-110 object-cover opacity-20 blur-md [mask-image:linear-gradient(to_left,black,transparent)] dark:opacity-30"
        />
      ) : null}
      <CardContent className="relative flex items-center gap-4 p-4 sm:gap-5 sm:p-5">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            className="aspect-[2/3] w-20 shrink-0 rounded-sm border border-border/60 bg-muted object-cover shadow-md sm:w-24"
          />
        ) : (
          <span className="flex aspect-[2/3] w-20 shrink-0 items-center justify-center rounded-sm bg-muted sm:w-24">
            <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className={cn(EYEBROW, 'flex items-center gap-2')}>
            <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {label}
          </p>
          <p className="text-lg font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
            {title}
          </p>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-matrix text-4xl font-black leading-none tabular-nums text-primary">{figure}</span>
            {unit ? <span className="font-mono text-sm text-muted-foreground">{unit}</span> : null}
          </p>
          {detail ? (
            <p className="font-mono text-xs tabular-nums text-muted-foreground">{detail}</p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function DecadesChartCard({ rows }: { rows: LabelCount[] }) {
  const chronological = useMemo(
    () => [...rows].sort((a, b) => a.label.localeCompare(b.label)),
    [rows],
  );
  const maxCount = Math.max(...rows.map((r) => r.count), 1);

  return (
    <Card className="surface-card md:col-span-2">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Release decades</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">No watched data yet.</p>
        ) : (
          <>
            <div className="flex h-44 items-end gap-1 sm:gap-4" aria-hidden="true">
              {chronological.map((row) => {
                const heightPct = Math.max(4, Math.round((row.count / maxCount) * 100));
                const isPeak = row.count === maxCount;
                return (
                  <div key={row.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                    <span
                      className={cn(
                        'font-mono text-xs tabular-nums',
                        isPeak ? 'font-bold text-primary' : 'font-semibold text-foreground',
                      )}
                    >
                      {row.count}
                    </span>
                    <div className="flex min-h-0 w-full flex-1 items-end justify-center">
                      <div
                        className={cn(
                          'w-full max-w-16 rounded-t-sm transition-[height] duration-200',
                          isPeak ? 'bg-primary' : 'bg-primary/45',
                        )}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-1 border-t border-border/60 pt-2 sm:gap-4" aria-hidden="true">
              {chronological.map((row) => (
                <span
                  key={row.label}
                  className="min-w-0 flex-1 text-center font-mono text-xs text-muted-foreground"
                >
                  <span className="sm:hidden">’{row.label.slice(2)}</span>
                  <span className="hidden sm:inline">{row.label}</span>
                </span>
              ))}
            </div>
            <table className="sr-only">
              <caption>Watched titles by release decade</caption>
              <thead>
                <tr>
                  <th>Decade</th>
                  <th>Titles</th>
                </tr>
              </thead>
              <tbody>
                {chronological.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Cool facts: most-watched cast, directors, creators, genres, and watch time. */
export default function WatchlistFacts() {
  const { watchlist, loading: libraryLoading } = useWatchlist();
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const [peopleTab, setPeopleTab] = useState<PeopleTab>('all');
  const [personQuery, setPersonQuery] = useState('');

  const creditsQuery = useQuery({
    queryKey: ['watchlist-credits-index'],
    queryFn: fetchWatchlistCreditsIndex,
    staleTime: 10 * 60_000,
  });

  const facts = useMemo(
    () => computeCoolFacts(watchlist, creditsQuery.data ?? new Map()),
    [watchlist, creditsQuery.data],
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
  const loading = libraryLoading || creditsQuery.isLoading;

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
  const handleDiaryTab = (next: DiarySubTab) => {
    if (next === 'diary') navigate('/watchlist/diary');
    else if (next === 'year') navigate('/watchlist/diary?tab=year');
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
      <div className="space-y-8 pb-8">
        <SegmentedControl label="Diary view" options={DIARY_SUB_TABS} value="stats" onChange={handleDiaryTab} />
        {creditsQuery.isError ? (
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
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <section
                  aria-labelledby="facts-total-label"
                  className="ambient-card gradient-metric-tile col-span-2 flex flex-col justify-between gap-6 border p-5 [container-type:inline-size] sm:p-6 lg:row-span-2"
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
                          color: 'hsl(var(--primary))',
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
                  value={facts.watchedShowsCount}
                  icon={<Tv className="h-4 w-4" aria-hidden="true" />}
                  detail={`${showHours.toLocaleString('en-GB')}h of episodes`}
                />
                <MetricTile
                  label="Series finished"
                  value={facts.completedShowsCount}
                  icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                  detail={facts.watchedShowsCount > 0 ? `${finishedPct}% of series started` : undefined}
                />
                <MetricTile
                  label="Episodes watched"
                  value={facts.watchedEpisodesCount}
                  icon={<ListVideo className="h-4 w-4" aria-hidden="true" />}
                  detail={episodesPerSeries > 0 ? `avg ${episodesPerSeries} per series` : undefined}
                />
              </div>

              {facts.mostWatchedShow || facts.longestWatchedMovie ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {facts.mostWatchedShow ? (
                    <RecordCard
                      label="Most binged series"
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

            <section aria-labelledby="facts-people-heading" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3">
                <div className="flex min-w-0 items-center gap-2">
                  <h2 id="facts-people-heading" className="text-[1.4rem] leading-tight">
                    <DotMatrixText text="PEOPLE & COLLABORATORS" size="sm" />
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
                  'grid grid-cols-1 gap-4',
                  peopleTab === 'all' ? 'lg:grid-cols-3' : 'max-w-3xl',
                )}
              >
                {(peopleTab === 'all' || peopleTab === 'cast') && (
                  <PersonLeaderboardCard
                    title="Most watched cast"
                    description="From the top three cast stored for each title."
                    icon={Users}
                    people={filteredCast}
                    expandedByDefault={peopleTab === 'cast' || normalizedPersonQuery.length > 0}
                    onSelectPerson={setSelectedPerson}
                  />
                )}
                {(peopleTab === 'all' || peopleTab === 'directors') && (
                  <PersonLeaderboardCard
                    title="Most watched directors"
                    icon={Clapperboard}
                    people={filteredDirectors}
                    expandedByDefault={peopleTab === 'directors' || normalizedPersonQuery.length > 0}
                    onSelectPerson={setSelectedPerson}
                  />
                )}
                {(peopleTab === 'all' || peopleTab === 'creators') && (
                  <PersonLeaderboardCard
                    title="Most watched creators"
                    icon={Tv}
                    people={filteredCreators}
                    expandedByDefault={peopleTab === 'creators' || normalizedPersonQuery.length > 0}
                    onSelectPerson={setSelectedPerson}
                  />
                )}
              </div>
            </section>

            <section aria-labelledby="facts-taste-heading" className="space-y-4">
              <div className="border-b border-border/50 pb-3">
                <h2 id="facts-taste-heading" className="text-[1.4rem] leading-tight">
                  <DotMatrixText text="TASTE, PLATFORMS & ERAS" size="sm" />
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card className="surface-card">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Top genres</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <BarList
                      emptyLabel="No watched data yet."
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
                          color: 'hsl(var(--primary))',
                        };
                      })}
                    />
                  </CardContent>
                </Card>

                <Card className="surface-card">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Top platforms</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <BarList
                      emptyLabel="No watched data yet."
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

        <PersonFilmographyDialog
          name={selectedPerson}
          open={selectedPerson !== null}
          onOpenChange={(open) => {
            if (!open) setSelectedPerson(null);
          }}
        />
      </div>
    </AppShell>
  );
}
