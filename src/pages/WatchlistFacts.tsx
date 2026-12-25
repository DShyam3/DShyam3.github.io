import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
  Star,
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
import { PosterCarousel } from '@/features/watchlist/components/PosterCarousel';
import { ImdbLogo, MetacriticLogo, RottenTomatoesLogo, TmdbLogo } from '@/features/watchlist/components/ScoreLogos';
import { SectionFailure } from '@/features/watchlist/components/SectionFailure';
import {
  computeCoolFacts,
  type CoolFactsRatingSource,
  type LabelCount,
  type RatedHighlight,
  type WatchedPersonStat,
} from '@/features/watchlist/cool-facts';
import { fetchWatchlistCreditsIndex } from '@/features/watchlist/cool-facts-query';
import { fetchTmdbPersonProfileUrl } from '@/features/watchlist/person-credits-query';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { useChoice } from '@/hooks/useChoice';
import { tabAddress } from '@/lib/last-address';
import { cn } from '@/lib/utils';

type DiarySubTab = 'diary' | 'year' | 'stats';
const DIARY_SUB_TABS: { key: DiarySubTab; label: string }[] = [
  { key: 'diary', label: 'DIARY' },
  { key: 'year', label: 'YEAR IN REVIEW' },
  { key: 'stats', label: 'STATS' },
];

type PeopleTab = 'all' | 'cast' | 'directors' | 'creators';

const RATING_SOURCE_TABS: readonly { key: CoolFactsRatingSource; label: string }[] = [
  { key: 'mine', label: 'My score' },
  { key: 'imdb', label: 'IMDb' },
  { key: 'tmdb', label: 'TMDB' },
  { key: 'rt', label: 'RT' },
  { key: 'metacritic', label: 'Metacritic' },
];

function RatingSourceBadge({ source, score }: { source: CoolFactsRatingSource; score: number }) {
  if (source === 'mine') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-foreground">
        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
        {score}/10
      </span>
    );
  }
  if (source === 'imdb') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-foreground">
        <ImdbLogo className="h-4 w-8" />
        {score.toFixed(1)}
      </span>
    );
  }
  if (source === 'tmdb') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-foreground">
        <TmdbLogo className="h-4 w-9" />
        {score.toFixed(1)}
      </span>
    );
  }
  if (source === 'rt') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-foreground">
        <RottenTomatoesLogo score={score} className="h-4 w-4" />
        {Math.round(score)}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-foreground">
      <MetacriticLogo className="h-4 w-4" />
      {Math.round(score)}
    </span>
  );
}

function HighestRatedSection({
  highestRated,
}: {
  highestRated: Record<CoolFactsRatingSource, RatedHighlight[]>;
}) {
  const availableTabs = RATING_SOURCE_TABS.filter((tab) => highestRated[tab.key].length > 0);
  const [activeSource, setPickedSource] = useChoice('scores', availableTabs.map((tab) => tab.key), availableTabs[0]?.key ?? 'mine');
  if (availableTabs.length === 0) return null;

  const items = highestRated[activeSource];

  return (
    <section aria-labelledby="facts-highest-rated-heading">
      <PosterCarousel
        ariaLabel="Highest rated watched"
        resetKey={activeSource}
        headerStart={
          <h2 id="facts-highest-rated-heading" className="text-[1.4rem] leading-tight">
            <DotMatrixText text="HIGHEST RATED WATCHED" size="sm" />
          </h2>
        }
        headerControls={
          <SegmentedControl
            label="Rating source"
            options={availableTabs}
            value={activeSource}
            onChange={setPickedSource}
          />
        }
      >
        {items.map((entry, idx) => (
          <li
            key={`${entry.category}:${entry.id}`}
            className={cn(
              'flex w-44 shrink-0 snap-start flex-col gap-4 rounded-2xl border bg-card p-3 shadow-card sm:w-48 lg:w-52',
              idx === 0 ? 'border-primary/60' : 'border-transparent',
            )}
          >
            <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-muted">
              {entry.imageUrl ? (
                <img
                  src={entry.imageUrl}
                  alt={entry.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                  {entry.category === 'Movies' ? <Film className="h-5 w-5" /> : <Tv className="h-5 w-5" />}
                </div>
              )}
              <span className="absolute left-2 top-2 rounded-full bg-background/90 px-2 py-1 font-mono text-xs font-semibold tabular-nums text-foreground shadow-sm">
                #{idx + 1}
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate font-serif text-sm font-semibold text-foreground" title={entry.title}>
                {entry.title}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {entry.year ?? (entry.category === 'Movies' ? 'Film' : 'Series')}
                </span>
                <RatingSourceBadge source={activeSource} score={entry.score} />
              </div>
            </div>
          </li>
        ))}
      </PosterCarousel>
    </section>
  );
}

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
  sm: { box: 'h-10 w-8', icon: 'h-4 w-4' },
  xl: { box: 'h-24 w-16', icon: 'h-6 w-6' },
} as const;

function PersonAvatar({
  name,
  fetchPhoto,
  size = 'sm',
  accent = false,
}: {
  name: string;
  fetchPhoto: boolean;
  size?: keyof typeof AVATAR_SIZE;
  accent?: boolean;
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
        className={cn(
          dims.box,
          'shrink-0 rounded-sm border bg-muted object-cover object-top',
          accent ? 'border-primary/45 shadow-sm' : 'border-border/60',
        )}
      />
    );
  }
  return (
    <span
      className={cn(
        dims.box,
        'flex shrink-0 items-center justify-center rounded-sm border bg-secondary',
        accent ? 'border-primary/35' : 'border-border/50',
      )}
    >
      <User className={cn(dims.icon, 'text-muted-foreground')} aria-hidden="true" />
    </span>
  );
}

/** Rank one gets the room: editorial portrait, big count, and poster strip. */
function LeaderSpotlight({
  person,
  onSelect,
}: {
  person: WatchedPersonStat;
  onSelect: (name: string) => void;
}) {
  const posters = person.sampleItems.filter((s) => s.imageUrl).slice(0, 5);
  const titles = person.titleCount === 1 ? 'title' : 'titles';

  return (
    <button
      type="button"
      onClick={() => onSelect(person.name)}
      aria-label={`Inspect ${person.name}, rank 1 (${person.titleCount} watched ${titles})`}
      className={cn(
        't-press group -mx-2 flex w-[calc(100%+1rem)] items-start gap-4 rounded-sm px-2 py-2 text-left transition-colors',
        '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/40',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <PersonAvatar name={person.name} fetchPhoto size="xl" accent />

      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block font-mono text-xs font-semibold tabular-nums text-primary">
              #1
            </span>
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

        {posters.length > 0 ? (
          <span className="flex items-center gap-1" aria-hidden="true">
            {posters.map((sample, idx) => (
              <img
                key={`${sample.title}-${idx}`}
                src={sample.imageUrl}
                alt=""
                title={sample.title}
                loading="lazy"
                className="h-10 w-7 shrink-0 rounded-sm border border-border/50 bg-muted object-cover"
              />
            ))}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function PersonRow({
  person,
  rank,
  onSelect,
}: {
  person: WatchedPersonStat;
  rank: number;
  onSelect: (name: string) => void;
}) {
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
      <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-foreground">
        {person.titleCount}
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
          <ol className="divide-y divide-border/50">
            {visiblePeople.map((person, index) => (
              <li
                key={person.name}
                className={cn(index === 0 && 'pb-2')}
              >
                {index === 0 ? (
                  <LeaderSpotlight person={person} onSelect={onSelectPerson} />
                ) : (
                  <PersonRow
                    person={person}
                    rank={index + 1}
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
      <CardContent className="relative flex items-center gap-4 p-4 sm:gap-6 sm:p-6">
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
  const totalCount = useMemo(() => rows.reduce((sum, r) => sum + r.count, 0), [rows]);
  const peakDecade = rows.reduce((best, r) => (r.count > best.count ? r : best), rows[0]);
  const [activeDecade, setActiveDecade] = useState<string | null>(null);
  const focused = activeDecade ? chronological.find((r) => r.label === activeDecade) ?? null : null;
  const maxBarPx = 144;

  return (
    <Card className="surface-card col-span-full">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Release decades</CardTitle>
          {focused ? (
            <span className="inline-flex min-h-6 items-center rounded-full border border-primary/40 bg-primary/10 px-3 font-mono text-xs tabular-nums text-foreground">
              {focused.label}: {focused.count} title{focused.count === 1 ? '' : 's'}
              {totalCount > 0 ? ` · ${Math.round((focused.count / totalCount) * 100)}%` : ''}
            </span>
          ) : peakDecade && peakDecade.count > 0 ? (
            <span className="inline-flex min-h-6 items-center rounded-full border border-border/60 bg-secondary/60 px-3 font-mono text-xs tabular-nums text-foreground">
              Peak: {peakDecade.label} · {peakDecade.count}
            </span>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">No watched data yet.</p>
        ) : (
          <>
            <div className="relative h-48">
              {/* Quiet horizontal reference rules behind the columns */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 top-6 flex flex-col justify-between"
              >
                <div className="border-t border-dashed border-border/40" />
                <div className="border-t border-dashed border-border/40" />
                <div className="border-t border-dashed border-border/40" />
                <div />
              </div>
              <div
                className="relative flex h-full items-end gap-2 sm:gap-4"
                role="group"
                aria-label="Watched titles by release decade"
              >
                {chronological.map((row) => {
                  const isPeak = row.count === maxCount && row.count > 0;
                  const isSelected = activeDecade === row.label;
                  const barPx =
                    row.count > 0 ? Math.max(6, Math.round((row.count / maxCount) * maxBarPx)) : 2;
                  const share = totalCount > 0 ? Math.round((row.count / totalCount) * 100) : 0;
                  return (
                    <button
                      key={row.label}
                      type="button"
                      onClick={() => setActiveDecade(isSelected ? null : row.label)}
                      aria-pressed={isSelected}
                      aria-label={`${row.label}: ${row.count} title${row.count === 1 ? '' : 's'} (${share}%)`}
                      className="group flex h-full !min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'font-mono text-xs leading-none tabular-nums transition-colors duration-200 motion-reduce:transition-none',
                          isPeak || isSelected
                            ? 'font-bold text-primary'
                            : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-foreground',
                        )}
                      >
                        {row.count}
                      </span>
                      <div
                        aria-hidden="true"
                        className={cn(
                          'w-full max-w-12 rounded-t-sm transition-colors duration-200 motion-reduce:transition-none',
                          isPeak || isSelected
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
            <div className="flex gap-2 border-t border-border/70 pt-2 sm:gap-4" aria-hidden="true">
              {chronological.map((row) => {
                const isPeak = row.count === maxCount && row.count > 0;
                const isSelected = activeDecade === row.label;
                return (
                  <span
                    key={row.label}
                    className={cn(
                      'min-w-0 flex-1 text-center font-mono text-xs',
                      isPeak || isSelected
                        ? 'font-semibold text-foreground'
                        : 'text-muted-foreground',
                    )}
                  >
                    <span className="sm:hidden">’{row.label.slice(2)}</span>
                    <span className="hidden sm:inline">{row.label}</span>
                  </span>
                );
              })}
            </div>
            {/* The box is hidden, not the table: a table ignores the 1px width and widens the page. */}
            <div className="sr-only">
              <table>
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
            </div>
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
  const { pathname } = useLocation();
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
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <section
                  aria-labelledby="facts-total-label"
                  className="ambient-card gradient-metric-tile col-span-2 flex flex-col justify-between gap-6 border p-4 [container-type:inline-size] sm:p-6 lg:row-span-2"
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
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4">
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

            <HighestRatedSection highestRated={facts.highestRated} />

            <section aria-labelledby="facts-people-heading" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-4">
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
                  peopleTab === 'all' ? 'lg:grid-cols-3 lg:max-xl:[html[data-display=larger]_&]:grid-cols-1' : 'max-w-3xl',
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
              <div className="border-b border-border/50 pb-4">
                <h2 id="facts-taste-heading" className="text-[1.4rem] leading-tight">
                  <DotMatrixText text="TASTE, PLATFORMS & ERAS" size="sm" />
                </h2>
              </div>

              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(18rem,calc(50%_-_0.5rem))),1fr))] gap-4">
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
