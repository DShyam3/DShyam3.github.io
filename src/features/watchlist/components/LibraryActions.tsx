import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import { useWatchlist, type WatchlistItem } from '../useWatchlist';
import { libraryStatus, visibleLibraryFor, type LibraryState } from '../library-state';
import { describeWatchedAt } from '../watched-when';
import { tvFranchisesFromLinks } from '../franchise';
import { useTMDB } from '../useTMDB';
import { tvSeedIdsOf } from '../wikidata-cache-query';
import { WatchedWhenMenu } from './WatchedWhenMenu';
import { PersonalRating } from './PersonalRating';
import { FranchisePicker } from './FranchisePicker';

export function LibraryActions({ item }: { item: WatchlistItem }) {
  const { isAdmin } = useAuth();
  const { watchlist, setMovieWatched, setLibraryState, setFranchise, editAdditionalFranchise, setSeriesStatus, setPersonalRating, ratingsStatus, favourites, addFavourite, removeFavourite } = useWatchlist();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const { getTvSpinoffs } = useTMDB();

  // A show with no `franchise` of its own can still sit in a Wikidata
  // spin-off group (Gen V in The Boys). Same key and seeds as Franchises and
  // Discover, so the persisted answer is shared rather than asked again.
  // shortcut: third copy of this query; hoist it into wikidata-cache-query.ts
  // once the uncommitted edits to the other two callers land.
  const isShow = item.category === 'TV Shows';
  const visibleLibrary = useMemo(() => visibleLibraryFor(watchlist, isAdmin), [watchlist, isAdmin]);
  const tvSeedIds = useMemo(() => tvSeedIdsOf(visibleLibrary), [visibleLibrary]);
  const tvSpinoffs = useQuery({
    queryKey: ['watchlist', 'tv-spinoffs', 'v3', tvSeedIds],
    enabled: isAdmin && isShow && tvSeedIds.length > 0,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: () => getTvSpinoffs(tvSeedIds, { throwOnError: true }),
  });
  const tvFranchises = useMemo(
    () => (tvSpinoffs.data ? tvFranchisesFromLinks(tvSpinoffs.data, visibleLibrary) : []),
    [tvSpinoffs.data, visibleLibrary],
  );

  const ownFranchise = item.franchise?.trim() || null;
  const autoFranchise = isShow && !ownFranchise && item.tmdb_id != null
    ? tvFranchises.find((group) => group.entries.some((entry) => entry.key === `tv:${item.tmdb_id}`))?.name ?? null
    : null;
  const currentFranchise = ownFranchise ?? autoFranchise;

  const franchiseOptions = Array.from(
    new Set(
      watchlist
        .flatMap((w) => [w.franchise, ...(w.additional_franchises ?? [])].map((name) => name?.trim()))
        .filter((f): f is string => Boolean(f)),
    ),
  ).sort((a, b) => a.localeCompare(b));
  // Main picker only: naming a spin-off group there moves the show into it
  // (`tvFranchisesFromLinks`); as an Other franchise it would not join it.
  const mainFranchiseOptions = isShow
    ? [...new Set([...franchiseOptions, ...tvFranchises.map((group) => group.name.trim())])].sort((a, b) => a.localeCompare(b))
    : franchiseOptions;
  if (!isAdmin) return null;
  // Already on this title, so not offered or added again under Other franchises.
  const taken = [currentFranchise, ...(item.additional_franchises ?? [])].filter((name): name is string => Boolean(name));
  const isMovie = item.category === 'Movies';
  const unrated = item.personal_rating == null;
  const prompt = skipped || !unrated
    ? undefined
    : isMovie && item.watched
      ? 'Watched — rate it?'
      : !isMovie && libraryStatus(item) === 'Completed'
        ? 'Finished — rate the show?'
        : undefined;
  const mediaType = item.category === 'TV Shows' ? 'tv' : 'movie';
  const favourite = favourites.find((candidate) => candidate.media_type === mediaType && (item.tmdb_id ? candidate.tmdb_id === item.tmdb_id : candidate.title === item.title));
  const save = async (action: () => Promise<void>) => {
    // Menus stay enabled while saving, so focus can return to them after a
    // pick; a pick made meanwhile is dropped here instead.
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try { await action(); } catch { setFailed(true); } finally { setSaving(false); }
  };
  return (
    <section aria-label="Your history and rating" className="space-y-3 rounded-xl border border-border/60 bg-card p-3">
      {ratingsStatus === 'ready' ? (
        <PersonalRating
          label="Your overall rating"
          value={item.personal_rating}
          onChange={(rating) => setPersonalRating(item, rating)}
          prompt={prompt}
          onSkip={prompt ? () => setSkipped(true) : undefined}
        />
      ) : (
        // Until the scores are in, an unrated title may only look unrated.
        <p role="status" className="text-xs text-muted-foreground">
          {ratingsStatus === 'failed' ? 'Ratings could not load. Reload the page to try again.' : 'Loading your ratings…'}
        </p>
      )}
      <>
        <div className="flex flex-wrap gap-2">
          {item.category === 'Movies' && (item.watched ? (
            <Button size="sm" className="min-h-11" variant="secondary" disabled={saving} onClick={() => void save(() => setMovieWatched(item, false))}>Watched · undo</Button>
          ) : (
            // Asks when: just now, on its release date, date unknown or a
            // picked day, so a film seen years ago is not dated today.
            <WatchedWhenMenu releaseDate={item.release_date} disabled={saving} className="min-h-11" onPick={(when) => void save(() => setMovieWatched(item, true, when))}>
              Mark as watched
            </WatchedWhenMenu>
          ))}
          <Button size="sm" className="min-h-11" variant="outline" aria-pressed={!!favourite} disabled={saving} onClick={() => void save(() => {
            if (favourite) return removeFavourite(favourite.id);
            const hasFacts =
              item.genre_ids !== undefined ||
              item.original_language !== undefined ||
              item.origin_country !== undefined;
            return addFavourite({
              title: item.title,
              poster: item.image_url,
              media_type: mediaType,
              tmdb_id: item.tmdb_id,
              facts: hasFacts
                ? {
                    genre_ids: item.genre_ids ?? null,
                    original_language: item.original_language ?? null,
                    origin_country: item.origin_country ?? null,
                  }
                : undefined,
            });
          })}>
            <Heart className={favourite ? 'fill-current' : ''} />{favourite ? 'Favourited' : 'Favourite'}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          Library visibility
          <Select
            value={item.library_state ?? 'active'}
            onValueChange={(value) => { const state = value as LibraryState; void save(() => setLibraryState(item, state)); }}
          >
            <SelectTrigger aria-label="Library visibility" className={TRIGGER}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="active">In library</SelectItem>
              {item.category === 'TV Shows' && <SelectItem value="paused">Paused (out of Your Week)</SelectItem>}
              <SelectItem value="hidden">Hidden</SelectItem>
              <SelectItem value="stopped">Stopped watching</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {item.category === 'TV Shows' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            Series status
            <Select
              // '' rather than undefined keeps it controlled; Radix shows the placeholder for it.
              value={item.series_status ?? ''}
              onValueChange={(value) => void save(() => setSeriesStatus(item, value as NonNullable<WatchlistItem['series_status']>))}
            >
              <SelectTrigger aria-label="Series status" className={TRIGGER}>
                <SelectValue placeholder="Choose a status" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="Returning Series">Returning series</SelectItem>
                <SelectItem value="In Production">In production</SelectItem>
                <SelectItem value="Ended">Ended</SelectItem>
                <SelectItem value="Canceled">Canceled</SelectItem>
                {item.series_status === 'Cancelled' && <SelectItem value="Cancelled">Cancelled</SelectItem>}
              </SelectContent>
            </Select>
          </div>
        )}
        {item.category === 'TV Shows' && (
          <p className="text-xs text-muted-foreground">Kept until TMDB reports a different status.</p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          Franchise
          <div className="flex min-w-0 items-center gap-2">
            <FranchisePicker
              label="Franchise"
              placeholder="None"
              options={mainFranchiseOptions}
              current={currentFranchise}
              note={
                autoFranchise
                  ? `In ${autoFranchise} through Wikidata spin-offs. Pick another franchise to move it.`
                  : isShow && !ownFranchise && tvSpinoffs.isError
                    ? "Couldn't check Wikidata spin-off groups. Reload to try again."
                    : undefined
              }
              onPick={(name) => { if (name !== currentFranchise) void save(() => setFranchise(item, name)); }}
              className="min-w-44 max-w-full"
            />
            {item.franchise ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-11 px-3 text-xs"
                disabled={saving}
                onClick={() => void save(() => setFranchise(item, null))}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </div>
        <div className="space-y-2 text-xs text-muted-foreground">
          <p>Other franchises</p>
          {(item.additional_franchises ?? []).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {item.additional_franchises?.map((name) => (
                <Button
                  key={name}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11 max-w-full break-words text-left"
                  aria-label={`Remove ${name} from ${item.title}`}
                  disabled={saving}
                  onClick={() => void save(() => editAdditionalFranchise(item, name, false))}
                >
                  {name} <span aria-hidden="true">×</span>
                </Button>
              ))}
            </div>
          )}
          <FranchisePicker
            label="Add another franchise"
            placeholder="Add another franchise…"
            options={franchiseOptions.filter((name) => !taken.includes(name))}
            taken={taken}
            disabled={(item.additional_franchises?.length ?? 0) >= 20}
            onPick={(name) => void save(() => editAdditionalFranchise(item, name, true))}
            className="w-full"
          />
        </div>
        {item.category === 'Movies' && item.watched && (
          <p className="text-xs text-muted-foreground">{describeWatchedAt(item.watched_at, true)}</p>
        )}
        {failed && <p role="alert" className="text-xs text-destructive">Could not save this change. Please try again.</p>}
      </>
    </section>
  );
}

// 44px, as every control in this panel; sized to its label, not the row.
const TRIGGER = 'min-h-11 w-auto min-w-44 max-w-full rounded-lg border-border text-foreground';
