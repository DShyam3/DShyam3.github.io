import type { ReactNode } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatScore, formatVoteCount } from '@/features/watchlist/tmdb-score';
import { ImdbLogo, MetacriticLogo, RottenTomatoesLogo, TmdbLogo } from './ScoreLogos';

/**
 * Compact score chips: the owner's own, then IMDb, Rotten Tomatoes, Metacritic
 * and TMDB. The external three come from OMDb (nightly sync), while TMDB comes
 * from the title's TMDB record.
 */
export function TitleScores({
  mine,
  imdbRating,
  imdbVotes,
  rtScore,
  metascore,
  tmdbRating,
  tmdbVotes,
  compact,
  average,
  className,
}: {
  /** The owner's own score, shown read-only (the admin edits it elsewhere). */
  mine?: number | null;
  imdbRating?: number;
  imdbVotes?: number;
  rtScore?: number;
  metascore?: number;
  tmdbRating?: number;
  tmdbVotes?: number;
  compact?: boolean;
  average?: boolean;
  className?: string;
}) {
  const chip = compact
    ? 'inline-flex items-center gap-1 rounded border border-border/60 bg-secondary/40 px-2 text-xs leading-5 text-muted-foreground tabular-nums'
    : 'inline-flex items-center gap-2 rounded-md border border-border/60 bg-secondary/40 px-2 py-1 text-xs text-muted-foreground tabular-nums';
  const parts: ReactNode[] = [];
  if (mine != null) {
    parts.push(
      <span key="mine" className={chip}>
        <Star aria-hidden="true" className="h-3.5 w-3.5 fill-primary text-primary" />
        <span className="font-medium text-foreground">My score {formatScore(mine)}</span>
        <span className="sr-only"> out of 10</span>
      </span>,
    );
  }
  if (imdbRating != null && imdbRating > 0) {
    parts.push(
      <span key="imdb" className={chip}>
        <ImdbLogo />
        <span className="font-medium text-foreground">{formatScore(imdbRating)}</span>
        {average && <span aria-hidden="true">avg</span>}
        {!compact && imdbVotes != null && <span>({formatVoteCount(imdbVotes)})</span>}
        <span className="sr-only">
          {average ? ' IMDb episode average out of 10' : ' IMDb out of 10'}
        </span>
      </span>,
    );
  }
  if (rtScore != null) {
    parts.push(
      <span key="rt" className={chip}>
        <RottenTomatoesLogo score={rtScore} />
        <span className="font-medium text-foreground">{rtScore}%</span>
        <span className="sr-only"> on Rotten Tomatoes</span>
      </span>,
    );
  }
  if (metascore != null) {
    parts.push(
      <span key="meta" className={chip}>
        <MetacriticLogo />
        <span className="font-medium text-foreground">{metascore}</span>
        <span className="sr-only"> Metacritic critics' score out of 100</span>
      </span>,
    );
  }
  if (tmdbRating != null && tmdbRating > 0) {
    parts.push(
      <span key="tmdb" className={chip}>
        <TmdbLogo />
        <span className="font-medium text-foreground">{formatScore(tmdbRating)}</span>
        {average && <span aria-hidden="true">avg</span>}
        {!compact && tmdbVotes != null && tmdbVotes > 0 && <span>({formatVoteCount(tmdbVotes)})</span>}
        <span className="sr-only">
          {average ? ' TMDB episode average out of 10' : ' TMDB out of 10'}
        </span>
      </span>,
    );
  }
  if (parts.length === 0) return null;
  return (
    <div className={cn('flex flex-wrap items-center', compact ? 'gap-1' : 'gap-2', className)}>
      {parts}
    </div>
  );
}
