import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import { withWatchedDate } from './library-query';
import { refreshedSeasonsFrom } from './watchlist-sync';
import type { WatchlistItem } from './watchlist-types';

const day = (n: number) => `2026-03-0${n}T12:00:00.000Z`;
const show: WatchlistItem = {
  id: '7', title: 'Example', category: 'TV Shows', created_at: '', watched_at: day(5),
  seasons: [{ season_number: 1, episodes: [
    { id: 1, episode_number: 1, title: '', watched: true, watched_at: day(3) },
    { id: 7, episode_number: 2, title: '', watched: true, watched_at: day(5) },
  ] }],
};
const film: WatchlistItem = { id: '7', title: 'Film', category: 'Movies', created_at: '', watched: true, watched_at: day(5) };

describe('withWatchedDate', () => {
  it('moves the episode and the series latest watch, and leaves a film with the same id alone', () => {
    const [series, movie] = withWatchedDate([show, film], 'episode', [7], day(1), { last_activity_at: day(9) });
    expect(series.seasons![0].episodes.map((ep) => ep.watched_at)).toEqual([day(3), day(1)]);
    expect(series).toMatchObject({ watched_at: day(3), last_activity_at: day(9) });
    expect(movie).toBe(film);
  });
  it('moves a film, and leaves a series with the same id alone', () => {
    const [series, movie] = withWatchedDate([show, film], 'movie', [7], null, {});
    expect(series).toBe(show);
    expect(movie.watched_at).toBeNull();
  });
});

describe('refreshedSeasonsFrom', () => {
  it('keeps watch dates after a resync, in episode order', () => {
    const row = (id: number, episode_number: number, watched_at: string | null) =>
      ({ id, episode_number, title: null, watched: !!watched_at, watched_at, runtime: null, release_date: null });
    const [season] = refreshedSeasonsFrom([{ id: 1, season_number: 1, release_date: null, watched: false, trailer_key: null,
      tv_show_episodes: [row(2, 2, null), row(1, 1, day(3))] }]);
    expect(season.episodes.map((ep) => [ep.title, ep.watched_at])).toEqual([['Episode 1', day(3)], ['Episode 2', null]]);
  });
});
