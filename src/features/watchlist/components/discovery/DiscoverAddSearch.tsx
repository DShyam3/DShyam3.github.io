import { useEffect, useState } from 'react';
import { Loader2, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { findExistingTitle } from '@/features/watchlist/existing-title';
import type { LibraryType } from '@/features/watchlist/library-state';
import { newItemFromDetails } from '@/features/watchlist/new-item';
import { useTMDB } from '@/features/watchlist/useTMDB';
import type { TMDBResult } from '@/features/watchlist/useTMDB';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { todayLocal } from '@/features/watchlist/watched-when';
import { TmdbSearchDialog } from '@/features/watchlist/components/TmdbSearchDialog';
import { WatchedWhenMenu } from '@/features/watchlist/components/WatchedWhenMenu';

/** A direct lookup for titles that did not surface among Discover's suggestions. */
export function DiscoverAddSearch({ type }: { type: LibraryType }) {
  const { watchlist, loading: libraryLoading, addWatchlistItem } = useWatchlist();
  const { results, search, searchMulti, clearSearch, getPosterUrl, getMovieDetails, loading } = useTMDB();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<Set<string>>(new Set());

  const existingFor = (result: TMDBResult) => findExistingTitle(watchlist, result);

  const alreadyWatched = (result: TMDBResult) => {
    const existing = existingFor(result);
    if (!existing) return false;
    if (existing.category === 'Movies') return existing.watched === true;
    const aired = (existing.seasons ?? []).filter((season) => season.season_number > 0)
      .flatMap((season) => season.episodes)
      .filter((episode) => !!episode.release_date && episode.release_date.slice(0, 10) <= todayLocal());
    return aired.length > 0 && aired.every((episode) => episode.watched);
  };

  useEffect(() => {
    if (!open) {
      setQuery('');
      clearSearch();
      return;
    }
    if (query.trim().length < 2) return;
    const timer = setTimeout(() => {
      const yearMatch = query.match(/\((\d{4})\)\s*$/);
      const year = yearMatch ? Number(yearMatch[1]) : undefined;
      const title = query.replace(/\s*\(\d{4}\)\s*$/, '').trim();
      if (type === 'all') void searchMulti(title);
      else void search(title, type === 'tv' ? 'TV Shows' : 'Movies', year);
    }, 500);
    return () => clearTimeout(timer);
  }, [open, query, type, search, searchMulti, clearSearch]);

  const add = async (result: TMDBResult, watchedWhen: WatchedWhen) => {
    const key = `${result.media_type}-${result.id}`;
    if (libraryLoading || pending.has(key) || existingFor(result)) return;
    setPending((current) => new Set(current).add(key));
    try {
      const details = await getMovieDetails(result.id, result.media_type);
      if (!details) return;
      await addWatchlistItem(
        { ...newItemFromDetails(details, result.media_type === 'tv' ? 'TV Shows' : 'Movies'), watched: true },
        { seasons: details.seasons, watchedWhen },
      );
    } catch {
      // The watchlist mutation shows its own failure toast.
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  };

  return (
    <TmdbSearchDialog
      open={open}
      onOpenChange={setOpen}
      triggerLabel="Search watched titles"
      trigger={
        <Button variant="outline" className="h-auto min-h-14 w-full justify-start gap-3 rounded-xl border-transparent bg-card px-4 py-3 shadow-card text-left text-muted-foreground hover:text-foreground">
          <Search className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">Search for a film or series you watched…</span>
          <Plus className="h-4 w-4 shrink-0" />
        </Button>
      }
      title="Log a watched title"
      description="Pick a title and when you watched it."
      searchLabel={type === 'movie' ? 'Search films' : type === 'tv' ? 'Search series' : 'Search films and series'}
      placeholder={type === 'movie' ? 'Type a film name…' : type === 'tv' ? 'Type a series name…' : 'Type a film or series name…'}
      query={query}
      onQueryChange={(value) => { clearSearch(); setQuery(value); }}
      results={results}
      loading={loading}
      getPosterUrl={getPosterUrl}
      resultKey={(result) => `${result.media_type}-${result.id}`}
      isDisabled={(result) => pending.has(`${result.media_type}-${result.id}`) || !!existingFor(result)}
      renderActions={(result) => {
        if (existingFor(result)) return null;
        const key = `${result.media_type}-${result.id}`;
        const releaseDate = result.release_date || result.first_air_date;
        const notOutYet = !!releaseDate && releaseDate.slice(0, 10) > todayLocal();
        return (
          <div className="mt-4">
            <WatchedWhenMenu
              releaseDate={releaseDate || undefined}
              releaseText={result.media_type === 'tv' ? "On each episode's air date" : undefined}
              disabled={libraryLoading || notOutYet || pending.has(key)}
              onPick={(when) => { void add(result, when); }}
              size="default"
              className="min-h-11"
            >
              {libraryLoading ? 'Checking library…' : notOutYet ? 'Not out yet' : 'Seen it · choose when'}
            </WatchedWhenMenu>
          </div>
        );
      }}
      renderStatus={(result) => {
        const key = `${result.media_type}-${result.id}`;
        const existing = existingFor(result);
        return pending.has(key) ? (
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />Adding…
          </span>
        ) : existing ? (
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{alreadyWatched(result) ? 'Already watched' : 'Already in library'}</span>
        ) : null;
      }}
    />
  );
}
