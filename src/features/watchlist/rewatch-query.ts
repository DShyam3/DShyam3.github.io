import { useSyncExternalStore } from 'react';
import { onlineManager, queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Rewatch } from './rewatch';

const UNIQUE_VIOLATION = '23505';

/** Owner only: enable it for the admin alone. The key is not one that is kept on the device. */
export const rewatchesQuery = queryOptions({
  queryKey: ['watchlist', 'rewatches'],
  queryFn: async (): Promise<Rewatch[]> => {
    const read = await selectAllPages((from, to) => supabase
      .from('watchlist_rewatches')
      .select('id, movie_id, tv_show_id, season_number, watched_on, movies(title, poster, runtime), tv_shows(title, poster)', { count: 'exact' })
      .order('id', { ascending: true })
      .range(from, to), (row) => String(row.id));
    if (read.error) throw read.error;
    return read.data.map((row) => ({
      id: row.id,
      kind: row.movie_id === null ? 'show' : 'movie',
      titleId: String(row.movie_id ?? row.tv_show_id),
      seasonNumber: row.season_number,
      watchedOn: row.watched_on,
      title: (row.movies ?? row.tv_shows)?.title ?? '',
      poster: (row.movies ?? row.tv_shows)?.poster ?? null,
      runtime: row.movies?.runtime ?? null,
    }));
  },
});

type Target = Pick<Rewatch, 'kind' | 'titleId' | 'seasonNumber' | 'watchedOn'>;

/** 'already' when it is logged on that day: nothing is wrong. */
export async function logRewatch({ kind, titleId, seasonNumber, watchedOn }: Target): Promise<'logged' | 'already'> {
  const { error } = await supabase.from('watchlist_rewatches').insert({
    ...(kind === 'movie' ? { movie_id: Number(titleId) } : { tv_show_id: Number(titleId), season_number: seasonNumber }),
    watched_on: watchedOn,
  });
  if (error?.code === UNIQUE_VIOLATION) return 'already';
  if (error) throw error;
  return 'logged';
}

export async function moveRewatch(id: number, watchedOn: string): Promise<'moved' | 'already'> {
  const { error } = await supabase.from('watchlist_rewatches').update({ watched_on: watchedOn }).eq('id', id);
  if (error?.code === UNIQUE_VIOLATION) return 'already';
  if (error) throw error;
  return 'moved';
}

export async function deleteRewatch(id: number): Promise<void> {
  const { error } = await supabase.from('watchlist_rewatches').delete().eq('id', id);
  if (error) throw error;
}

const subscribeOnline = (changed: () => void) => onlineManager.subscribe(changed);

/** A rewatch is not queued, so its buttons wait for a connection. */
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine);
