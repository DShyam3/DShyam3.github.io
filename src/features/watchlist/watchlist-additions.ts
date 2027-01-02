/** Adding and removing titles and favourites. */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { invalidateWatchDerived } from './up-next-query';
import { EPISODE_SCORES_PATTERN } from './title-details-query';
import type { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import {
  normalizeEpisodeGroup,
  pickSeasonEpisodeGroup,
  shouldProbeEpisodeGroups,
  type NormalizedGroupSeason,
  type TmdbEpisodeGroupDetail,
  type TmdbEpisodeGroupSummary,
} from '../../../supabase/functions/_shared/episode-groups';
import type { TMDBDetails, TMDBSeasonDetails, TMDBSeasonSummary } from './tmdb-types';
import { missingCategoryColumns } from './category-schema';
import { isSameTitle, isScheduleFor, tmdbIdsOf, type TitleRef } from './title-ref';
import { scheduleQuery } from './useSchedule';
import { inChunks } from '@/lib/in-chunks';
import { watchlistRatingsQuery } from './ratings-query';
import { pickTrailerKey, TRAILER_VIDEO_PARAMS } from './trailer';
import { pickTmdbEpisodeScores } from './tmdb-score';
import { localNoonIso, setWatchedArgs } from './watched-when';
import { resolveFavouriteCategory, type TmdbFacts } from './favourite-category';
import { releaseYear } from './watchlist-utils';
import { fetchTMDBProxy, hasAirDate } from './watchlist-sync-helpers';
import type { QueryClient } from '@tanstack/react-query';
import type { Episode, Season, WatchlistItem, FavouriteItem, NewFavourite, AddWatchlistOptions } from './watchlist-types';

type Setter<T> = Dispatch<SetStateAction<T>>;

interface AdditionsContext {
  watchlist: WatchlistItem[];
  favourites: FavouriteItem[];
  setWatchlist: Setter<WatchlistItem[]>;
  setFavourites: Setter<FavouriteItem[]>;
  pendingAddKeys: ReadonlySet<string>;
  setPendingAddKeys: Setter<Set<string>>;
  loadedShowsRef: MutableRefObject<Set<string>>;
  queryClient: QueryClient;
  toast: ReturnType<typeof useToast>['toast'];
}

export function createAdditions({
  watchlist, favourites, setWatchlist, setFavourites, pendingAddKeys, setPendingAddKeys, loadedShowsRef,
  queryClient, toast,
}: AdditionsContext) {
  const addItemKey = (item: {
    tmdb_id?: number;
    title: string;
    category: string;
  }) => `${item.category}:${item.tmdb_id ?? item.title.toLowerCase()}`;

  const addWatchlistItem = async (
    item: Omit<WatchlistItem, 'id' | 'created_at'>,
    options: AddWatchlistOptions = {},
  ): Promise<boolean> => {
    const exists = watchlist.find(
      (i) =>
        (item.tmdb_id && i.category === item.category && tmdbIdsOf(i).includes(item.tmdb_id)) ||
        (i.title.toLowerCase() === item.title.toLowerCase() &&
          i.category === item.category),
    );
    if (exists) {
      if (!options.quiet) {
        toast({
          title: 'Already in Watchlist',
          description: `"${item.title}" is already in your ${item.category} list.`,
        });
      }
      return true;
    }

    const key = addItemKey(item);
    if (pendingAddKeys.has(key)) return false; // already in flight -- ignore double-click
    setPendingAddKeys((prev) => new Set(prev).add(key));

    // "Seen it" watched now: the insert trigger stamps watched_at. Any other
    // "when" inserts the rows unwatched and lets set_watched flip and date
    // them, the path Mark as watched takes in the Library -- the trigger
    // stamps now() on a watched insert with no date, so "unknown" could not
    // survive an insert.
    const laterWhen = item.watched === true && options.watchedWhen && options.watchedWhen.mode !== 'now'
      ? options.watchedWhen
      : undefined;
    // The rows are in by then, so nothing here may throw: the outer catch
    // would say "Failed to add" about a title that is there.
    const markAddedWatched = async (
      kind: 'episode' | 'movie',
      ids: number[],
      releaseDates: ReadonlyMap<number, string> = new Map(),
    ): Promise<boolean> => {
      if (!laterWhen || ids.length === 0) return true;
      try {
        // A picked day before something aired cannot be right (a series
        // that ran for years): those rows take their own air date instead.
        const pickedDay = laterWhen.mode === 'at' ? laterWhen.date : null;
        const airedLater = (id: number) => {
          const released = releaseDates.get(id)?.slice(0, 10);
          return pickedDay !== null && !!released && released > pickedDay;
        };
        const onWhen = ids.filter((id) => !airedLater(id));
        const onRelease = ids.filter(airedLater);
        const results = await Promise.all([
          onWhen.length > 0 ? supabase.rpc('set_watched', setWatchedArgs(kind, onWhen, true, laterWhen)) : null,
          onRelease.length > 0 ? supabase.rpc('set_watched', setWatchedArgs(kind, onRelease, true, { mode: 'release' })) : null,
        ]);
        const failed = results.find((r) => r?.error);
        if (failed?.error) throw failed.error;
        return true;
      } catch (error) {
        console.error(`Failed to mark "${item.title}" as watched:`, error);
        toast({
          title: 'Added, but not marked watched',
          description: `"${item.title}" is in your library. Mark it as watched from there.`,
          variant: 'destructive',
        });
        return false;
      }
    };

    try {
      if (item.category === 'Movies') {
        try {
          const payload = {
            title: item.title,
            platform: item.streaming_platform || 'Online',
            platforms: item.streaming_platforms ?? null,
            watch_links: item.watch_links ?? {},
            genre: item.genres?.join(', ') || null,
            poster: item.image_url || null,
            backdrop: item.backdrop_url || null,
            overview: item.description || null,
            tmdb_id: item.tmdb_id || null,
            release_date: item.release_date || null,
            announced: item.announced ?? false,
            cinema_facts: item.cinema_facts ?? null,
            runtime: item.runtime || null,
            release_year: item.year || null,
            trailer_key: item.trailer_key || null,
            directors: item.directors ?? null,
            top_cast: item.top_cast ?? null,
            imdb_id: item.imdb_id ?? null,
            tmdb_rating: item.tmdb_rating ?? null,
            tmdb_votes: item.tmdb_votes ?? null,
            collection_id: item.collection_id ?? null,
            collection_name: item.collection_name ?? null,
            // "Seen it" from discovery: straight to Finished.
            watched: item.watched === true && !laterWhen,
          };
          const firstInsert = await supabase.from('movies').insert({
            ...payload,
            genre_ids: item.genre_ids ?? null,
            original_language: item.original_language ?? null,
            origin_country: item.origin_country ?? null,
          }).select('id, watched, watched_at').single();
          const { data: inserted, error } = firstInsert.error && missingCategoryColumns(firstInsert.error.message)
            ? await supabase.from('movies').insert(payload).select('id, watched, watched_at').single()
            : firstInsert;
          if (error) throw error;
          const marked = await markAddedWatched(
            'movie',
            [inserted.id],
            item.release_date ? new Map([[inserted.id, item.release_date]]) : undefined,
          );
          if (!options.skipRefresh) {
            let watched = inserted.watched;
            let watchedAt = inserted.watched_at;
            if (laterWhen && marked) {
              const { data: updatedRow } = await supabase
                .from('movies')
                .select('watched, watched_at')
                .eq('id', inserted.id)
                .maybeSingle();
              if (updatedRow) {
                watched = updatedRow.watched;
                watchedAt = updatedRow.watched_at;
              }
            }
            const newMovie: WatchlistItem = {
              id: inserted.id.toString(),
              watched,
              watched_at: watchedAt,
              library_state: 'active',
              last_activity_at: new Date().toISOString(),
              title: item.title,
              category: 'Movies',
              description: item.description || undefined,
              descriptionLoaded: Boolean(item.description),
              year: item.year || undefined,
              runtime: item.runtime || undefined,
              genres: item.genres ?? [],
              genre_ids: item.genre_ids ?? null,
              original_language: item.original_language ?? null,
              origin_country: item.origin_country ?? null,
              image_url: item.image_url || undefined,
              backdrop_url: item.backdrop_url || undefined,
              link: item.tmdb_id ? `https://www.themoviedb.org/movie/${item.tmdb_id}` : undefined,
              tmdb_id: item.tmdb_id || undefined,
              release_date: item.release_date || undefined,
              announced: item.announced,
              cinema_facts: item.cinema_facts,
              created_at: item.release_date ? new Date(item.release_date).toISOString() : new Date().toISOString(),
              streaming_platform: payload.platform,
              streaming_platforms: payload.platforms,
              watch_links: payload.watch_links,
              trailer_key: item.trailer_key || undefined,
              directors: item.directors ?? undefined,
              top_cast: item.top_cast ?? undefined,
              imdb_id: item.imdb_id ?? undefined,
              tmdb_rating: item.tmdb_rating ?? undefined,
              tmdb_votes: item.tmdb_votes ?? undefined,
              collection_id: item.collection_id ?? undefined,
              collection_name: item.collection_name ?? undefined,
            };
            setWatchlist((prev) => [...prev, newMovie]);
            if (item.collection_id) {
              void queryClient.invalidateQueries({ queryKey: ['watchlist', 'library-collections'] });
            }
            if (watched) {
              void invalidateWatchDerived(queryClient);
            }
          }
          if (!options.quiet && marked) {
            toast({ title: 'Success', description: item.watched ? 'Film added as watched' : 'Movie added to watchlist' });
          }
          return true;
        } catch (error) {
          toast({
            title: 'Error',
            description: `Failed to add ${item.title}`,
            variant: 'destructive',
          });
          throw error;
        }
      } else if (item.category === 'TV Shows') {
        try {
          const payload = {
              title: item.title,
              platform: item.streaming_platform || 'Online',
              platforms: item.streaming_platforms ?? null,
              watch_links: item.watch_links ?? {},
              genre: item.genres?.join(', ') || null,
              poster: item.image_url || null,
              backdrop: item.backdrop_url || null,
              overview: item.description || null,
              tmdb_id: item.tmdb_id || null,
              release_date: item.release_date || null,
            announced: item.announced ?? false,
            cinema_facts: item.cinema_facts ?? null,
              status: item.series_status || 'Returning Series',
              tmdb_status: item.series_status ?? null,
              trailer_key: item.trailer_key || null,
              creators: item.creators ?? null,
              top_cast: item.top_cast ?? null,
              imdb_id: item.imdb_id ?? null,
              tmdb_rating: item.tmdb_rating ?? null,
              tmdb_votes: item.tmdb_votes ?? null,
          };
          const firstInsert = await supabase.from('tv_shows').insert({
            ...payload,
            genre_ids: item.genre_ids ?? null,
            original_language: item.original_language ?? null,
            origin_country: item.origin_country ?? null,
          }).select().single();
          const { data: show, error: showError } = firstInsert.error && missingCategoryColumns(firstInsert.error.message)
            ? await supabase.from('tv_shows').insert(payload).select().single()
            : firstInsert;

          if (showError) throw showError;

          let failedSeasonCount = 0;
          let detailsFailed = false;
          const airedEpisodeIds: number[] = [];
          const airedReleaseDates = new Map<number, string>();
          const insertedSeasons: Season[] = [];

          const now = new Date();
          const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          if (item.tmdb_id) {
            // The show row exists by now, so this must not reach the outer
            // catch: that says "Failed to add" about a row that is there,
            // never refetches it, and lets a retry insert it twice.
            const rawSeasons = options.seasons !== undefined
              ? options.seasons
              : (await fetchTMDBProxy<TMDBDetails>(
                `tv/${item.tmdb_id}`,
              ).catch((error) => {
                console.error(`Failed to load "${item.title}" from TMDB:`, error);
                detailsFailed = true;
                return {} as TMDBDetails;
              })).seasons || [];
            const validSeasons = rawSeasons.filter(
              // Skip Season 0 and seasons with no episodes
              (s) => s.season_number !== 0 && s.episode_count !== 0,
            );

            // When TMDB merges multiple seasons into a single long Season 1
            // (common for anime), check TMDB's episode groups for a Seasons split.
            let groupedSeasons: NormalizedGroupSeason[] | null = null;
            if (shouldProbeEpisodeGroups(rawSeasons)) {
              try {
                const egList = await fetchTMDBProxy<{ results?: TmdbEpisodeGroupSummary[] }>(
                  `tv/${item.tmdb_id}/episode_groups`,
                );
                const picked = pickSeasonEpisodeGroup(egList?.results, validSeasons[0]?.episode_count ?? 0);
                if (picked) {
                  const detail = await fetchTMDBProxy<TmdbEpisodeGroupDetail>(
                    `tv/episode_group/${picked.id}`,
                  );
                  groupedSeasons = normalizeEpisodeGroup(detail);
                  if (groupedSeasons) {
                    await supabase
                      .from('tv_shows')
                      .update({ tmdb_episode_group_id: picked.id })
                      .eq('id', show.id);
                  }
                }
              } catch (egError) {
                console.warn(`Episode groups lookup failed while adding "${item.title}":`, egError);
              }
            }

            const insertSeasonWithEpisodes = async (
              seasonNumber: number,
              releaseDate: string | null,
              trailerKey: string | null,
              trailerChecked: boolean,
              validEpisodes: {
                episode_number: number;
                name?: string;
                title?: string;
                runtime?: number | null;
                air_date?: string | null;
                release_date?: string | null;
                vote_average?: number | null;
                vote_count?: number | null;
              }[],
            ): Promise<boolean> => {
              const seasonPayload = {
                tv_show_id: show.id,
                season_number: seasonNumber,
                release_date: releaseDate,
                trailer_key: trailerKey,
                ...(trailerChecked ? { trailer_checked_at: new Date().toISOString() } : {}),
              };
              const firstSeasonInsert = await supabase
                .from('tv_show_seasons')
                .insert({
                  ...seasonPayload,
                  episodes_checked_at: new Date().toISOString(),
                })
                .select()
                .single();
              const { data: season, error: sErr } =
                firstSeasonInsert.error && /episodes_checked_at/i.test(firstSeasonInsert.error.message)
                  ? await supabase
                      .from('tv_show_seasons')
                      .insert(seasonPayload)
                      .select()
                      .single()
                  : firstSeasonInsert;
              if (sErr) return false;

              if (validEpisodes.length > 0) {
                const baseEps = validEpisodes.map((v) => {
                  const airDate = v.release_date ?? v.air_date ?? null;
                  return {
                    season_id: season.id,
                    episode_number: v.episode_number,
                    title: v.title ?? v.name ?? `Episode ${v.episode_number}`,
                    runtime: v.runtime || null,
                    release_date: airDate,
                    // "Seen it": every episode aired so far is watched; the
                    // season trigger follows from the episodes.
                    watched: !laterWhen && item.watched === true && !!airDate && airDate <= todayIso,
                  };
                });
                const eps = validEpisodes.map((v, idx) => ({
                  ...baseEps[idx],
                  ...pickTmdbEpisodeScores(v),
                }));
                const firstEpInsert = await supabase
                  .from('tv_show_episodes')
                  .insert(eps)
                  .select('id, episode_number, title, release_date, runtime, watched, imdb_id, imdb_rating, tmdb_rating, tmdb_votes');
                const { data: insertedEps, error: episodeError } =
                  firstEpInsert.error && EPISODE_SCORES_PATTERN.test(firstEpInsert.error.message)
                    ? await supabase
                        .from('tv_show_episodes')
                        .insert(baseEps)
                        .select('id, episode_number, title, release_date, runtime, watched')
                    : firstEpInsert;
                if (episodeError) throw episodeError;
                type InsertedEpisodeRow = {
                  id: number;
                  episode_number: number;
                  title: string | null;
                  release_date: string | null;
                  runtime: number | null;
                  watched: boolean | null;
                  imdb_id?: string | null;
                  imdb_rating?: number | null;
                  tmdb_rating?: number | null;
                  tmdb_votes?: number | null;
                };
                const insertedRows: InsertedEpisodeRow[] = insertedEps ?? [];
                const mappedEpisodes: Episode[] = insertedRows
                  .sort((a, b) => (a.episode_number || 0) - (b.episode_number || 0))
                  .map((ep) => {
                    if (ep.release_date && ep.release_date <= todayIso) {
                      airedEpisodeIds.push(ep.id);
                      airedReleaseDates.set(ep.id, ep.release_date);
                    }
                    return {
                      id: ep.id,
                      episode_number: ep.episode_number,
                      title: ep.title || `Episode ${ep.episode_number}`,
                      release_date: ep.release_date || undefined,
                      runtime: ep.runtime || undefined,
                      watched: ep.watched ?? undefined,
                      imdb_id: ep.imdb_id ?? undefined,
                      imdb_rating: ep.imdb_rating ?? undefined,
                      tmdb_rating: ep.tmdb_rating ?? undefined,
                      tmdb_votes: ep.tmdb_votes ?? undefined,
                    };
                  });
                insertedSeasons.push({
                  id: season.id,
                  season_number: season.season_number,
                  release_date: season.release_date || undefined,
                  trailer_key: season.trailer_key || undefined,
                  watched: mappedEpisodes.length > 0 && mappedEpisodes.every((ep) => ep.watched),
                  episodes: mappedEpisodes,
                });
              } else {
                // No valid episodes, remove the season
                await supabase.from('tv_show_seasons')
                  .delete()
                  .eq('id', season.id);
              }
              return true;
            };

            for (const batch of inChunks<NormalizedGroupSeason | TMDBSeasonSummary>(groupedSeasons ?? validSeasons, 4)) {
              const results = await Promise.all(batch.map(async (s) => {
                try {
                  if ('episodes' in s) {
                    return await insertSeasonWithEpisodes(s.season_number, s.release_date, null, false, s.episodes);
                  }
                  const sDetails = await fetchTMDBProxy<TMDBSeasonDetails>(
                    `tv/${item.tmdb_id}/season/${s.season_number}`,
                    { append_to_response: 'videos', ...TRAILER_VIDEO_PARAMS },
                  );
                  return await insertSeasonWithEpisodes(
                    s.season_number,
                    s.air_date || null,
                    pickTrailerKey(sDetails.videos?.results, s.season_number),
                    true,
                    (sDetails.episodes || []).filter(hasAirDate),
                  );
                } catch (seasonError) {
                  console.error(`Failed to sync season ${s.season_number} while adding "${item.title}":`, seasonError);
                  return false;
                }
              }));
              failedSeasonCount += results.filter((ok) => !ok).length;
            }
          }

          const marked = await markAddedWatched('episode', airedEpisodeIds, airedReleaseDates);
          if (!options.skipRefresh) {
            const airedIdSet = new Set(airedEpisodeIds);
            const finalSeasons = insertedSeasons
              .sort((a, b) => a.season_number - b.season_number)
              .map((season) => {
                if (!laterWhen || !marked || airedIdSet.size === 0) return season;
                const episodes = season.episodes.map((ep) =>
                  ep.id && airedIdSet.has(ep.id) ? { ...ep, watched: true } : ep,
                );
                return {
                  ...season,
                  episodes,
                  watched: episodes.length > 0 && episodes.every((ep) => ep.watched),
                };
              });
            const showIdStr = show.id.toString();
            loadedShowsRef.current.add(showIdStr);
            const watchedAt = marked && item.watched && airedEpisodeIds.length > 0
              ? (laterWhen?.mode === 'at'
                ? localNoonIso(laterWhen.date)
                : laterWhen?.mode === 'unknown'
                  ? null
                  : new Date().toISOString())
              : null;
            const newShow: WatchlistItem = {
              id: showIdStr,
              library_state: 'active',
              last_activity_at: new Date().toISOString(),
              watched_at: watchedAt,
              title: item.title,
              category: 'TV Shows',
              status: show.status || 'Plan to Watch',
              description: item.description || undefined,
              descriptionLoaded: Boolean(item.description),
              year: item.year || releaseYear(show.release_date),
              genres: item.genres ?? [],
              genre_ids: item.genre_ids ?? null,
              original_language: item.original_language ?? null,
              origin_country: item.origin_country ?? null,
              image_url: item.image_url || undefined,
              backdrop_url: item.backdrop_url || undefined,
              link: item.tmdb_id ? `https://www.themoviedb.org/tv/${item.tmdb_id}` : undefined,
              tmdb_id: item.tmdb_id || undefined,
              release_date: item.release_date || undefined,
              announced: item.announced,
              cinema_facts: item.cinema_facts,
              created_at: item.release_date ? new Date(item.release_date).toISOString() : new Date().toISOString(),
              streaming_platform: payload.platform,
              streaming_platforms: payload.platforms,
              watch_links: payload.watch_links,
              series_status: (show.status as WatchlistItem['series_status']) || undefined,
              trailer_key: item.trailer_key || undefined,
              creators: item.creators ?? undefined,
              top_cast: item.top_cast ?? undefined,
              imdb_id: item.imdb_id ?? undefined,
              tmdb_rating: item.tmdb_rating ?? undefined,
              tmdb_votes: item.tmdb_votes ?? undefined,
              episodesLoaded: true,
              seasons: finalSeasons,
            };
            setWatchlist((prev) => [...prev, newShow]);
            if (marked && item.watched && airedEpisodeIds.length > 0) {
              void invalidateWatchDerived(queryClient);
            }
          }
          // A failed mark has its own toast; a failed season still needs one.
          if (!marked && !detailsFailed && failedSeasonCount === 0) return true;
          if (options.quiet && !detailsFailed && failedSeasonCount === 0) return true;
          toast({
            title: 'Success',
            description:
              detailsFailed
                ? 'TV Show added (its seasons failed to load -- resync it to retry)'
                : failedSeasonCount > 0
                  ? `TV Show added (${failedSeasonCount} season${failedSeasonCount > 1 ? 's' : ''} failed to load -- resync it to retry)`
                  : 'TV Show added',
          });
          return true;
        } catch (error) {
          toast({
            title: 'Error',
            description: `Failed to add ${item.title}`,
            variant: 'destructive',
          });
          throw error;
        }
      }
      return false;
    } finally {
      setPendingAddKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const isAddPending = (item: {
    tmdb_id?: number;
    title: string;
    category: string;
  }) => pendingAddKeys.has(addItemKey(item));

  const removeWatchlistItem = async (ref: TitleRef) => {
    const itemToRemove = watchlist.find((item) => isSameTitle(item, ref));
    if (!itemToRemove) return;
    const prevSchedule = queryClient.getQueryData(scheduleQuery.queryKey);
    // Optimistically remove from both library and schedule caches; Postgres
    // ON DELETE CASCADE clears tv_show_seasons, tv_show_episodes,
    // weekly_schedule, and watchlist_ratings in one atomic DELETE.
    setWatchlist((prev) => prev.filter((item) => !isSameTitle(item, ref)));
    queryClient.setQueryData(scheduleQuery.queryKey, (prev) =>
      prev ? prev.filter((entry) => !isScheduleFor(entry, ref)) : prev,
    );
    try {
      const table = itemToRemove.category === 'TV Shows' ? 'tv_shows' : 'movies';
      const { data, error } = await supabase.from(table).delete().eq('id', Number(ref.id)).select('id').single();
      if (error || !data) throw error ?? new Error('Library deletion failed');
      void invalidateWatchDerived(queryClient);
      void queryClient.invalidateQueries({ queryKey: watchlistRatingsQuery.queryKey });
      if (itemToRemove.category === 'Movies') {
        void queryClient.invalidateQueries({ queryKey: ['watchlist', 'library-collections'] });
      }
      toast({ title: 'Success', description: 'Item removed' });
    } catch (error) {
      setWatchlist((prev) => (prev.some((item) => isSameTitle(item, ref)) ? prev : [...prev, itemToRemove]));
      const removed = prevSchedule?.filter((entry) => isScheduleFor(entry, ref));
      if (removed?.length) {
        queryClient.setQueryData(scheduleQuery.queryKey, (rows) =>
          rows && !rows.some((entry) => isScheduleFor(entry, ref)) ? [...rows, ...removed] : rows,
        );
      }
      console.error('Error removing item:', error);
      toast({
        title: 'Error',
        description: 'Failed to remove item',
        variant: 'destructive',
      });
    }
  };

  const addFavourite = async (item: NewFavourite) => {
    const exists = favourites.find(
      (f) =>
        (item.tmdb_id &&
          f.tmdb_id === item.tmdb_id &&
          f.media_type === item.media_type) ||
        ((!item.tmdb_id || !f.tmdb_id) && f.media_type === item.media_type && f.title.toLowerCase() === item.title.toLowerCase()),
    );
    if (exists) {
      toast({
        title: 'Already in Favourites',
        description: `"${item.title}" is already in your favourites.`,
      });
      return;
    }

    try {
      // A heart from a card or a detail has no TMDB facts to hand, and the
      // favourite's section is derived from them -- without this it files
      // under Others until the next facts refresh. A failed lookup keeps that
      // fallback rather than blocking the favourite.
      let facts: TmdbFacts = item.facts ?? {};
      const needsDetails =
        !facts.original_language ||
        facts.origin_country == null ||
        facts.genre_ids == null;
      if (needsDetails && item.tmdb_id) {
        const details = await fetchTMDBProxy<TMDBDetails>(`${item.media_type}/${item.tmdb_id}`).catch(() => null);
        if (details) {
          facts = {
            original_language: facts.original_language || details.original_language || null,
            origin_country:
              facts.origin_country ??
              (details.origin_country?.length
                ? details.origin_country
                : details.production_countries?.map((country) => country.iso_3166_1) ?? []),
            genre_ids:
              facts.genre_ids ??
              (details.genres?.map((genre) => genre.id).filter((id): id is number => typeof id === 'number') ?? []),
          };
        }
      }
      const { data: insertedFav, error } = await supabase
        .from('favourites')
        .insert({
          title: item.title,
          poster: item.poster || null,
          media_type: item.media_type,
          tmdb_id: item.tmdb_id || null,
          original_language: facts.original_language ?? null,
          origin_country: facts.origin_country ?? null,
          genre_ids: facts.genre_ids ?? null,
          // The fallback string, read back only for a row whose facts stay
          // thin. Resolved rather than left null so it always holds a real
          // bucket -- a null here would fall through to a different last
          // resort than the add dialog just advertised.
          category: item.category ?? resolveFavouriteCategory(facts),
        })
        .select('id, title, poster, media_type, tmdb_id, created_at, category, original_language, origin_country, genre_ids')
        .single();
      if (error || !insertedFav) throw error ?? new Error('Failed to add favourite');
      const insertedFacts: TmdbFacts = {
        original_language: insertedFav.original_language ?? null,
        origin_country: insertedFav.origin_country ?? null,
        genre_ids: insertedFav.genre_ids ?? null,
      };
      const newFav: FavouriteItem = {
        id: insertedFav.id.toString(),
        title: insertedFav.title,
        poster: insertedFav.poster || undefined,
        media_type: insertedFav.media_type as 'movie' | 'tv',
        tmdb_id: insertedFav.tmdb_id || undefined,
        created_at: insertedFav.created_at || new Date().toISOString(),
        category: resolveFavouriteCategory(insertedFacts, insertedFav.category),
        facts: insertedFacts,
      };
      setFavourites((prev) => [...prev, newFav]);
      // The About page's favourite cards read titles on their own key.
      void queryClient.invalidateQueries({ queryKey: ['favourites'] });
      toast({ title: 'Success', description: 'Added to favourites' });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add favourite',
        variant: 'destructive',
      });
      throw error;
    }
  };

  const removeFavourite = async (id: string) => {
    try {
      const { data: rows, error } = await supabase.from('favourites')
        .delete()
        .eq('id', parseInt(id))
        .select();
      if (error) throw error;
      const removed = favourites.find((f) => f.id === id);
      setFavourites((prev) => prev.filter((f) => f.id !== id));
      void queryClient.invalidateQueries({ queryKey: ['favourites'] });
      const putBack = async () => {
        // It may have been hearted again meanwhile, and nothing in the table refuses a second one.
        const { data: again, error: unread } = await supabase.from('favourites')
          .select('id').eq('media_type', rows[0].media_type).eq('title', rows[0].title).limit(1);
        if (again?.length) return;
        // The same row, so it keeps the date it was added.
        const { error: refused } = unread ? { error: unread } : await supabase.from('favourites').insert(rows);
        if (refused) {
          toast({ title: 'Could not put it back', variant: 'destructive' });
          return;
        }
        if (removed) setFavourites((prev) => [...prev, removed]);
        void queryClient.invalidateQueries({ queryKey: ['favourites'] });
      };
      toast({
        title: removed ? `${removed.title} removed from favourites` : 'Removed from favourites',
        action: rows.length ? { label: 'Undo', onClick: () => void putBack() } : undefined,
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to remove favourite',
        variant: 'destructive',
      });
    }
  };

  return {
    addWatchlistItem, isAddPending, removeWatchlistItem, addFavourite, removeFavourite,
  };
}
