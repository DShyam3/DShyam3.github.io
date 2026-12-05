import { describe, expect, it } from 'vitest';
import {
  buildEpisodeMatrix,
  buildFranchiseRatings,
  defaultRatingSource,
  ratingBand,
  type FranchiseRatingInput,
} from './rating-heatmap';
import type { Season } from './useWatchlist';

describe('ratingBand', () => {
  it('maps scores to the seven heatmap bands and unrated', () => {
    expect(ratingBand(9.7).id).toBe('absolute');
    expect(ratingBand(9.0).id).toBe('awesome');
    expect(ratingBand(8.3).id).toBe('great');
    expect(ratingBand(7.2).id).toBe('good');
    expect(ratingBand(6.5).id).toBe('average');
    expect(ratingBand(5.1).id).toBe('bad');
    expect(ratingBand(3.8).id).toBe('garbage');
    expect(ratingBand(null).id).toBe('unrated');
  });
});

describe('defaultRatingSource', () => {
  it('prefers IMDb, then RT, Metascore, TMDB, then Mine', () => {
    expect(defaultRatingSource({ imdb: 4, rt: 4, metascore: 4, tmdb: 8, mine: 2 })).toBe('imdb');
    expect(defaultRatingSource({ imdb: 0, rt: 3, metascore: 2, tmdb: 8, mine: 2 })).toBe('rt');
    expect(defaultRatingSource({ imdb: 0, rt: 0, metascore: 0, tmdb: 8, mine: 2 })).toBe('tmdb');
    expect(defaultRatingSource({ imdb: 0, rt: 0, metascore: 0, tmdb: 0, mine: 2 })).toBe('mine');
    expect(defaultRatingSource({ imdb: 0, rt: 0, metascore: 0, tmdb: 0, mine: 0 })).toBe('imdb');
  });
});

describe('buildEpisodeMatrix', () => {
  const seasons: Season[] = [
    { season_number: 0, episodes: [{ episode_number: 1, title: 'Special', imdb_rating: 9.9 }] },
    {
      season_number: 1,
      episodes: [
        { episode_number: 1, title: 'Pilot', imdb_rating: 8.1, tmdb_rating: 7.5 },
        { episode_number: 2, title: 'Ep 2', imdb_rating: 9.7, tmdb_rating: 9.0 },
        { episode_number: 3, title: 'Ep 3', imdb_rating: 6.9, tmdb_rating: 6.5 },
      ],
    },
    {
      season_number: 2,
      episodes: [
        { episode_number: 1, title: 'S2 Premiere', imdb_rating: 9.6, tmdb_rating: 8.8 },
        { episode_number: 2, title: 'S2 Mid', imdb_rating: 9.4, tmdb_rating: 8.5 },
        { episode_number: 3, title: 'S2 Low', imdb_rating: 7.1, tmdb_rating: 6.8 },
        { episode_number: 4, title: 'S2 Clipped', imdb_rating: 7.2, tmdb_rating: null },
      ],
    },
  ];

  it('places specials last, computes season and overall averages, and returns non-overlapping top 3 / bottom 3', () => {
    const matrix = buildEpisodeMatrix(seasons, 'imdb');
    expect(matrix.seasons).toEqual([1, 2, 0]);
    expect(matrix.maxEpisode).toBe(4);
    expect(matrix.totalCount).toBe(8);
    expect(matrix.ratedCount).toBe(8);
    expect(matrix.seasonAverages.get(1)).toBe(8.2);
    expect(matrix.seasonAverages.get(2)).toBe(8.3);
    expect(matrix.seasonAverages.get(0)).toBe(9.9);
    expect(matrix.top3.map((e) => `${e.code}:${e.score}`)).toEqual(['SP1:9.9', 'S1E2:9.7', 'S2E1:9.6']);
    expect(matrix.bottom3.map((e) => `${e.code}:${e.score}`)).toEqual(['S2E4:7.2', 'S2E3:7.1', 'S1E3:6.9']);
  });

  it('omits bottom 3 when fewer than 4 episodes are rated', () => {
    const small: Season[] = [
      { season_number: 1, episodes: [{ episode_number: 1, title: 'A', imdb_rating: 8.0 }, { episode_number: 2, title: 'B', imdb_rating: 9.0 }] },
    ];
    const matrix = buildEpisodeMatrix(small, 'imdb');
    expect(matrix.top3.map((e) => e.score)).toEqual([9.0, 8.0]);
    expect(matrix.bottom3).toEqual([]);
  });
});

describe('buildFranchiseRatings', () => {
  it('computes franchise average and non-overlapping top 3 / bottom 3', () => {
    const entries: FranchiseRatingInput[] = [
      { key: 'movie:1', index: 1, title: 'Part 1', year: '2001', watched: true, imdb_rating: 8.5 },
      { key: 'movie:2', index: 2, title: 'Part 2', year: '2003', watched: true, imdb_rating: 9.1 },
      { key: 'movie:3', index: 3, title: 'Part 3', year: '2005', watched: true, imdb_rating: 6.2 },
      { key: 'movie:4', index: 4, title: 'Part 4', year: '2007', watched: false, imdb_rating: 7.4 },
      { key: 'movie:5', index: 5, title: 'Part 5', year: '2009', watched: false, imdb_rating: null },
    ];
    const summary = buildFranchiseRatings(entries, 'imdb');
    expect(summary.ratedCount).toBe(4);
    expect(summary.totalCount).toBe(5);
    expect(summary.average).toBe(7.8);
    expect(summary.top3.map((e) => e.title)).toEqual(['Part 2', 'Part 1', 'Part 4']);
    expect(summary.bottom3.map((e) => e.title)).toEqual(['Part 3']);
  });
});
