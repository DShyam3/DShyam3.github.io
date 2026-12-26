import { supabase } from '@/integrations/supabase/client';
import { isMissingRelation, selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Json, Tables } from '@/integrations/supabase/types';
import type { Season } from './watchlist-types';

export const TV_LIBRARY_COLUMNS = `id, title, announced, platform, platforms, watch_links, genre, genre_ids, original_language, origin_country, status, poster, release_date, tmdb_id, library_state, franchise, joined_shows,
  imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes, rt_id, metacritic_id`;

const integer = (value: Json): value is number => Number.isSafeInteger(value);
const flag = (value: Json): value is boolean | null => value === null || typeof value === 'boolean';
const date = (value: Json): value is string | null =>
  value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));

// The view orders each column by the same episode number and ID. A missing
// value would shift every later watch or rating onto the wrong episode.
function unpackSeasons(rows: Json, seasonIds: Set<number>, episodeIds: Set<number>) {
  if (!Array.isArray(rows)) return null;
  const seasons: Season[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 11) return null;
    const [id, season_number, release, watched, count, ...columns] = row;
    if (!integer(id) || seasonIds.has(id) || !integer(season_number) || !date(release) || !flag(watched)
      || !integer(count) || !columns.every((c): c is Json[] => Array.isArray(c) && c.length === count)) return null;
    seasonIds.add(id);
    const [ids, numbers, flags, stamps, runtimes, dates] = columns;
    const episodes: Season['episodes'] = [];
    for (let i = 0; i < count; i++) {
      const episodeId = ids[i], number = numbers[i], seen = flags[i], at = stamps[i], runtime = runtimes[i], air = dates[i];
      if (!integer(episodeId) || episodeIds.has(episodeId) || !integer(number) || !flag(seen)
        || !date(at) || !(runtime === null || integer(runtime)) || !date(air)) return null;
      episodeIds.add(episodeId);
      episodes.push({
        id: episodeId, episode_number: number, title: '', watched: seen, watched_at: at,
        runtime: typeof runtime === 'number' ? runtime : undefined, release_date: air ?? undefined,
      });
    }
    seasons.push({ id, season_number, release_date: release ?? undefined, watched, episodes });
  }
  return seasons;
}

export async function readTvLibrary() {
  const result = await selectAllPages((from, to) => supabase.from('watchlist_tv_library')
    .select(`${TV_LIBRARY_COLUMNS}, additional_franchises, last_activity_at, packed_seasons`, { count: 'exact' })
    .order('title').order('id').range(from, to), show => String(show.id));
  if (result.error) {
    if (isMissingRelation(result.error)) return null;
    throw result.error;
  }
  const seasonIds = new Set<number>();
  const episodeIds = new Set<number>();
  const data: (Omit<Tables<'watchlist_tv_library'>, 'packed_seasons'> & { seasons: Season[] })[] = [];
  for (const { packed_seasons, ...show } of result.data) {
    const seasons = unpackSeasons(packed_seasons, seasonIds, episodeIds);
    if (!seasons) return null;
    data.push({ ...show, seasons });
  }
  return { data, error: null, packed: true };
}
