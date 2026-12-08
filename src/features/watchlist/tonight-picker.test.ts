import { describe, expect, it } from 'vitest';
import type { WatchlistItem } from './WatchlistContext';
import { pickForTonight, tonightItemKey } from './tonight-picker';

function movie(overrides: Partial<WatchlistItem> & { id: string; title: string }): WatchlistItem {
  return {
    category: 'Movies',
    created_at: '2026-01-01T00:00:00Z',
    streaming_platform: 'Netflix',
    streaming_platforms: ['Netflix'],
    watched: false,
    library_state: 'active',
    release_date: '2022-05-01',
    year: 2022,
    runtime: 105,
    genre_ids: [878], // Sci-Fi
    original_language: 'en',
    imdb_rating: 7.5,
    ...overrides,
  };
}

function show(overrides: Partial<WatchlistItem> & { id: string; title: string }): WatchlistItem {
  return {
    category: 'TV Shows',
    created_at: '2026-01-01T00:00:00Z',
    streaming_platform: 'Apple TV+',
    streaming_platforms: ['Apple TV+'],
    library_state: 'active',
    release_date: '2023-01-01',
    year: 2023,
    genre_ids: [18],
    original_language: 'en',
    imdb_rating: 8.4,
    seasons: [
      {
        id: 1,
        season_number: 1,
        watched: false,
        release_date: '2023-01-01',
        episodes: [
          { id: 10, episode_number: 1, title: 'Ep 1', watched: true, runtime: 45, release_date: '2023-01-01' },
          { id: 11, episode_number: 2, title: 'Ep 2', watched: false, runtime: 42, release_date: '2023-01-08' },
        ],
      },
    ],
    ...overrides,
  };
}

describe('pickForTonight', () => {
  const today = new Date('2026-12-05T12:00:00Z');

  it('requires a playable episode and excludes undated announced films', () => {
    const weekly = show({ id: '2', title: 'Weekly' });
    weekly.seasons![0].episodes[1].release_date = '2026-12-09';
    const watchlist = [weekly, movie({ id: '3', title: 'In production', release_date: undefined, announced: true })];
    const options = { watchlist, favourites: [], subscribedPlatforms: null, today };
    expect(pickForTonight(options).picks).toEqual([]);
    expect(pickForTonight({ ...options, today: new Date(2026, 11, 9) }).picks[0].nextEpisodeLabel).toBe('S1E2');
  });

  it('leads with an in-progress series and fills remaining slots from To watch', () => {
    const items: WatchlistItem[] = [
      movie({ id: '1', title: 'Loved Sci-Fi', watched: true, personal_rating: 9, genre_ids: [878] }),
      show({ id: '2', title: 'Severance' }),
      movie({ id: '3', title: 'Short Sci-Fi', runtime: 88, imdb_rating: 8.2, genre_ids: [878] }),
      movie({ id: '4', title: 'Long Drama', runtime: 165, imdb_rating: 7.1, genre_ids: [18] }),
    ];

    const result = pickForTonight({
      watchlist: items,
      favourites: [],
      subscribedPlatforms: new Set(['Netflix', 'Apple TV+']),
      today,
    });

    expect(result.picks.map((p) => p.item.title)).toEqual(['Severance', 'Short Sci-Fi', 'Long Drama']);
    expect(result.picks[0].kind).toBe('continue');
    expect(result.picks[0].nextEpisodeLabel).toBe('S1E2');
    expect(result.picks[0].minutes).toBe(42);
    expect(result.picks[0].reason).toContain('Continue S1E2');
    expect(result.picks[0].reason).toContain('On Apple TV+');
  });

  it('filters strictly by maxMinutes and onlySubscribed', () => {
    const items: WatchlistItem[] = [
      movie({ id: '1', title: 'Short Subscribed', runtime: 85, streaming_platform: 'Netflix', streaming_platforms: ['Netflix'] }),
      movie({ id: '2', title: 'Short Unsubscribed', runtime: 80, streaming_platform: 'Paramount+', streaming_platforms: ['Paramount+'] }),
      movie({ id: '3', title: 'Long Subscribed', runtime: 140, streaming_platform: 'Netflix', streaming_platforms: ['Netflix'] }),
    ];

    const result = pickForTonight({
      watchlist: items,
      favourites: [],
      subscribedPlatforms: new Set(['Netflix']),
      maxMinutes: 90,
      onlySubscribed: true,
      today,
    });

    expect(result.picks.map((p) => p.item.title)).toEqual(['Short Subscribed']);
  });

  it('excludes paused, stopped, hidden, finished, upcoming, and snoozed titles', () => {
    const snoozed = movie({ id: '5', title: 'Snoozed Film' });
    const items: WatchlistItem[] = [
      movie({ id: '1', title: 'Hidden Film', library_state: 'hidden' }),
      movie({ id: '2', title: 'Stopped Film', library_state: 'stopped' }),
      show({ id: '3', title: 'Paused Show', library_state: 'paused' }),
      movie({ id: '4', title: 'Upcoming Film', release_date: '2027-06-01' }),
      snoozed,
      movie({ id: '6', title: 'Ready Film' }),
    ];

    const result = pickForTonight({
      watchlist: items,
      favourites: [],
      subscribedPlatforms: null,
      snoozedKeys: new Set([tonightItemKey(snoozed)]),
      today,
    });

    expect(result.picks.map((p) => p.item.title)).toEqual(['Ready Film']);
  });

  it('rotates picks when offset increments', () => {
    const items: WatchlistItem[] = [
      movie({ id: '1', title: 'Film A', imdb_rating: 9.0 }),
      movie({ id: '2', title: 'Film B', imdb_rating: 8.5 }),
      movie({ id: '3', title: 'Film C', imdb_rating: 8.0 }),
      movie({ id: '4', title: 'Film D', imdb_rating: 7.5 }),
    ];

    const first = pickForTonight({ watchlist: items, favourites: [], subscribedPlatforms: null, offset: 0, limit: 2, today });
    const second = pickForTonight({ watchlist: items, favourites: [], subscribedPlatforms: null, offset: 1, limit: 2, today });

    expect(first.picks.map((p) => p.item.title)).toEqual(['Film A', 'Film B']);
    expect(second.picks.map((p) => p.item.title)).toEqual(['Film C', 'Film D']);
  });
});
