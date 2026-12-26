import { describe, expect, it } from 'vitest';
import type { WatchlistItem } from './watchlist-types';
import { computeCoolFacts, type CreditsRow } from './cool-facts';

function makeMovie(overrides: Partial<WatchlistItem>): WatchlistItem {
  return {
    id: '1',
    title: 'Movie',
    category: 'Movies',
    watched: true,
    runtime: 120,
    year: 2022,
    genres: ['Action'],
    streaming_platform: 'Netflix',
    created_at: '2022-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('computeCoolFacts', () => {
  it('ranks most watched cast, directors, and creators across watched titles only', () => {
    const m1 = makeMovie({ id: '1', title: 'Film A', watched: true });
    const m2 = makeMovie({ id: '2', title: 'Film B', watched: true, runtime: 90, year: 2018 });
    const unwatched = makeMovie({ id: '3', title: 'Unwatched', watched: false });
    const show: WatchlistItem = {
      id: '10',
      title: 'Series A',
      category: 'TV Shows',
      year: 2024,
      genres: ['Drama'],
      streaming_platform: 'Prime Video',
      created_at: '2024-01-01T00:00:00Z',
      seasons: [
        {
          id: 1,
          season_number: 1,
          episodes: [
            { id: 1, episode_number: 1, title: 'Ep 1', watched: true, runtime: 50 },
            { id: 2, episode_number: 2, title: 'Ep 2', watched: true, runtime: 50 },
            { id: 3, episode_number: 3, title: 'Ep 3', watched: false, runtime: 50 },
          ],
        },
      ],
    };

    const credits = new Map<string, CreditsRow>([
      ['Movies:1', { key: 'Movies:1', directors: ['Dir A'], top_cast: ['Actor X', 'Actor Y'] }],
      ['Movies:2', { key: 'Movies:2', directors: ['Dir A'], top_cast: ['Actor X'] }],
      ['Movies:3', { key: 'Movies:3', directors: ['Dir B'], top_cast: ['Actor Z'] }],
      ['TV Shows:10', { key: 'TV Shows:10', creators: ['Creator C'], top_cast: ['Actor X', 'Actor Y'] }],
    ]);

    const facts = computeCoolFacts([m1, m2, unwatched, show], credits);

    expect(facts.watchedMoviesCount).toBe(2);
    expect(facts.watchedShowsCount).toBe(1);
    expect(facts.completedShowsCount).toBe(0);
    expect(facts.watchedEpisodesCount).toBe(2);
    expect(facts.totalWatchedMinutes).toBe(310);
    expect(facts.movieWatchedMinutes).toBe(210);
    expect(facts.showWatchedMinutes).toBe(100);
    expect(facts.averageMovieMinutes).toBe(105);
    expect(facts.longestWatchedMovie).toMatchObject({ title: 'Film A', minutes: 120, year: 2022 });
    expect(facts.mostWatchedShow).toMatchObject({ title: 'Series A', episodes: 2, minutes: 100 });
    expect(facts.topCast[0]).toMatchObject({ name: 'Actor X', titleCount: 3, movieCount: 2, showCount: 1, episodeCount: 2 });
    expect(facts.topCast[1]).toMatchObject({ name: 'Actor Y', titleCount: 2 });
    expect(facts.topDirectors.map((d) => d.name)).toEqual(['Dir A']);
    expect(facts.topCreators.map((c) => c.name)).toEqual(['Creator C']);
  });

  it('counts a series finished only when the Finished shelf holds it', () => {
    const completedShow: WatchlistItem = {
      id: '20',
      title: 'Finished Mini-Series',
      category: 'TV Shows',
      year: 2023,
      created_at: '2023-01-01T00:00:00Z',
      series_status: 'Ended',
      seasons: [
        {
          id: 1,
          season_number: 1,
          episodes: [
            { id: 1, episode_number: 1, title: 'Part 1', watched: true, runtime: 60, release_date: '2023-01-01' },
            { id: 2, episode_number: 2, title: 'Part 2', watched: true, runtime: 60, release_date: '2023-01-01' },
          ],
        },
      ],
    };

    const facts = computeCoolFacts([completedShow], new Map());
    expect(facts.watchedShowsCount).toBe(1);
    expect(facts.completedShowsCount).toBe(1);
    // Caught up with a series that is still running, or one stopped, is not finished.
    const others: WatchlistItem[] = [{ ...completedShow, series_status: 'Returning Series' }, { ...completedShow, library_state: 'stopped' }];
    expect(computeCoolFacts(others, new Map())).toMatchObject({ watchedShowsCount: 2, completedShowsCount: 0 });
    expect(facts.mostWatchedShow).toMatchObject({ title: 'Finished Mini-Series', episodes: 2, minutes: 120 });
    expect(facts.longestWatchedMovie).toBeNull();
  });

  it('ranks highest rated watched titles across My score, IMDb, TMDB, RT, and Metacritic', () => {
    const items: WatchlistItem[] = [
      {
        id: '1',
        title: 'Watched Classic',
        category: 'Movies',
        created_at: '2026-01-01',
        watched: true,
        personal_rating: 9.5,
        imdb_rating: 8.8,
        imdb_votes: 500_000,
        tmdb_rating: 8.4,
        tmdb_votes: 20_000,
        rt_score: 96,
        metascore: 91,
      },
      {
        id: '2',
        title: 'Tie Breaker Film',
        category: 'Movies',
        created_at: '2026-01-02',
        watched: true,
        personal_rating: 10,
        imdb_rating: 8.8,
        imdb_votes: 900_000,
        tmdb_rating: 8.6,
        tmdb_votes: 10_000,
        rt_score: 98,
        metascore: 88,
      },
      {
        id: '3',
        title: 'Unwatched Gem',
        category: 'Movies',
        created_at: '2026-01-03',
        watched: false,
        personal_rating: 10,
        imdb_rating: 9.9,
        tmdb_rating: 9.9,
        rt_score: 100,
        metascore: 100,
      },
    ];

    const facts = computeCoolFacts(items, new Map());
    expect(facts.highestRated.mine.map((x) => x.title)).toEqual(['Tie Breaker Film', 'Watched Classic']);
    expect(facts.highestRated.imdb.map((x) => x.title)).toEqual(['Tie Breaker Film', 'Watched Classic']);
    expect(facts.highestRated.tmdb.map((x) => x.title)).toEqual(['Tie Breaker Film', 'Watched Classic']);
    expect(facts.highestRated.rt.map((x) => x.title)).toEqual(['Tie Breaker Film', 'Watched Classic']);
    expect(facts.highestRated.metacritic.map((x) => x.title)).toEqual(['Watched Classic', 'Tie Breaker Film']);
  });
});
