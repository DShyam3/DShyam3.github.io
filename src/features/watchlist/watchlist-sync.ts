/** The library sync, which runs on the server, and the favourite facts sync, which runs here. */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { EPISODE_SCORES_PATTERN, mapTitleDetailRow, titleDetailsQuery } from './title-details-query';
import type { useToast } from '@/hooks/use-toast';
import type { useCooldown } from '@/hooks/useCooldown';
import { supabase } from '@/integrations/supabase/client';
import { readFunctionError } from '@/lib/function-error';
import type { TMDBDetails } from './tmdb-types';
import { isSameTitle, titleKey, type TitleRef } from './title-ref';
import { resolveFavouriteCategory, type TmdbFacts } from './favourite-category';
import { librarySaves } from './library-saves';
import { releaseYear } from './watchlist-utils';
import type { LibraryState } from './library-state';
import {
  FAVOURITE_FACTS_BATCH,
  fetchTMDBProxy,
  getNextAutoSync,
  type ServerSyncResult,
} from './watchlist-sync-helpers';
import type { QueryClient } from '@tanstack/react-query';
import type { Season, WatchlistItem, FavouriteItem } from './watchlist-types';

type Setter<T> = Dispatch<SetStateAction<T>>;

interface SyncContext {
  watchlist: WatchlistItem[];
  favourites: FavouriteItem[];
  setWatchlist: Setter<WatchlistItem[]>;
  setFavourites: Setter<FavouriteItem[]>;
  syncing: boolean;
  setSyncing: Setter<boolean>;
  setSyncProgress: Setter<number | null>;
  setSyncStep: Setter<string | null>;
  setNextAutoSyncTime: Setter<string>;
  startSyncCooldown: ReturnType<typeof useCooldown>['start'];
  syncCancelRef: MutableRefObject<boolean>;
  loadedShowsRef: MutableRefObject<Set<string>>;
  loadedDescriptionsRef: MutableRefObject<Set<string>>;
  fetchData: () => Promise<void>;
  fetchSyncLog: () => Promise<void>;
  queryClient: QueryClient;
  toast: ReturnType<typeof useToast>['toast'];
}

interface RefreshedEpisodeRow {
  id: number;
  episode_number: number;
  title: string | null;
  watched: boolean | null;
  watched_at: string | null;
  runtime: number | null;
  release_date: string | null;
  imdb_id?: string | null;
  imdb_rating?: number | null;
  tmdb_rating?: number | null;
  tmdb_votes?: number | null;
}

interface RefreshedSeasonRow {
  id: number;
  season_number: number;
  release_date: string | null;
  watched: boolean | null;
  trailer_key: string | null;
  tv_show_episodes: RefreshedEpisodeRow[] | null;
}

/** A resynced series' seasons as the library holds them, watch dates included. */
export const refreshedSeasonsFrom = (rows: RefreshedSeasonRow[]): Season[] =>
  [...rows]
    .sort((a, b) => a.season_number - b.season_number)
    .map((season) => ({
      id: season.id,
      season_number: season.season_number,
      release_date: season.release_date || undefined,
      watched: season.watched ?? undefined,
      trailer_key: season.trailer_key || undefined,
      episodes: [...(season.tv_show_episodes ?? [])]
        .sort((a, b) => (a.episode_number || 0) - (b.episode_number || 0))
        .map((ep) => ({
          id: ep.id,
          episode_number: ep.episode_number,
          title: ep.title || `Episode ${ep.episode_number}`,
          release_date: ep.release_date || undefined,
          runtime: ep.runtime || undefined,
          watched: ep.watched ?? undefined,
          watched_at: ep.watched_at,
          imdb_id: ep.imdb_id ?? undefined,
          imdb_rating: ep.imdb_rating ?? undefined,
          tmdb_rating: ep.tmdb_rating ?? undefined,
          tmdb_votes: ep.tmdb_votes ?? undefined,
        })),
    }));

export function createSync({
  watchlist, favourites, setWatchlist, setFavourites, syncing, setSyncing, setSyncProgress, setSyncStep,
  setNextAutoSyncTime, startSyncCooldown, syncCancelRef, loadedShowsRef, loadedDescriptionsRef, fetchData,
  fetchSyncLog, queryClient, toast,
}: SyncContext) {
  /**
   * Runs the sync in the watchlist-cron-sync edge function -- the same code
   * the nightly job runs -- for the whole library or for one title.
   *
   * It used to run here, in the browser, through tmdb-proxy. That proxy
   * allows 60 requests a minute per IP and a library sync makes well over a
   * thousand, so a manual sync failed most titles by construction. The
   * function calls TMDB directly and enforces its own cooldown, which is
   * what actually stops a repeated press from spending the calls again.
   */
  const runServerSync = async (target?: WatchlistItem) => {
    if (syncing) return; // Prevent concurrent syncs
    setSyncing(true);
    setSyncProgress(null);
    setSyncStep(null);
    try {
      let data: ServerSyncResult | null = null;
      if (target) {
        const res = await supabase.functions.invoke<ServerSyncResult>(
          'watchlist-cron-sync',
          { body: { category: target.category, id: target.id } },
        );
        if (res.error) {
          const detail = await readFunctionError(res.error);
          toast({
            title: detail.status === 429 || detail.status === 409 ? 'Sync not run' : 'Error',
            description: detail.error ?? 'Sync failed',
            variant: 'destructive',
          });
          return;
        }
        data = res.data;
      } else {
        // Mirror pg_cron's 3-shard split so a manual full sync stays well
        // under the Edge Function CPU time limit.
        const MANUAL_SYNC_SHARDS = 3;
        const agg: ServerSyncResult = {
          itemsSynced: 0,
          itemsTotal: 0,
          durationMs: 0,
          failedTitles: [],
          changes: [],
          truncated: false,
        };
        for (let shard = 0; shard < MANUAL_SYNC_SHARDS; shard++) {
          setSyncStep(`${shard + 1}/${MANUAL_SYNC_SHARDS}`);
          const res = await supabase.functions.invoke<ServerSyncResult>(
            'watchlist-cron-sync',
            { body: { shard, shards: MANUAL_SYNC_SHARDS } },
          );
          if (res.error) {
            const detail = await readFunctionError(res.error);
            if (shard === 0 && detail.status !== 409) startSyncCooldown(detail.retry_after);
            toast({
              title: detail.status === 429 || detail.status === 409 ? 'Sync not run' : 'Error',
              description: detail.error ?? `Sync failed on part ${shard + 1}/${MANUAL_SYNC_SHARDS}`,
              variant: 'destructive',
            });
            if (shard > 0) await Promise.all([fetchData(), fetchSyncLog()]);
            return;
          }
          if (shard === 0) startSyncCooldown(res.data?.retry_after);
          agg.itemsSynced = (agg.itemsSynced ?? 0) + (res.data?.itemsSynced ?? 0);
          agg.itemsTotal = (agg.itemsTotal ?? 0) + (res.data?.itemsTotal ?? 0);
          agg.durationMs = (agg.durationMs ?? 0) + (res.data?.durationMs ?? 0);
          if (res.data?.failedTitles?.length) agg.failedTitles!.push(...res.data.failedTitles);
          if (res.data?.changes?.length) agg.changes!.push(...res.data.changes);
          if (res.data?.truncated) agg.truncated = true;
        }
        data = agg;
      }

      if (target) {
        const targetId = Number(target.id);
        const refreshOne = async () => {
          if (target.category === 'Movies') {
            const { data: movie } = await librarySaves.readAlone(() => supabase
              .from('movies')
              .select('id, title, platform, platforms, watch_links, genre, genre_ids, original_language, origin_country, release_year, poster, release_date, tmdb_id, runtime, watched, watched_at, library_state, collection_id, collection_name, announced, cinema_facts, overview, trailer_key, directors, top_cast, imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes, rt_id, metacritic_id')
              .eq('id', targetId)
              .maybeSingle());
            if (!movie) return;
            loadedDescriptionsRef.current.add(titleKey(target));
            setWatchlist((prev) =>
              prev.map((row) =>
                row.category === 'Movies' && row.id === target.id
                  ? {
                      ...row,
                      watched: movie.watched,
                      watched_at: movie.watched_at,
                      library_state: movie.library_state as LibraryState,
                      title: movie.title,
                      streaming_platform: movie.platform,
                      streaming_platforms: movie.platforms ?? null,
                      watch_links: (movie.watch_links && typeof movie.watch_links === 'object' ? movie.watch_links : {}) as Record<string, string>,
                      genres: movie.genre ? movie.genre.split(',').map((g: string) => g.trim()) : [],
                      genre_ids: movie.genre_ids ?? null,
                      original_language: movie.original_language ?? null,
                      origin_country: movie.origin_country ?? null,
                      year: movie.release_year || undefined,
                      runtime: movie.runtime || undefined,
                      image_url: movie.poster || undefined,
                      release_date: movie.release_date || undefined,
                      announced: movie.announced,
                      cinema_facts: mapTitleDetailRow(movie).cinema_facts,
                      description: movie.overview || '',
                      descriptionLoaded: true,
                      trailer_key: movie.trailer_key || undefined,
                      directors: movie.directors ?? undefined,
                      top_cast: movie.top_cast ?? undefined,
                      collection_id: movie.collection_id ?? undefined,
                      collection_name: movie.collection_name ?? undefined,
                      imdb_id: movie.imdb_id ?? undefined,
                      imdb_rating: movie.imdb_rating ?? undefined,
                      imdb_votes: movie.imdb_votes ?? undefined,
                      tmdb_rating: movie.tmdb_rating ?? undefined,
                      tmdb_votes: movie.tmdb_votes ?? undefined,
                      rt_score: movie.rt_score ?? undefined,
                      rt_id: movie.rt_id ?? undefined,
                      metacritic_id: movie.metacritic_id ?? undefined,
                      metascore: movie.metascore ?? undefined,
                    }
                  : row,
              ),
            );
          } else {
            const baseShowColumns = `id, title, platform, platforms, watch_links, genre, genre_ids, original_language, origin_country, status, poster, release_date, tmdb_id, library_state,
              announced, cinema_facts, overview, trailer_key, creators, top_cast, imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes, rt_id, metacritic_id`;
            const [showResult, { data: lastWatched }] = await librarySaves.readAlone(() => Promise.all([
              (async () => {
                const withEpScores = await supabase
                  .from('tv_shows')
                  .select(`${baseShowColumns},
                    tv_show_seasons (id, season_number, release_date, watched, trailer_key,
                      tv_show_episodes (id, episode_number, title, watched, watched_at, runtime, release_date, imdb_id, imdb_rating, tmdb_rating, tmdb_votes))`)
                  .eq('id', targetId)
                  .maybeSingle();
                if (!withEpScores.error || !EPISODE_SCORES_PATTERN.test(withEpScores.error.message)) {
                  return withEpScores;
                }
                return supabase
                  .from('tv_shows')
                  .select(`${baseShowColumns},
                    tv_show_seasons (id, season_number, release_date, watched, trailer_key,
                      tv_show_episodes (id, episode_number, title, watched, watched_at, runtime, release_date))`)
                  .eq('id', targetId)
                  .maybeSingle();
              })(),
              supabase
                .from('watchlist_show_last_watched')
                .select('last_watched_at')
                .eq('tv_show_id', targetId)
                .maybeSingle(),
            ]));
            const show = showResult.data;
            if (!show) return;
            loadedDescriptionsRef.current.add(titleKey(target));
            loadedShowsRef.current.add(target.id);
            const refreshedSeasons = refreshedSeasonsFrom(show.tv_show_seasons ?? []);
            setWatchlist((prev) =>
              prev.map((row) =>
                row.category === 'TV Shows' && row.id === target.id
                  ? {
                      ...row,
                      library_state: show.library_state as LibraryState,
                      watched_at: lastWatched?.last_watched_at ?? null,
                      title: show.title,
                      status: show.status || 'Plan to Watch',
                      series_status: show.status as WatchlistItem['series_status'],
                      streaming_platform: show.platform,
                      streaming_platforms: show.platforms ?? null,
                      watch_links: (show.watch_links && typeof show.watch_links === 'object' ? show.watch_links : {}) as Record<string, string>,
                      genres: show.genre ? show.genre.split(',').map((g: string) => g.trim()) : [],
                      genre_ids: show.genre_ids ?? null,
                      original_language: show.original_language ?? null,
                      origin_country: show.origin_country ?? null,
                      year: releaseYear(show.release_date),
                      image_url: show.poster || undefined,
                      release_date: show.release_date || undefined,
                      announced: show.announced,
                      cinema_facts: mapTitleDetailRow(show).cinema_facts,
                      description: show.overview || '',
                      descriptionLoaded: true,
                      trailer_key: show.trailer_key || undefined,
                      creators: show.creators ?? undefined,
                      top_cast: show.top_cast ?? undefined,
                      imdb_id: show.imdb_id ?? undefined,
                      imdb_rating: show.imdb_rating ?? undefined,
                      imdb_votes: show.imdb_votes ?? undefined,
                      tmdb_rating: show.tmdb_rating ?? undefined,
                      tmdb_votes: show.tmdb_votes ?? undefined,
                      rt_score: show.rt_score ?? undefined,
                      rt_id: show.rt_id ?? undefined,
                      metacritic_id: show.metacritic_id ?? undefined,
                      metascore: show.metascore ?? undefined,
                      episodesLoaded: true,
                      seasons: refreshedSeasons,
                    }
                  : row,
              ),
            );
          }
        };
        await Promise.all([refreshOne(), fetchSyncLog()]);
        // A library read already under way predates this sync.
        librarySaves.outdate();
        // The kept details hold this title's old synopsis and scores.
        void queryClient.invalidateQueries({ queryKey: titleDetailsQuery.queryKey, refetchType: 'none' });
      } else {
        await Promise.all([fetchData(), fetchSyncLog()]);
      }
      setNextAutoSyncTime(getNextAutoSync().toISOString());

      const itemsSynced = data?.itemsSynced ?? 0;
      const failedTitles = data?.failedTitles ?? [];
      const changes = data?.changes ?? [];
      const truncated = data?.truncated === true;
      const descriptionParts = [
        target && itemsSynced > 0
          ? `"${target.title}" resynced`
          : truncated
            ? `Stopped at the time limit after ${itemsSynced} of ${data?.itemsTotal ?? '?'} items -- run again for the rest`
            : `${itemsSynced} items synchronized`,
      ];
      if (changes.length > 0) {
        const preview = changes.slice(0, 3).join('; ');
        descriptionParts.push(
          changes.length > 3 ? `${preview}; +${changes.length - 3} more` : preview,
        );
      }
      if (failedTitles.length > 0) {
        const preview = failedTitles.slice(0, 3).join(', ');
        descriptionParts.push(
          `${failedTitles.length} failed: ${preview}${failedTitles.length > 3 ? ', ...' : ''}`,
        );
      }

      toast({
        title: truncated ? 'Sync Incomplete' : 'Sync Complete',
        description: descriptionParts.join(' — '),
        variant: failedTitles.length > 0 || truncated ? 'destructive' : undefined,
      });
    } finally {
      setSyncing(false);
      setSyncProgress(0);
      setSyncStep(null);
    }
  };

  const syncWatchlist = () => runServerSync();

  const syncSingleItem = async (ref: TitleRef) => {
    const item = watchlist.find((i) => isSameTitle(i, ref));
    if (!item || !item.tmdb_id) return;
    await runServerSync(item);
  };

  /**
   * Fills in the TMDB facts on favourites that have none, so their category
   * bucket can be derived rather than read from the string the old add-flow
   * froze into `category`.
   *
   * Capped per run because tmdb-proxy rate-limits to 60 requests a minute
   * and this loop would otherwise burn through that in seconds.
   *
   * "Has none" means all three columns are *null*, not empty -- which is why
   * the update below writes `[]` rather than null for an array TMDB had
   * nothing for. Without that distinction there is no value the sync can
   * write to mark such a row finished, so it would be re-fetched on every
   * run forever and, since `stale` keeps the query's order, permanently
   * occupy the head of the batch and starve every row behind it.
   */
  const syncFavouriteFacts = async () => {
    const withTmdbId = favourites.filter((f) => f.tmdb_id);
    const stale = withTmdbId.filter(
      (f) =>
        f.facts.original_language == null ||
        f.facts.origin_country == null ||
        f.facts.genre_ids == null,
    );

    if (stale.length === 0) {
      const unsyncable = favourites.length - withTmdbId.length;
      toast({
        title: 'Already up to date',
        description:
          unsyncable > 0
            ? `${unsyncable} has no TMDB id and cannot be synced.`
            : 'Every favourite carries its TMDB facts.',
      });
      return;
    }

    const batch = stale.slice(0, FAVOURITE_FACTS_BATCH);
    syncCancelRef.current = false;
    setSyncing(true);
    setSyncProgress(0);
    let synced = 0;
    let failed = 0;
    let attempted = 0;

    const CONCURRENCY = 5;
    const updatedFacts = new Map<string, TmdbFacts>();

    try {
      for (let i = 0; i < batch.length; i += CONCURRENCY) {
        if (syncCancelRef.current) break;
        const slice = batch.slice(i, i + CONCURRENCY);
        await Promise.all(
          slice.map(async (fav) => {
            attempted++;
            try {
              const details = await fetchTMDBProxy<TMDBDetails>(
                `${fav.media_type}/${fav.tmdb_id}`,
              ).catch((error) => {
                // TMDB no longer has this id. Empty facts retire the row; thrown,
                // it would stay stale and head every batch after this one.
                if (
                  error instanceof FunctionsHttpError &&
                  (error.context as Response).status === 404
                ) {
                  return {} as TMDBDetails;
                }
                throw error;
              });
              // The detail endpoints expand genres to objects; the derivation
              // wants ids, and TMDB never returns both shapes at once.
              const genreIds =
                details.genres
                  ?.map((g) => g.id)
                  .filter((id): id is number => typeof id === 'number') ?? [];
              const facts: TmdbFacts = {
                original_language: details.original_language ?? '',
                // Empty rather than null: see the note above on what marks a
                // row finished.
                origin_country: details.origin_country?.length ? details.origin_country : details.production_countries?.map((country) => country.iso_3166_1) ?? [],
                genre_ids: genreIds,
              };

              const { error } = await supabase
                .from('favourites')
                .update(facts)
                .eq('id', Number(fav.id));
              if (error) throw error;
              updatedFacts.set(fav.id, facts);
              synced++;
            } catch (error) {
              console.error(`Favourite facts sync failed for ${fav.title}:`, error);
              failed++;
            }
            setSyncProgress(Math.round((attempted / batch.length) * 100));
          }),
        );
      }

      if (updatedFacts.size > 0) {
        setFavourites((prev) =>
          prev.map((fav) => {
            const facts = updatedFacts.get(fav.id);
            if (!facts) return fav;
            return {
              ...fav,
              facts,
              category: resolveFavouriteCategory(facts, fav.category),
            };
          }),
        );
        void queryClient.invalidateQueries({ queryKey: ['favourites'] });
      }

      // Counts what is still stale, not what this batch left over: a failed
      // row is still stale, and reporting only `stale - batch` understates
      // the remainder by exactly the failures.
      const remaining = stale.length - synced;
      const cancelled = syncCancelRef.current;
      toast({
        title: cancelled
          ? 'Sync cancelled'
          : failed > 0
            ? 'Synced with errors'
            : 'Favourites synced',
        description: [
          `${synced} updated`,
          failed > 0 ? `${failed} failed` : null,
          remaining > 0 ? `${remaining} left -- run again` : null,
        ]
          .filter(Boolean)
          .join(', '),
        variant: failed > 0 ? 'destructive' : undefined,
      });
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncProgress(0), 1000);
    }
  };

  // Stops a favourite-facts sync between titles (see syncCancelRef above).
  const cancelSync = () => {
    syncCancelRef.current = true;
  };

  return {
    syncWatchlist, syncSingleItem, syncFavouriteFacts, cancelSync,
  };
}
