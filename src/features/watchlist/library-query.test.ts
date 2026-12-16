import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { PAGE_ROWS } from '@/integrations/supabase/select-all-pages';
import { watchlistLibraryQuery } from './library-query';

const from = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));

it('starts both movie pages together and derives each series’ last watch from its episodes', async () => {
  const latest = '2026-12-10T10:00:00Z';
  const season = (season_number: number, ...dates: (string | null)[]) => ({
    season_number,
    tv_show_episodes: dates.map((watched_at, i) => ({ episode_number: i + 1, watched_at })),
  });
  const shows = [
    { id: 1, title: 'Dated', tv_show_seasons: [
      season(2, '2026-10-10T10:00:00Z'),
      season(1, null, latest, '2026-12-01T10:00:00Z'),
    ] },
    { id: 2, title: 'Undated', tv_show_seasons: [season(1, null)] },
  ];
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const offsets: number[] = [];
  const byShow = vi.fn(async () => ({ data: [{ tv_show_id: 2, last_watched_at: latest }], error: null }));
  from.mockImplementation((table: string) => ({
    select() { return this; },
    order() { return this; },
    in: byShow,
    async range(start: number) {
      if (table === 'movies') {
        offsets.push(start);
        if (!start) await first;
      }
      const data = table === 'tv_shows' ? shows : [];
      return { data, count: data.length, error: null };
    },
  }));

  const library = new QueryClient().fetchQuery(watchlistLibraryQuery);
  await vi.waitFor(() => expect(offsets).toContain(PAGE_ROWS));
  release();
  expect((await library).watchlist.map(show => show.watched_at)).toEqual([latest, null]);
  expect(from).not.toHaveBeenCalledWith('watchlist_show_last_watched');

  shows[1].tv_show_seasons = [season(1, ...Array<string | null>(PAGE_ROWS).fill(null))];
  const capped = await new QueryClient().fetchQuery(watchlistLibraryQuery);
  expect(byShow).toHaveBeenCalledWith('tv_show_id', [2]);
  expect(capped.watchlist[1].watched_at).toBe(latest);

  shows[1].tv_show_seasons[0].tv_show_episodes[0].watched_at = '2020-01-01T00:00:00Z';
  byShow.mockResolvedValueOnce({ data: [], error: { message: 'View unavailable' } });
  const unavailable = await new QueryClient().fetchQuery(watchlistLibraryQuery);
  expect(unavailable.watchlist.map(show => show.watched_at)).toEqual([latest, null]);
});
