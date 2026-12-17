import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { PAGE_ROWS } from '@/integrations/supabase/select-all-pages';
import { watchlistLibraryQuery } from './library-query';

const from = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));

const missingView = { data: null, error: { code: 'PGRST205', message: 'Could not find the table public.watchlist_tv_library in the schema cache' } };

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
      if (table === 'watchlist_tv_library') return missingView;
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
  expect(from.mock.calls.filter(([table]) => table === 'watchlist_tv_library')).toHaveLength(1);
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

const show = { id: 1, title: 'Specials', release_date: '2023-05-01', genre_ids: [35], tmdb_id: 100 };
const latest = '2026-03-01T11:30:00Z';
const packed = [4, 0, null, false, 2, [11, 12], [0, 1], [true, null], [latest, null], [0, null], [null, '2023-05-02']];
const legacy = { ...show, tv_show_seasons: [
  { id: 4, season_number: 0, release_date: null, watched: false, tv_show_episodes: [
    { id: 11, episode_number: 0, watched: true, watched_at: latest, runtime: 0, release_date: null },
    { id: 12, episode_number: 1, watched: null, watched_at: null, runtime: null, release_date: '2023-05-02' },
  ] },
] };

async function readShows(seasons?: unknown[]) {
  from.mockClear().mockImplementation((table: string) => ({
    select() { return this; },
    order() { return this; },
    async range() {
      if (table === 'watchlist_tv_library' && !seasons) return missingView;
      const data = table === 'watchlist_tv_library' ? [{ ...show, packed_seasons: seasons }] : table === 'tv_shows' ? [legacy] : [];
      return { data, count: data.length, error: null };
    },
  }));
  return (await new QueryClient().fetchQuery(watchlistLibraryQuery)).watchlist;
}

it('restores specials, zeroes, nullable fields and watch dates exactly like the nested read', async () => {
  const expected = await readShows();
  const actual = await readShows([packed]);
  expect(actual).toEqual(expected);
  expect(actual[0].watched_at).toBe(latest);
  expect(from).not.toHaveBeenCalledWith('tv_shows');
});

it('uses the entire packed season at the API row limit without a second lookup', async () => {
  const ids = Array.from({ length: PAGE_ROWS }, (_, i) => i + 1);
  const empty = ids.map(() => null);
  const [series] = await readShows([[4, 1, null, false, PAGE_ROWS, ids, ids, ids.map(() => true),
    [...empty.slice(1), latest], empty, empty]]);
  expect(series.seasons?.[0].episodes).toHaveLength(PAGE_ROWS);
  expect(series.watched_at).toBe(latest);
  expect(from).not.toHaveBeenCalledWith('watchlist_show_last_watched');
  expect(from).not.toHaveBeenCalledWith('tv_shows');
});

it.each([
  { column: 'episode numbers', index: 6, values: [1] },
  { column: 'duplicate IDs', index: 5, values: [11, 11] },
  { column: 'watched flags', index: 7, values: [true, 'false'] },
])('falls back to the complete nested read for invalid $column', async ({ index, values }) => {
  const expected = await readShows();
  const broken = packed.map((value, i) => i === index ? values : value);
  expect(await readShows([broken, [5, 1, null, false, 0, [], [], [], [], [], []]])).toEqual(expected);
  expect(from).toHaveBeenCalledWith('tv_shows');
});
