import { useEffect, useState } from 'react';
import { Loader2, Plus } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { TmdbSearchDialog } from './TmdbSearchDialog';
import { useTMDB } from '../useTMDB';
import { useWatchlist, type WatchlistItem } from '../useWatchlist';
import { tmdbIdsOf } from '../title-ref';
import { releaseYear } from '../watchlist-utils';

/** Finds the show TMDB lists a later season under, and joins it to this series. */
export function JoinShowDialog({ item }: { item: WatchlistItem }) {
  const { watchlist, joinShow } = useWatchlist();
  const { results, loading, search, clearSearch, getPosterUrl } = useTMDB();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [joining, setJoining] = useState<number | null>(null);

  useEffect(() => {
    if (!open || query.trim().length < 2) return;
    const timer = setTimeout(() => { void search(query, 'TV Shows'); }, 400);
    return () => clearTimeout(timer);
  }, [open, query, search]);

  // This series, and shows already joined to one. A title of its own can be joined.
  const taken = new Set([...tmdbIdsOf(item), ...watchlist.flatMap((title) => (title.joined_shows ?? []).map((show) => show.tmdb_id))]);

  // As join_tv_show numbers it: after every season and every joined show.
  const nextSeason = Math.max(1, ...(item.seasons ?? []).map((season) => season.season_number), ...(item.joined_shows ?? []).map((show) => show.first_season)) + 1;

  const join = async (tmdbId: number, name: string, date: string | undefined) => {
    const year = releaseYear(date);
    setJoining(tmdbId);
    try {
      await joinShow(item, { tmdb_id: tmdbId, title: year ? `${name} (${year})` : name });
      setOpen(false);
    } catch {
      // joinShow says what went wrong; the list stays open for another try.
    } finally {
      setJoining(null);
    }
  };

  return (
    <TmdbSearchDialog
      open={open}
      onOpenChange={(next) => {
        if (joining !== null) return;
        setOpen(next);
        clearSearch();
        setQuery(next ? item.title.replace(/\s*\(\d{4}\)\s*$/, '') : '');
      }}
      trigger={
        <button
          type="button"
          aria-label={`Add a season to ${item.title}`}
          className="inline-flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Season</span>
        </button>
      }
      triggerLabel="Add a season"
      title="Add a season"
      description={`Pick the show TMDB lists the next season of ${item.title} under.`}
      searchLabel="Listed as"
      placeholder="Type a series name…"
      query={query}
      onQueryChange={(value) => { clearSearch(); setQuery(value); }}
      results={results}
      loading={loading}
      getPosterUrl={getPosterUrl}
      resultKey={(result) => String(result.id)}
      isDisabled={(result) => joining !== null || taken.has(result.id)}
      renderActions={(result) => taken.has(result.id) ? null : (
        <Button
          variant="outline"
          disabled={joining !== null}
          onClick={() => { void join(result.id, result.name || result.title || '', result.first_air_date); }}
          aria-label={`Add ${result.name || result.title} as season ${nextSeason}`}
          className="mt-4 min-h-11 self-start"
        >
          {joining === result.id
            ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            : <Plus className="h-4 w-4" aria-hidden="true" />}
          Season {nextSeason}
        </Button>
      )}
    />
  );
}
