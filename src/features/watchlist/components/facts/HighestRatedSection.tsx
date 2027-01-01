import { Film, Star, Tv } from '@/components/ui/icons';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { PosterCarousel } from '@/features/watchlist/components/PosterCarousel';
import { ImdbLogo, MetacriticLogo, RottenTomatoesLogo, TmdbLogo } from '@/features/watchlist/components/ScoreLogos';
import { SegmentedControl } from '@/components/shared/SegmentedControl';
import { type CoolFactsRatingSource, type RatedHighlight } from '@/features/watchlist/cool-facts';
import { useChoice } from '@/hooks/useChoice';
import { TitleLink } from '@/features/watchlist/components/TitleLink';
import { cn } from '@/lib/utils';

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
        <Star className="h-3.5 w-3.5 fill-current text-brass" aria-hidden="true" />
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

export function HighestRatedSection({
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
            <DotMatrixText text="Highest rated watched" size="sm" />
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
              'relative flex w-44 shrink-0 snap-start flex-col gap-4 rounded-2xl border bg-card p-3 shadow-card sm:w-48 lg:w-52',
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
                <TitleLink item={entry}>{entry.title}</TitleLink>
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
