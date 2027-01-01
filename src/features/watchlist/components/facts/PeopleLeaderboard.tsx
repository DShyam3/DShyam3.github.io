import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, User, Users } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';
import { type WatchedPersonStat } from '@/features/watchlist/cool-facts';
import { fetchTmdbPersonProfileUrl } from '@/features/watchlist/person-credits-query';
import { cn } from '@/lib/utils';

const INITIAL_PEOPLE_LIMIT = 5;
/** Avatars are a TMDB lookup each; only the top of every board asks for one. */
const AVATAR_FETCH_LIMIT = 6;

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

export function PersonLeaderboardCard({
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
      <CardHeader>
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
