import { describe, expect, it } from 'vitest';
import { blendCurrentPicks, currentSources, fillMatches, MATCH_BATCHES, matchSources, shownCurrentFirst } from './current-picks';
import { LIKELY_SEEN_POOL_PAGES, LIKELY_SEEN_TOP_PAGES, admitWildcards, curateDiscovery, discoverySeeds, filmGroupsNeeded, forYouTiles, previewRecommendations, justLoggedSeeds, loggedStates, SEED_LIMITS, franchiseUpcomingItems, interleaveBySeed, interleaveFreshBySeed, interleaveUpcoming, keepFirstSeenOrder, keepHeldInPlace, LIKELY_SEEN_LANGUAGE_MIN_VOTES, likelySeenConsensus, likelySeenLanguage, likelySeenPoolPageItems, likelySeenPoolSources, likelySeenStillPaging, likelySeenTmdbPage, upcomingGenreParams, upcomingRelevanceScore, type DiscoveryItem } from './discovery';
import { buildTasteProfiles, tasteTitles } from './taste-profile';
import { hiddenFromSuggestionKeys, type DismissalAnswer, type DismissalAnswers } from './discovery-answers';
import type { FavouriteItem, WatchlistItem } from './watchlist-types';

const makeWatchlistItem = (overrides: Partial<WatchlistItem>): WatchlistItem => ({
  id: '1',
  title: 'Example Title',
  category: 'Movies',
  created_at: '2026-01-01T00:00:00Z',
  ...overrides,
});

const makeFavourite = (overrides: Partial<FavouriteItem>): FavouriteItem => ({
  id: 'fav-1',
  title: 'Example Favourite',
  media_type: 'movie',
  created_at: '2026-01-01T00:00:00Z',
  category: 'Hollywood',
  facts: {},
  ...overrides,
});

const makeDiscoveryItem = (overrides: Partial<DiscoveryItem>): DiscoveryItem => ({
  id: 100,
  title: 'Discovered Title',
  poster_path: null,
  overview: '',
  media: 'movie',
  reason: 'Upcoming UK cinema release',
  kind: 'upcoming',
  ...overrides,
});

// Week zero: the weekly rotation offset is 0, so order is the ranking itself.
const weekZero = new Date(0);

describe('discoverySeeds', () => {
  it('rotates recurring creators into the first page alongside the latest watch', () => {
    const favourites = Array.from({ length: 32 }, (_, i) => makeFavourite({
      tmdb_id: i + 1, media_type: 'tv', created_at: i < 30 ? '2025-01-01' : '2024-01-01',
    }));
    const shows = [31, 32, 33].map(id => makeWatchlistItem({
      id: String(id), tmdb_id: id, category: 'TV Shows', creators: id === 33 ? [] : ['Shared Creator'],
      watched_at: id === 33 ? '2026-12-01' : null,
      seasons: [{ season_number: 1, episodes: [{ title: 'Pilot', episode_number: 1, watched: true, release_date: '2026-01-01' }] }],
    }));
    const promoted = new Set<number>();
    for (let i = 0; i < 6; i++) {
      const seeds = discoverySeeds(shows, favourites, new Date(Date.UTC(2026, 11, 2 + i * 7)), 'tv');
      const first = seeds.slice(0, 4).map(s => s.id);
      expect(first).toContain(33);
      const credits = first.filter(id => id === 31 || id === 32);
      expect(credits).toHaveLength(1);
      promoted.add(credits[0]);
      expect(new Set(seeds.map(s => s.id)).size).toBe(33);
      expect(seeds).toHaveLength(33);
    }
    expect(promoted.size).toBe(2);
  });

  it('uses the season average unless the show has a rating, including for favourites', () => {
    const seasons = [4, 6].map((personal_rating, i) => ({ season_number: i + 1, personal_rating, episodes: [] }));
    const show = makeWatchlistItem({ title: 'Story', tmdb_id: 7, category: 'TV Shows', seasons });
    expect(discoverySeeds([show], [makeFavourite({ tmdb_id: 7, media_type: 'tv' })], weekZero)).toEqual([]);
    expect(discoverySeeds([{ ...show, personal_rating: 9 }], [], weekZero)[0])
      .toMatchObject({ reason: 'Because you rated Story 9/10', seen: true, limit: SEED_LIMITS.loved });
    const high = { ...show, seasons: seasons.map(s => ({ ...s, personal_rating: s.personal_rating + 4 })) };
    expect(discoverySeeds([high], [], weekZero)[0])
      .toMatchObject({ reason: 'Because you rated seasons of Story highly', seen: true, limit: SEED_LIMITS.loved });
  });

  it('keeps one recent watch in each weekly first batch without losing the rotated titles', () => {
    const favourites = Array.from({ length: 30 }, (_, i) => makeFavourite({ tmdb_id: i + 1 }));
    const items = [
      makeWatchlistItem({ tmdb_id: 42, watched: true, watched_at: '2026-11-30' }),
      makeWatchlistItem({ tmdb_id: 43, watched: true, watched_at: '2026-12-01', personal_rating: 6 }),
      makeWatchlistItem({ tmdb_id: 44, watched: true, watched_at: '2027-06-01' }),
    ];
    for (let i = 0; i < 6; i++) {
      const seeds = discoverySeeds(items, favourites, new Date(Date.UTC(2026, 11, 2 + i * 7)), 'movie');
      expect(seeds.slice(0, 4).map(s => s.id)).toContain(42);
      expect(new Set(seeds.map(s => s.id)).size).toBe(33);
      expect(seeds).toHaveLength(33);
    }
  });

  it('takes turns between scores, favourites and recent watches, then upcoming saves, then other saved titles', () => {
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'Good Show', category: 'TV Shows', tmdb_id: 20, personal_rating: 8 }),
      makeWatchlistItem({ id: '2', title: 'Great Movie', category: 'Movies', tmdb_id: 30, personal_rating: 9.5 }),
      makeWatchlistItem({ id: '3', title: 'Okay Movie', category: 'Movies', tmdb_id: 40, personal_rating: 6, watched: true, watched_at: '2026-11-01T00:00:00Z' }),
      makeWatchlistItem({ id: '4', title: 'Unrated Movie', category: 'Movies', tmdb_id: 50 }),
      makeWatchlistItem({ id: '5', title: 'Later Film', category: 'Movies', tmdb_id: 60, release_date: '2027-03-01' }),
      makeWatchlistItem({ id: '6', title: 'Sooner Film', category: 'Movies', tmdb_id: 70, release_date: '2026-12-01' }),
    ];
    const favourites: FavouriteItem[] = [
      makeFavourite({ id: 'f1', title: 'Old Fav', media_type: 'movie', tmdb_id: 10, created_at: '2025-01-01T00:00:00Z' }),
      makeFavourite({ id: 'f2', title: 'New Fav', media_type: 'tv', tmdb_id: 11, created_at: '2026-06-01T00:00:00Z' }),
    ];
    const today = new Date(2026, 10, 18, 12);
    const seeds = discoverySeeds(watchlist, favourites, today);
    // Fewer than 24 seeds all rotate weekly; compare as the cycle it is,
    // starting from the top score.
    const start = seeds.findIndex((seed) => seed.title === 'Great Movie');
    const cycle = [...seeds.slice(start), ...seeds.slice(0, start)];
    expect(cycle.map((seed) => seed.reason)).toEqual([
      'Because you rated Great Movie 9.5/10',
      'Because you favourited New Fav',
      'Because you watched Okay Movie',
      'Because you rated Good Show 8/10',
      'Because you favourited Old Fav',
      'Because you’re waiting for Sooner Film',
      'Because you’re waiting for Later Film',
      'Based on Unrated Movie in your library',
    ]);
    // Loved titles give six, seen ones four, titles only saved two.
    const limits = Object.fromEntries(seeds.map((seed) => [seed.title, [seed.limit, seed.seen]]));
    expect(limits).toEqual({
      'Great Movie': [SEED_LIMITS.loved, true],
      'New Fav': [SEED_LIMITS.loved, true],
      'Old Fav': [SEED_LIMITS.loved, true],
      'Okay Movie': [SEED_LIMITS.seen, true],
      'Good Show': [SEED_LIMITS.seen, true],
      'Sooner Film': [SEED_LIMITS.saved, false],
      'Later Film': [SEED_LIMITS.saved, false],
      'Unrated Movie': [SEED_LIMITS.saved, false],
    });
  });

  it('puts seen titles ahead of ones only saved among the rest of the library', () => {
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'A Saved', category: 'Movies', tmdb_id: 1 }),
      makeWatchlistItem({ id: '2', title: 'B Seen', category: 'Movies', tmdb_id: 2, watched: true }),
    ];
    expect(discoverySeeds(watchlist, [], weekZero).map((seed) => seed.title)).toEqual(['B Seen', 'A Saved']);
  });

  it('waits only for new titles; a series kept up with is watched, one with no date is saved', () => {
    const episodes = (next?: string) => [
      { title: 'Aired', episode_number: 1, watched: true, release_date: '2026-01-01' },
      ...(next ? [{ title: 'Next', episode_number: 2, release_date: next }] : []),
    ];
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'Returning Show', category: 'TV Shows', tmdb_id: 80, series_status: 'Returning Series', seasons: [{ season_number: 1, episodes: episodes('2026-12-01') }] }),
      makeWatchlistItem({ id: '2', title: 'Quiet Show', category: 'TV Shows', tmdb_id: 90, series_status: 'Returning Series', seasons: [{ season_number: 1, episodes: episodes() }] }),
      makeWatchlistItem({ id: '3', title: 'Next Season Show', category: 'TV Shows', tmdb_id: 95, seasons: [{ season_number: 1, episodes: episodes() }, { season_number: 2, episodes: [{ title: 'Out', episode_number: 1, release_date: '2026-06-01' }] }] }),
    ];
    const reasons = discoverySeeds(watchlist, [], new Date(2026, 10, 18, 12)).map((seed) => seed.reason);
    expect(reasons).not.toContain('Because you’re waiting for Returning Show');
    expect(reasons).toContain('Because you’re watching Returning Show');
    expect(reasons).toContain('Based on Quiet Show in your library');
    // Between seasons, on To watch, still counts as a show you are watching.
    expect(reasons).toContain('Because you’re watching Next Season Show');
    expect(reasons).not.toContain('Because you’re waiting for Quiet Show');
  });

  it('no longer starts from the alphabetically first favourite', () => {
    const favourites: FavouriteItem[] = [
      makeFavourite({ id: 'f1', title: '21 Jump Street', tmdb_id: 1, created_at: '2024-01-01T00:00:00Z' }),
      makeFavourite({ id: 'f2', title: 'Zodiac', tmdb_id: 2, created_at: '2026-01-01T00:00:00Z' }),
    ];
    expect(discoverySeeds([], favourites, weekZero)[0].title).toBe('Zodiac');
  });

  it('rotates the strong seeds week to week and keeps every seed reachable', () => {
    const favourites = Array.from({ length: 10 }, (_, index) =>
      makeFavourite({ id: `f${index}`, title: `Fav ${index}`, tmdb_id: index + 1, created_at: `2026-01-${String(10 + index).padStart(2, '0')}T00:00:00Z` }),
    );
    const week = 7 * 24 * 60 * 60 * 1000;
    const first = discoverySeeds([], favourites, weekZero);
    const next = discoverySeeds([], favourites, new Date(week));
    expect(next[0]).not.toEqual(first[0]);
    expect(new Set(next.map((seed) => seed.id))).toEqual(new Set(first.map((seed) => seed.id)));
  });

  it('filters seeds by type', () => {
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'Film', category: 'Movies', tmdb_id: 1 }),
      makeWatchlistItem({ id: '2', title: 'Show', category: 'TV Shows', tmdb_id: 2 }),
    ];
    expect(discoverySeeds(watchlist, [], weekZero, 'tv').map((seed) => seed.title)).toEqual(['Show']);
    expect(discoverySeeds(watchlist, [], weekZero, 'movie').map((seed) => seed.title)).toEqual(['Film']);
  });

  it('excludes low-rated, hidden, and stopped-watching items even if favourited', () => {
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'Low Rated', category: 'Movies', tmdb_id: 11, personal_rating: 5.5 }),
      makeWatchlistItem({ id: '2', title: 'Hidden Show', category: 'TV Shows', tmdb_id: 12, library_state: 'hidden', personal_rating: 10 }),
      makeWatchlistItem({ id: '3', title: 'Stopped Show', category: 'TV Shows', tmdb_id: 13, library_state: 'stopped', personal_rating: 9 }),
      makeWatchlistItem({ id: '4', title: 'Active Show', category: 'TV Shows', tmdb_id: 14, personal_rating: 7 }),
    ];
    const favourites: FavouriteItem[] = [
      makeFavourite({ id: 'f1', title: 'Hidden Show', media_type: 'tv', tmdb_id: 12 }),
      makeFavourite({ id: 'f2', title: 'Low Rated', media_type: 'movie', tmdb_id: 11 }),
    ];

    expect(discoverySeeds(watchlist, favourites, weekZero)).toEqual([
      { id: 14, media: 'tv', title: 'Active Show', reason: 'Based on Active Show in your library', limit: SEED_LIMITS.seen, seen: true },
    ]);
  });

  it('keeps movie and TV seeds separate when TMDB IDs collide', () => {
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'Movie 42', category: 'Movies', tmdb_id: 42, personal_rating: 9 }),
      makeWatchlistItem({ id: '2', title: 'Series 42', category: 'TV Shows', tmdb_id: 42, personal_rating: 8.5 }),
    ];

    const seeds = discoverySeeds(watchlist, [], weekZero);
    expect(seeds).toHaveLength(2);
    expect(seeds.map((seed) => `${seed.media}:${seed.id}`)).toEqual(['movie:42', 'tv:42']);
  });

  it('prioritises ratings and recent watches over franchise membership, using franchises to break ties', () => {
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'Recent Solo', category: 'Movies', tmdb_id: 1, watched: true, watched_at: '2026-11-20T00:00:00Z', release_date: '2026-01-01' }),
      makeWatchlistItem({ id: '2', title: 'Older Franchise', category: 'Movies', tmdb_id: 2, watched: true, watched_at: '2020-01-01T00:00:00Z', release_date: '2009-05-01', collection_id: 86119 }),
    ];

    const seeds = discoverySeeds(watchlist, [], weekZero);
    expect(seeds.map((seed) => seed.title)).toEqual(['Recent Solo', 'Older Franchise']);
    const rated = [
      makeWatchlistItem({ title: 'Solo', tmdb_id: 1, personal_rating: 10 }),
      makeWatchlistItem({ title: 'A tie', tmdb_id: 2, personal_rating: 8 }),
      makeWatchlistItem({ title: 'Franchise', tmdb_id: 3, personal_rating: 8, collection_id: 1 }),
    ];
    expect(discoverySeeds(rated, [], weekZero).map((seed) => seed.title)).toEqual(['Solo', 'Franchise', 'A tie']);
  });
});

describe('interleaveBySeed', () => {
  it('takes one from each seed in turn so no single title fills the page', () => {
    const items = [
      makeDiscoveryItem({ id: 1, seedKey: 'a' }),
      makeDiscoveryItem({ id: 2, seedKey: 'a' }),
      makeDiscoveryItem({ id: 3, seedKey: 'a' }),
      makeDiscoveryItem({ id: 4, seedKey: 'b' }),
      makeDiscoveryItem({ id: 5, seedKey: 'c' }),
    ];
    expect(interleaveBySeed(items).map((item) => item.id)).toEqual([1, 4, 5, 2, 3]);
  });

  it('caps each non-filler seed at MAX_SUGGESTIONS_PER_SEED while keeping filler uncapped', () => {
    const prolific = Array.from({ length: 6 }, (_, i) => makeDiscoveryItem({ id: i + 1, seedKey: 'tv:beef' }));
    const other = [makeDiscoveryItem({ id: 99, seedKey: 'tv:bb' })];
    const filler = Array.from({ length: 6 }, (_, i) => makeDiscoveryItem({ id: 200 + i, seedKey: 'filler:tv' }));

    const result = interleaveBySeed([...prolific, ...other]);
    expect(result.filter((i) => i.seedKey === 'tv:beef').map((i) => i.id)).toEqual([1, 2, 3, 4]);
    expect(result.filter((i) => i.seedKey === 'tv:bb')).toHaveLength(1);

    expect(interleaveBySeed(filler)).toHaveLength(6);
  });
});

describe('curateDiscovery', () => {
  it('excludes items already in watchlist, favourites, or dismissed while distinguishing movie and TV IDs', () => {
    const watchlist: WatchlistItem[] = [
      makeWatchlistItem({ id: '1', title: 'Saved Movie', category: 'Movies', tmdb_id: 500 }),
    ];
    const favourites: FavouriteItem[] = [
      makeFavourite({ id: 'f1', title: 'Saved Fav TV', media_type: 'tv', tmdb_id: 600 }),
    ];
    const dismissed = new Set(['movie:700']);

    const items: DiscoveryItem[] = [
      makeDiscoveryItem({ id: 500, media: 'movie', title: 'Saved Movie' }),
      makeDiscoveryItem({ id: 500, media: 'tv', name: 'TV With Same ID', title: undefined }),
      makeDiscoveryItem({ id: 600, media: 'tv', name: 'Saved Fav TV', title: undefined }),
      makeDiscoveryItem({ id: 700, media: 'movie', title: 'Dismissed Movie' }),
      makeDiscoveryItem({ id: 700, media: 'tv', name: 'Undismissed TV', title: undefined }),
      makeDiscoveryItem({ id: 800, media: 'movie', title: 'Fresh Movie' }),
      makeDiscoveryItem({ id: 800, media: 'movie', title: 'Duplicate Fresh Movie' }),
      makeDiscoveryItem({ id: 0, media: 'movie', title: 'Invalid ID' }),
      makeDiscoveryItem({ id: 900, media: 'movie', title: '' }),
    ];

    expect(curateDiscovery(items, watchlist, favourites, dismissed).map((item) => `${item.media}:${item.id}`)).toEqual([
      'tv:500',
      'tv:700',
      'movie:800',
    ]);
    expect(curateDiscovery(items, watchlist, favourites, dismissed, new Set(['movie:800'])).map((item) => `${item.media}:${item.id}`)).toEqual([
      'tv:500',
      'tv:700',
    ]);
  });
});

describe('interleaveUpcoming', () => {
  it('shows films and series within the first twelve even with a full movie source', () => {
    const films = Array.from({ length: 20 }, (_, index) => makeDiscoveryItem({ id: index + 1, media: 'movie' }));
    const series = Array.from({ length: 8 }, (_, index) => makeDiscoveryItem({ id: index + 1, media: 'tv' }));
    const mixed = interleaveUpcoming([...films, ...series]);
    expect(mixed.slice(0, 12).map((item) => `${item.media}:${item.id}`)).toEqual([
      'movie:1', 'tv:1', 'movie:2', 'tv:2', 'movie:3', 'tv:3',
      'movie:4', 'tv:4', 'movie:5', 'tv:5', 'movie:6', 'tv:6',
    ]);
    expect(mixed.filter((item) => item.media === 'movie')).toEqual(films);
    expect(mixed.filter((item) => item.media === 'tv')).toEqual(series);
    expect(new Set(mixed.map((item) => `${item.media}:${item.id}`)).size).toBe(28);
  });

  it('fills remaining places from the longer source and handles one or no media types', () => {
    const films = [makeDiscoveryItem({ id: 1 }), makeDiscoveryItem({ id: 2 }), makeDiscoveryItem({ id: 3 })];
    const series = [makeDiscoveryItem({ id: 1, media: 'tv' })];
    expect(interleaveUpcoming([...films, ...series])).toEqual([films[0], series[0], films[1], films[2]]);
    expect(interleaveUpcoming(films)).toEqual(films);
    expect(interleaveUpcoming(series)).toEqual(series);
    expect(interleaveUpcoming([])).toEqual([]);
  });

  it('keeps priority franchise upcoming items at the front before alternating general items, without breaking recommendations with shortReason', () => {
    const franchiseFilm = makeDiscoveryItem({ id: 90, media: 'movie', kind: 'upcoming', shortReason: 'In your franchise', reason: 'In your franchise · Johnny English Collection' });
    const franchiseShow = makeDiscoveryItem({ id: 91, media: 'tv', kind: 'upcoming', shortReason: 'In your franchise', reason: 'In your franchise · Example Universe' });
    const film = makeDiscoveryItem({ id: 1, media: 'movie', kind: 'upcoming' });
    const show = makeDiscoveryItem({ id: 2, media: 'tv', kind: 'upcoming' });
    expect(interleaveUpcoming([franchiseFilm, franchiseShow, film, show]).map((item) => `${item.media}:${item.id}`)).toEqual([
      'movie:90', 'tv:91', 'movie:1', 'tv:2',
    ]);
    // Recommendation items always carry shortReason and must still alternate movie/tv.
    const recMovie1 = makeDiscoveryItem({ id: 10, media: 'movie', kind: 'recommendation', shortReason: 'Widely watched' });
    const recMovie2 = makeDiscoveryItem({ id: 11, media: 'movie', kind: 'recommendation', shortReason: 'Widely watched' });
    const recTv1 = makeDiscoveryItem({ id: 20, media: 'tv', kind: 'recommendation', shortReason: 'Widely watched' });
    expect(interleaveUpcoming([recMovie1, recMovie2, recTv1]).map((item) => `${item.media}:${item.id}`)).toEqual([
      'movie:10', 'tv:20', 'movie:11',
    ]);
  });
});

describe('franchiseUpcomingItems', () => {
  it('turns dated future franchise instalments into priority Coming soon items sorted soonest first, ignoring past or undated ones', () => {
    const out = franchiseUpcomingItems(
      [
        {
          name: 'Johnny English Collection',
          entries: [
            { mediaType: 'movie', tmdbId: 1, title: 'Johnny English', releaseDate: '2003-04-11', posterPath: '/je1.jpg' },
            { mediaType: 'movie', tmdbId: 4, title: 'Johnny English 4', releaseDate: '2027-03-15', posterPath: '/je4.jpg' },
            { mediaType: 'movie', tmdbId: 5, title: 'Johnny English 5', releaseDate: null, posterPath: null },
          ],
        },
        {
          name: 'Dune Collection',
          entries: [
            { mediaType: 'movie', tmdbId: 10, title: 'Dune: Messiah', releaseDate: '2026-12-18', posterPath: '/dm.jpg' },
            // Duplicate of Johnny English 4 should be deduped.
            { mediaType: 'movie', tmdbId: 4, title: 'Johnny English 4', releaseDate: '2027-03-15', posterPath: '/je4.jpg' },
          ],
        },
      ],
      '2026-11-21',
    );
    expect(out.map((item) => item.id)).toEqual([10, 4]);
    expect(out[0]).toMatchObject({
      id: 10,
      media: 'movie',
      title: 'Dune: Messiah',
      release_date: '2026-12-18',
      poster_path: '/dm.jpg',
      kind: 'upcoming',
      shortReason: 'In your franchise',
      reason: 'In your franchise · Dune Collection',
    });
    expect(out[1]).toMatchObject({
      id: 4,
      reason: 'In your franchise · Johnny English Collection',
    });
  });
});

describe('likelySeenConsensus', () => {
  it('surfaces released titles recommended by 2+ independent library seeds and ignores future or single-seed items', () => {
    const today = new Date(2026, 10, 18);
    const items: DiscoveryItem[] = [
      makeDiscoveryItem({ id: 10, media: 'tv', name: 'The Sopranos', title: undefined, first_air_date: '1999-01-10', kind: 'recommendation', seedKey: 'tv:1', vote_count: 2500 }),
      makeDiscoveryItem({ id: 10, media: 'tv', name: 'The Sopranos', title: undefined, first_air_date: '1999-01-10', kind: 'recommendation', seedKey: 'tv:2', vote_count: 2500 }),
      makeDiscoveryItem({ id: 10, media: 'tv', name: 'The Sopranos', title: undefined, first_air_date: '1999-01-10', kind: 'recommendation', seedKey: 'tv:2', vote_count: 2500 }),
      makeDiscoveryItem({ id: 11, media: 'movie', title: 'Single Seed', release_date: '2020-01-01', kind: 'recommendation', seedKey: 'movie:1' }),
      makeDiscoveryItem({ id: 12, media: 'movie', title: 'Future Hit', release_date: '2027-01-01', kind: 'recommendation', seedKey: 'movie:1' }),
      makeDiscoveryItem({ id: 12, media: 'movie', title: 'Future Hit', release_date: '2027-01-01', kind: 'recommendation', seedKey: 'movie:2' }),
    ];

    const out = likelySeenConsensus(items, new Set(['tv:1', 'tv:2', 'movie:1', 'movie:2']), today, 2);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      id: 10,
      media: 'tv',
      shortReason: 'Like 2 you’ve watched',
      reason: 'Recommended by 2 titles you’ve watched',
    });
  });

  it('counts only seeds you have seen, and only widely watched titles', () => {
    const today = new Date(2026, 10, 18);
    const film = (id: number, seedKey: string, vote_count: number) =>
      makeDiscoveryItem({ id, title: `Film ${id}`, release_date: '2010-01-01', kind: 'recommendation', seedKey, vote_count });
    const items = [film(1, 'movie:a', 5000), film(1, 'movie:saved', 5000), film(2, 'movie:a', 80), film(2, 'movie:b', 80), film(3, 'movie:a', 5000), film(3, 'movie:b', 5000)];
    expect(likelySeenConsensus(items, new Set(['movie:a', 'movie:b']), today).map((item) => item.id)).toEqual([3]);
  });

  it('asks fewer votes of a series than of a film', () => {
    const today = new Date(2026, 10, 18);
    const rec = (id: number, media: 'movie' | 'tv', seedKey: string) =>
      makeDiscoveryItem({ id, media, title: `Title ${id}`, release_date: '2010-01-01', first_air_date: '2010-01-01', kind: 'recommendation', seedKey, vote_count: 300 });
    const items = [rec(1, 'movie', 'movie:a'), rec(1, 'movie', 'movie:b'), rec(2, 'tv', 'tv:a'), rec(2, 'tv', 'tv:b')];
    expect(likelySeenConsensus(items, new Set(['movie:a', 'movie:b', 'tv:a', 'tv:b']), today).map((item) => `${item.media}:${item.id}`)).toEqual(['tv:2']);
  });
});

describe('per-seed shares', () => {
  it('gives each seed its own share of a page', () => {
    const rec = (id: number, seedKey: string) => makeDiscoveryItem({ id, kind: 'recommendation', seedKey });
    const items = [...[1, 2, 3, 4, 5, 6, 7].map((id) => rec(id, 'movie:loved')), ...[11, 12, 13].map((id) => rec(id, 'movie:saved'))];
    const limitOf = (seedKey: string) => (seedKey === 'movie:loved' ? SEED_LIMITS.loved : SEED_LIMITS.saved);
    expect(interleaveFreshBySeed(items, new Set(), undefined, limitOf).map((item) => item.id)).toEqual([1, 11, 2, 12, 3, 4, 5, 6]);
    // Production always ranks by a score first; the shares must hold there too.
    expect(interleaveFreshBySeed(items, new Set(), () => 0, limitOf).map((item) => item.id)).toEqual([1, 11, 2, 12, 3, 4, 5, 6]);
  });
});

describe('justLoggedSeeds', () => {
  const today = new Date(2026, 10, 18, 12);
  const film = (overrides: Partial<WatchlistItem>) => makeWatchlistItem({ category: 'Movies', ...overrides });

  it('picks a newly high season score only once and respects a low show rating', () => {
    const show = (personal_rating: number) => makeWatchlistItem({
      title: 'Story', tmdb_id: 7, category: 'TV Shows', seasons: [{ season_number: 1, personal_rating, episodes: [] }],
    });
    const before = loggedStates([show(7)], today);
    expect(justLoggedSeeds(before, [show(9)], [], today)[0])
      .toMatchObject({ reason: 'Because you rated seasons of Story highly', seen: true, limit: SEED_LIMITS.loved });
    expect(justLoggedSeeds(loggedStates([show(9)], today), [show(9)], [], today)).toEqual([]);
    expect(justLoggedSeeds(before, [{ ...show(9), personal_rating: 4 }], [], today)).toEqual([]);
  });

  it('picks titles seen for the first time or newly rated 8 and up, nothing else', () => {
    const before = loggedStates([
      film({ id: '1', title: 'Was Saved', tmdb_id: 1 }),
      film({ id: '2', title: 'Rated Now', tmdb_id: 2, watched: true }),
      film({ id: '3', title: 'Already Loved', tmdb_id: 3, watched: true, personal_rating: 9 }),
      film({ id: '4', title: 'Still Saved', tmdb_id: 4 }),
    ], today);
    const now = [
      film({ id: '1', title: 'Was Saved', tmdb_id: 1, watched: true }),
      film({ id: '2', title: 'Rated Now', tmdb_id: 2, watched: true, personal_rating: 9 }),
      film({ id: '3', title: 'Already Loved', tmdb_id: 3, watched: true, personal_rating: 10 }),
      film({ id: '4', title: 'Still Saved', tmdb_id: 4 }),
      film({ id: '5', title: 'Added As Seen', tmdb_id: 5, watched: true }),
      film({ id: '6', title: 'Added Saved', tmdb_id: 6 }),
      film({ id: '7', title: 'Seen But Disliked', tmdb_id: 7, watched: true, personal_rating: 4 }),
    ];
    expect(justLoggedSeeds(before, now, [], today).map((seed) => [seed.title, seed.reason, seed.limit])).toEqual([
      ['Was Saved', 'Because you just watched Was Saved', SEED_LIMITS.seen],
      ['Rated Now', 'Because you rated Rated Now 9/10', SEED_LIMITS.loved],
      ['Added As Seen', 'Because you just watched Added As Seen', SEED_LIMITS.seen],
    ]);
  });
});

describe('keepFirstSeenOrder', () => {
  it('lets new preferences fill a vacancy while keeping displayed tiles in place', () => {
    const seen = new Map<string, number>();
    const show = (ids: string[]) => keepFirstSeenOrder(ids, id => id, seen, 2);
    expect(show(['a', 'b', 'c', 'd'])).toEqual(['a', 'b']);
    expect([...seen.keys()]).toEqual(['a', 'b']);
    expect(show(['d', 'c', 'b'])).toEqual(['b', 'd']);
  });

  const key = (item: { id: string }) => item.id;

  it('keeps titles already shown in place as new ones arrive', () => {
    const seen = new Map<string, number>();
    expect(keepFirstSeenOrder([{ id: 'b' }, { id: 'a' }], key, seen).map(key)).toEqual(['b', 'a']);
    // A later page ranks `c` first; it still goes after what was on screen.
    expect(keepFirstSeenOrder([{ id: 'c' }, { id: 'a' }, { id: 'b' }], key, seen).map(key)).toEqual(['b', 'a', 'c']);
  });

  it('closes the gap when a title leaves, and remembers it if it returns', () => {
    const seen = new Map<string, number>();
    keepFirstSeenOrder([{ id: 'a' }, { id: 'b' }, { id: 'c' }], key, seen);
    expect(keepFirstSeenOrder([{ id: 'c' }, { id: 'a' }], key, seen).map(key)).toEqual(['a', 'c']);
    expect(keepFirstSeenOrder([{ id: 'd' }, { id: 'b' }, { id: 'c' }], key, seen).map(key)).toEqual(['b', 'c', 'd']);
  });
});

describe('forYouTiles', () => {
  const rec = (id: number) => makeDiscoveryItem({ id, kind: 'recommendation' });
  const ids = (list: DiscoveryItem[]) => list.map((item) => item.id);

  it('shows up to four recommendations immediately and preserves them as more sources arrive', () => {
    const seen = new Map<string, number>();
    const likely = [rec(11), rec(12)];
    expect(ids(previewRecommendations([], seen))).toEqual([]);
    expect(ids(previewRecommendations([rec(2)], seen))).toEqual([2]);
    const recs = [1, 3, 4, 5, 2, 6, 7].map(rec);
    expect(ids(previewRecommendations(recs, seen))).toEqual([2, 1, 3, 4]);
    expect(ids(forYouTiles(recs, likely, seen))).toEqual([2, 1, 3, 4, 11, 5, 6, 12, 7]);
  });

  it('leads with three recommendations per Likely seen title, then keeps the remaining titles', () => {
    expect(ids(forYouTiles([1, 2, 3, 4, 5, 6, 7].map(rec), [rec(11), rec(12)], new Map()))).toEqual([1, 2, 3, 11, 4, 5, 6, 12, 7]);
    expect(ids(forYouTiles([], [rec(11), rec(12)], new Map()))).toEqual([11, 12]);
  });

  it('remembers an expansion after its new cards leave the grid', () => {
    const order = new Map<string, number>();
    forYouTiles([rec(1)], [], order);
    const before = order.size;
    forYouTiles([rec(1), rec(2)], [rec(3)], order);
    expect(ids(forYouTiles([rec(1)], [], order))).toEqual([1]);
    expect(order.size).toBe(before + 2);
  });

  it('does not let the fastest source fill the preview', () => {
    const items = [1, 2, 3, 4].map((id) => ({ ...rec(id), seedKey: 'movie:8' }));
    const seen = new Map<string, number>();
    expect(ids(previewRecommendations(items, seen))).toEqual([1]);
    expect(ids(forYouTiles(items, [], seen))).toEqual([1, 2, 3, 4]);
  });

  it('fills twelve places during a slow response and admits stronger late matches after the preview', () => {
    const seen = new Map<string, number>();
    const eligible = Array.from({ length: 16 }, (_, i) => ({ ...rec(i + 1), seedKey: 'movie:' + (i % 4) }));
    const early = previewRecommendations(eligible, seen);
    expect(ids(early)).toEqual([1, 2, 3, 4]);
    const full = previewRecommendations(eligible, seen, 12);
    expect(ids(full)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(seen.size).toBe(12);
    const late = { ...rec(1), media: 'tv' as const, seedKey: 'tv:1' };
    const settled = keepFirstSeenOrder([late, ...eligible], item => item.media + ':' + item.id, seen);
    expect(settled.slice(0, 13)).toEqual([...full, late]);
  });

  it('fills from filtered sources without resurrecting skips or losing a visible card', () => {
    const seen = new Map<string, number>();
    const items = Array.from({ length: 18 }, (_, i) => ({ ...rec(i + 1), seedKey: 'movie:' + (i % 3) }));
    const ranked = (skip: string[]) => interleaveFreshBySeed(items, new Set(skip));
    const first = previewRecommendations(ranked([]), seen, 12);
    const after = previewRecommendations(ranked(['movie:1']), seen, 12);
    expect(after).toEqual([...first.slice(1), items[12]]);
    expect(previewRecommendations(after, seen)).toEqual(after);
  });

  it('spreads repeat reasons across pages without losing matches or moving a wildcard or preview', () => {
    const seen = new Map<string, number>();
    const films = [1, 2, 3, 4, 5, 6].map((id) => ({ ...rec(id), seedKey: 'movie:8' }));
    const shows = [7, 8].map((id) => ({ ...rec(id), seedKey: 'tv:8', media: 'tv' as const }));
    const wildcard = { ...rec(9), wildcard: true };
    expect(ids(forYouTiles([...films, wildcard, ...shows], [], seen))).toEqual([1, 7, 2, 8, 3, 4, 9, 5, 6]);
    seen.clear();
    forYouTiles([shows[0]], [], seen);
    expect(ids(forYouTiles([...films, ...shows], [], seen))).toEqual([7, 1, 2, 8, 3, 4, 5, 6]);
  });

  it('does not wait for Likely seen: its tiles join after the recommendations already shown', () => {
    const seen = new Map<string, number>();
    expect(ids(forYouTiles([rec(1), rec(2)], [], seen))).toEqual([1, 2]);
    expect(ids(forYouTiles([rec(1), rec(2), rec(3)], [rec(11), rec(12)], seen))).toEqual([1, 2, 3, 11, 12]);
  });

  it('keeps every tile in its place once shown: one leaving closes the gap, new ones go last', () => {
    const seen = new Map<string, number>();
    forYouTiles([rec(1), rec(2)], [rec(11), rec(12)], seen);
    // Recommendation 1 answered and a new Likely seen arrives.
    expect(ids(forYouTiles([rec(2)], [rec(11), rec(12), rec(13)], seen))).toEqual([2, 11, 12, 13]);
  });
});

describe('keepHeldInPlace', () => {
  const key = (item: { id: string }) => item.id;
  const ids = (...list: string[]) => list.map((id) => ({ id }));

  it('puts a held tile back where it was once its title leaves the list', () => {
    const held = [{ item: { id: 'b' }, after: ['a'] }];
    expect(keepHeldInPlace(ids('a', 'c', 'd'), held, key).map(key)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('does not double a held tile still in the list', () => {
    const held = [{ item: { id: 'b' }, after: ['a'] }];
    expect(keepHeldInPlace(ids('a', 'b', 'c'), held, key).map(key)).toEqual(['a', 'b', 'c']);
  });

  it('closes up before a held tile when a tile ahead of it goes', () => {
    // `c` was held after `a` and `b`; `b` has since gone.
    const held = [{ item: { id: 'c' }, after: ['a', 'b'] }];
    expect(keepHeldInPlace(ids('a', 'd', 'e'), held, key).map(key)).toEqual(['a', 'c', 'd', 'e']);
  });

  it('keeps one held tile after another', () => {
    const held = [{ item: { id: 'c' }, after: ['a', 'b'] }, { item: { id: 'b' }, after: ['a'] }];
    expect(keepHeldInPlace(ids('a', 'd'), held, key).map(key)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('puts a held tile first when nothing before it is still shown', () => {
    const held = [{ item: { id: 'z' }, after: ['x', 'y'] }];
    expect(keepHeldInPlace(ids('a', 'b'), held, key).map(key)).toEqual(['z', 'a', 'b']);
    expect(keepHeldInPlace([], held, key).map(key)).toEqual(['z']);
  });
});

describe('filmGroupsNeeded', () => {
  it('needs none for series only, and the whole target for films only', () => {
    expect(filmGroupsNeeded('tv', 6, 9)).toBe(0);
    expect(filmGroupsNeeded('movie', 6, 9)).toBe(6);
  });

  it('in All, fills what series leave and never drops below half', () => {
    expect(filmGroupsNeeded('all', 6, 0)).toBe(6);
    expect(filmGroupsNeeded('all', 6, 2)).toBe(4);
    expect(filmGroupsNeeded('all', 6, 9)).toBe(3);
    expect(filmGroupsNeeded('all', 12, 9)).toBe(6);
  });
});

describe('interleaveFreshBySeed', () => {
  const rec = (id: number, seedKey: string): DiscoveryItem => ({ id, title: `T${id}`, poster_path: null, overview: '', media: 'movie', reason: '', kind: 'recommendation', seedKey });

  it('removes known titles before each seed is capped at four', () => {
    const items = [1, 2, 3, 4, 5, 6].map((id) => rec(id, 'movie:100'));
    const known = new Set(['movie:1', 'movie:2', 'movie:3', 'movie:4']);
    expect(interleaveFreshBySeed(items, known).map((item) => item.id)).toEqual([5, 6]);
    // Capping first, as before, would have left nothing new.
    expect(interleaveBySeed(items).filter((item) => !known.has(`movie:${item.id}`))).toEqual([]);
  });

  it('still takes turns between seeds', () => {
    const items = [rec(1, 'movie:1'), rec(2, 'movie:1'), rec(3, 'movie:2'), rec(4, 'movie:2')];
    expect(interleaveFreshBySeed(items, new Set(['movie:1'])).map((item) => item.id)).toEqual([2, 3, 4]);
  });
});

describe('interleaveFreshBySeed with a score', () => {
  const item = (seedKey: string, id: number, fit: number): DiscoveryItem => ({
    id, title: `T${id}`, poster_path: null, overview: '', media: 'movie', reason: '', kind: 'recommendation', seedKey, vote_count: fit,
  });

  const fit = (entry: DiscoveryItem) => entry.vote_count ?? 0;

  it('lets each seed offer its best fits, keeping seeds’ turns and TMDB’s order on ties', () => {
    const items = [
      item('a', 1, 1), item('a', 2, 5), item('a', 3, 3), item('a', 4, 1), item('a', 5, 9),
      item('b', 6, 2), item('b', 7, 2),
    ];
    const picked = interleaveFreshBySeed(items, new Set(['movie:5']), fit);
    expect(picked.map((entry) => entry.id)).toEqual([2, 6, 3, 7, 1, 4]);
  });

  it('ranks before the cap of four, so a late best fit gets in', () => {
    // Six fresh titles; TMDB's sixth fits best and must displace one of its first four.
    const items = [1, 2, 3, 4, 5].map((id) => item('a', id, 1)).concat(item('a', 6, 9));
    expect(interleaveFreshBySeed(items, new Set(), fit).map((entry) => entry.id)).toEqual([6, 1, 2, 3]);
  });

  it('keeps seeds in their first-seen turns when their titles arrive mixed', () => {
    const items = [item('a', 1, 1), item('b', 2, 9), item('a', 3, 5)];
    expect(interleaveFreshBySeed(items, new Set(), fit).map((entry) => entry.id)).toEqual([3, 2, 1]);
  });

  it('reorders a filler seed too, without capping it', () => {
    const items = [1, 2, 3, 4, 5, 6].map((id) => item('filler:top', id, id));
    expect(interleaveFreshBySeed(items, new Set(), fit).map((entry) => entry.id)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it('reserves a preview only in its original source when a later page overlaps', () => {
    const preview = new Map([['movie:10', new Set([1])]]);
    const page = (source: string) => interleaveFreshBySeed(
      [item(source, 1, 1), item(source, 2, 9)], new Set(), fit, () => 1, preview,
    ).map((entry) => entry.id);
    expect(page('movie:10')).toEqual([1]);
    expect(page('movie:20')).toEqual([2]);
  });

  it('a late credit boost waits for an opening in the displayed source', () => {
    const shown = new Map([['a', new Set([1, 2])]]);
    const items = [item('a', 1, 1), item('a', 2, 2), item('a', 3, 9)];
    const ranked = (known: string[]) => interleaveFreshBySeed(items, new Set(known), fit, () => 2, shown).map(i => i.id);
    expect(ranked([])).toEqual([1, 2]);
    expect(ranked(['movie:1'])).toEqual([2, 3]);
  });
});


describe('popular genre matches', () => {
  const today = '2026-12-17';
  const taste = buildTasteProfiles([
    { media: 'tv', genreIds: [10759], language: 'en', weight: 3 },
    { media: 'movie', genreIds: [35], language: 'hi', weight: 3 },
  ]);
  const series = (id: number, extra: Partial<DiscoveryItem> = {}) => makeDiscoveryItem({
    media: 'tv', kind: 'recommendation', id, name: 'Series', first_air_date: today,
    genre_ids: [10759], original_language: 'en', ...extra,
  });

  const film = (id: number, extra: Partial<DiscoveryItem> = {}) => makeDiscoveryItem({
    media: 'movie', kind: 'recommendation', id, release_date: today,
    genre_ids: [35], original_language: 'hi', ...extra,
  });

  it('queries films in their own genres, language and release window', () => {
    const profile = { ...taste.movie, genre: new Map([[28, 0.4], [35, 0.3], [27, -0.2]]) };
    const sources = matchSources('movie', profile, 19, 1);
    expect(sources.map(source => source.params.page)).toEqual(['4', '5', '6']);
    for (const source of sources) {
      expect(source).toMatchObject({
        endpoint: 'discover/movie', media: 'movie', seedKey: 'movie:popular',
        params: {
          with_genres: '28|35', without_genres: '27', with_original_language: 'hi',
          'primary_release_date.lte': '1970-05-14', include_adult: 'false', sort_by: 'popularity.desc',
        },
      });
      expect(source.params).not.toHaveProperty('first_air_date.lte');
    }
  });

  it('fills three films to twelve after a skipped batch, then appends twelve distinct matches', () => {
    const seen = new Map<string, number>();
    const direct = [film(1), film(2), film(3)];
    const hidden = new Set(['movie:4', 'movie:5', 'movie:6']);
    const pool = [film(4), film(5), film(6)];
    const grid = (target: number) =>
      fillMatches('movie', direct, pool, taste, hidden, new Set(['movie:7']), seen, target, today);
    expect(grid(12).items).toEqual(direct);
    pool.push(film(1), film(7), series(8), film(9, { release_date: '2027-01-01' }), film(10, { release_date: '' }),
      film(11), ...Array.from({ length: 21 }, (_, i) => film(11 + i)));
    const first = grid(12);
    expect(first.items.map(item => item.id)).toEqual([1, 2, 3, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(first.spareCount).toBe(12);
    const more = grid(24);
    expect(more.items.slice(0, 12)).toEqual(first.items);
    expect(new Set(more.items.map(item => item.id)).size).toBe(24);
    expect(more.spareCount).toBe(0);
  });

  it('holds early genre matches and leaves the rest of the batch for stronger late matches', () => {
    const seen = new Map<string, number>();
    const early = Array.from({ length: 12 }, (_, i) => film(i + 1, { original_language: 'fr' }));
    const late = Array.from({ length: 12 }, (_, i) => film(i + 21));
    const grid = (pool: DiscoveryItem[], target: number) =>
      fillMatches('movie', [], pool, taste, new Set(['movie:1']), new Set(), seen, target, today).items;
    const preview = grid(early, 4);
    expect(preview.map(item => item.id)).toEqual([2, 3, 4, 5]);
    const final = grid([...early, ...late], 12);
    expect(final.slice(0, 4)).toEqual(preview);
    expect(final.slice(4)).toMatchObject(late.slice(0, 8));
    expect(final[4].detailReason).toBe('Popular on TMDB. Matches your taste in comedy films.');
    expect(late[0]).not.toHaveProperty('detailReason');
  });

  it('matches each medium separately in All even when ids coincide', () => {
    const pool = [film(1), series(1), film(2, { genre_ids: [28] }), series(3, { genre_ids: [35] })];
    const grid = fillMatches('all', [], pool, taste, new Set(), new Set(), new Map(), 12, today);
    expect(grid.items.map(item => item.media + ':' + item.id).sort()).toEqual(['movie:1', 'tv:1']);
  });

  it('fills a two-card grid to twelve without recycling known, excluded or unrelated titles', () => {
    const hidden = new Set(['tv:3', 'tv:4', 'movie:11']);
    const pool = [series(1), series(3), series(4), series(5), series(6, { first_air_date: '2027-01-01' }),
      series(7, { genre_ids: [35] }), series(8, { first_air_date: '' }), series(11),
      ...Array.from({ length: 20 }, (_, i) => series(11 + i))];
    const grid = fillMatches('tv', [series(1), series(2)], pool, taste, hidden, new Set(['tv:5']), new Map(), 12, today);
    expect(grid.items.map(item => item.id)).toEqual([1, 2, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(grid.spareCount).toBe(10);
  });

  it('keeps Show more available until eligible matches on the last page are exhausted', () => {
    const seen = new Map<string, number>();
    const pool = [series(1), series(2), series(3)];
    const grid = (target: number) => fillMatches('tv', [], pool, taste, new Set(['tv:3']), new Set(), seen, target, today);
    expect(grid(1).spareCount).toBe(1);
    expect(grid(2)).toMatchObject({ items: [{ id: 1 }, { id: 2 }], spareCount: 0 });
  });

  it('ranks unshown series, keeps visible ones when more matches arrive, and refills a gap', () => {
    const seen = new Map<string, number>();
    const pool = [series(2, { original_language: 'fr' }), series(3), series(4)];
    const ids = (direct: DiscoveryItem[], hidden: string[] = []) =>
      fillMatches('tv', direct, pool, taste, new Set(hidden), new Set(), seen, 2, today).items.map(item => item.id);
    expect(ids([series(1)])).toEqual([1, 3]);
    expect([...seen.keys()]).toEqual(['tv:1', 'tv:3']);
    expect(ids([series(1), series(5)])).toEqual([1, 3, 5]);
    expect(ids([series(1)], ['tv:3'])).toEqual([1, 4]);
    expect(ids([], ['tv:2', 'tv:3', 'tv:4'])).toEqual([]);
  });

  it('uses TV ids, drops avoided genres and rotates deeper pages across the weekly boundary', () => {
    const profile = {
      genre: new Map([[28, 0.2], [12, 0.4], [18, 0.3], [10751, 0.2], [878, -0.1], [14, 0.3], [35, 0.08], [80, 0.06]]),
      language: new Map([['xx', 1], ['en', 0.2], ['hi', 0.7]]), decade: new Map<number, number>(),
    };
    const sources = matchSources('tv', profile, 18);
    expect(sources.map(s => s.params.page)).toEqual(['1', '20', '2']);
    expect(matchSources('tv', profile, 19).map(s => s.params.page)).toEqual(['1', '2', '3']);
    for (const source of sources) expect(source).toMatchObject({
      endpoint: 'discover/tv', media: 'tv', seedKey: 'series:popular',
      params: {
        with_genres: '18|35|10751|10759', without_genres: '10765,10763,10764,10766,10767', with_original_language: 'hi',
        'first_air_date.lte': '1970-05-07', 'vote_count.gte': '100', include_adult: 'false', sort_by: 'popularity.desc',
      },
    });
  });

  it('continues past the weekly wrap and exhausts all sixty pages without repeats', () => {
    const batch = (index: number) => matchSources('tv', taste.tv, 18, index).map(s => Number(s.params.page));
    const batches = Array.from({ length: MATCH_BATCHES }, (_, index) => batch(index));
    expect(batches.every(pages => pages.length === 3)).toBe(true);
    expect(batches.flat()).toEqual([1, 20, ...Array.from({ length: 18 }, (_, i) => i + 2),
      ...Array.from({ length: 40 }, (_, i) => i + 21)]);
    expect(batch(-1)).toEqual([]);
    expect(batch(MATCH_BATCHES)).toEqual([]);
  });

  it('keeps skipped batches hidden when Show more advances from zero and then expands the grid', () => {
    const seen = new Map<string, number>();
    const blocked = new Set<string>();
    const pool: DiscoveryItem[] = [];
    const ids = (target: number) => fillMatches('tv', [], pool, taste, blocked, new Set(), seen, target, today).items.map(item => item.id);
    for (let batch = 0; batch < 4; batch++) {
      for (const source of matchSources('tv', taste.tv, 18, batch)) {
        const id = Number(source.params.page);
        pool.push(series(id));
        if (batch < 3) blocked.add(`tv:${id}`);
      }
      if (batch < 3) expect(ids(12)).toEqual([]);
    }
    expect(ids(12)).toEqual([9, 10, 11]);
    pool.push(...Array.from({ length: 30 }, (_, i) => series(i + 100)));
    const first = ids(12);
    expect(first).toHaveLength(12);
    expect(ids(24).slice(0, 12)).toEqual(first);
    expect(ids(24)).toHaveLength(24);
  });

  it('requires a genre above the threshold and leaves an unknown language open', () => {
    const empty = buildTasteProfiles([]).tv;
    expect(matchSources('tv', empty, 1)).toEqual([]);
    expect(matchSources('tv', { ...empty, genre: new Map([[18, 0.05]]) }, 1)).toEqual([]);
    const [source] = matchSources('tv', { ...empty, genre: new Map([[18, 0.2]]) }, 1);
    expect(source.params).not.toHaveProperty('with_original_language');
    expect(source.params.without_genres).toBe('10762,10763,10764,10766,10767');
    const [talk] = matchSources('tv', { ...empty, genre: new Map([[18, 0.2], [10767, 0.1]]) }, 1);
    expect(talk.params).toMatchObject({ with_genres: '18|10767', without_genres: '10762,10763,10764,10766' });
  });
});

describe('current picks in For you', () => {
  const today = '2027-01-10';
  const taste = buildTasteProfiles([{ media: 'movie', genreIds: [28], language: 'en', weight: 4 }]);
  const [trend, recent] = currentSources('movie', today);
  const pick = (id: number, source = trend, extra: Partial<DiscoveryItem> = {}) =>
    makeDiscoveryItem({ id, ...source, release_date: today, genre_ids: [28], original_language: 'en', ...extra });

  it('starts only weekly trends for the selected media before the regular feeds start', () => {
    const [tvTrend] = currentSources('tv', today);
    expect(currentSources('all', today, false)).toEqual([trend, tvTrend]);
    expect(currentSources('movie', today, false)).toEqual([trend]);
    expect(currentSources('tv', today, false)).toEqual([tvTrend]);
    expect(currentSources('all', today, true)).toEqual(currentSources('all', today));
  });

  it('filters early trends and keeps the preview in place when a library match repeats it', () => {
    const hidden = hiddenFromSuggestionKeys(new Map<string, DismissalAnswer>([
      ['movie:2', { reason: 'not_interested', source: 'you_might_like', answeredAt: '2026-01-01' }],
      ['movie:3', { reason: 'skip', source: 'you_might_like', answeredAt: '2026-12-01' }],
    ]), Date.parse(today));
    const library = [makeWatchlistItem({ tmdb_id: 1 })];
    const trends = [pick(1), pick(2), pick(3), pick(4, trend, { genre_ids: [27] }), pick(5)];
    const seen = new Map<string, number>();
    const early = blendCurrentPicks(curateDiscovery(trends, library, [], hidden), taste, new Map(), today);
    expect(previewRecommendations(early, seen).map(item => item.id)).toEqual([5]);

    const matches = [6, 5, 7].map(id => pick(id, trend, { seedKey: 'movie:1' }));
    const curated = curateDiscovery([...matches, ...trends], library, [], hidden);
    const blended = blendCurrentPicks(curated, taste, new Map([[trend.seedKey!, new Set([5])]]), today);
    const settled = keepFirstSeenOrder(blended, item => `${item.media}:${item.id}`, seen);
    expect(settled.map(item => item.id)).toEqual([5, 6, 7]);
  });

  it('requests weekly trends and 30 inclusive days of popular releases per selected medium across New Year', () => {
    const shows = currentSources('tv', today);
    expect(currentSources('all', today)).toEqual([trend, recent, ...shows]);
    expect([trend, recent, ...shows].map(s => s.endpoint)).toEqual([
      'trending/movie/week', 'discover/movie', 'trending/tv/week', 'discover/tv',
    ]);
    expect(recent.params).toMatchObject({
      'primary_release_date.gte': '2026-12-12', 'primary_release_date.lte': today, sort_by: 'popularity.desc',
    });
    expect(shows[1].params).toMatchObject({
      'first_air_date.gte': '2026-12-12', 'first_air_date.lte': today, sort_by: 'popularity.desc',
    });
  });

  it('takes one released match per source by taste after exclusions and replaces a skipped pick', () => {
    const pool = [
      pick(1), pick(2, trend, { release_date: '2027-01-11' }), pick(3, trend, { release_date: '' }),
      pick(4, trend, { genre_ids: [28, 35] }), pick(5), pick(5, recent), pick(6, recent), pick(7, recent),
    ];
    const ids = (hidden: string[]) => {
      const curated = curateDiscovery(pool, [makeWatchlistItem({ tmdb_id: 1 })], [], new Set(hidden));
      return blendCurrentPicks(curated, taste, new Map(), today).map(item => item.id);
    };
    expect(ids([])).toEqual([6, 5]);
    expect(ids(['movie:5'])).toEqual([6, 4]);
  });

  it('favours a fresher close match, but a strong fit beats a new chart leader', () => {
    const older = pick(1, recent, { release_date: '2026-12-13' });
    const newer = pick(2, recent);
    const choose = (...pool: DiscoveryItem[]) => blendCurrentPicks(pool, taste, new Map(), today)[0];
    expect(choose(older, newer)).toMatchObject({
      id: 2, shortReason: 'New release',
      detailReason: 'Popular on TMDB and released in the last 30 days. Matches your taste in action films.',
    });
    expect(choose({ ...newer, genre_ids: [28, 35] }, older).id).toBe(1);
    expect(choose(pick(3, trend, { release_date: '2027-01-09' }), pick(4)).id).toBe(3);
    expect(newer).not.toHaveProperty('detailReason');
  });

  it('names the strongest genre from the right profile and never promotes an avoided mix', () => {
    const profiles = buildTasteProfiles([
      { media: 'movie', genreIds: [28], weight: 4 },
      { media: 'tv', genreIds: [18], weight: 1 },
      { media: 'tv', genreIds: [10765], weight: 6 },
      { media: 'tv', genreIds: [27], weight: -2 },
    ]);
    const [tv] = currentSources('tv', today);
    const show = pick(1, tv, { first_air_date: today, genre_ids: [18, 10765] });
    const mixed = pick(2, tv, { first_air_date: today, genre_ids: [10765, 27] });
    expect(blendCurrentPicks([mixed], profiles, new Map(), today)).toEqual([]);
    expect(blendCurrentPicks([show], profiles, new Map(), today)[0].detailReason)
      .toBe('Trending on TMDB this week. Matches your taste in science fiction series.');
  });

  it('rejects unrelated hits and stale new releases while allowing older titles to trend', () => {
    const picks = [
      pick(1, trend, { genre_ids: [27], vote_count: 2000, vote_average: 9 }),
      pick(2, trend, { release_date: '2010-01-01' }),
      pick(3, recent, { release_date: '2026-12-11' }),
      pick(4, recent, { release_date: '2026-12-12' }),
    ];
    expect(blendCurrentPicks(picks, taste, new Map(), today).map(item => item.id)).toEqual([4, 2]);
    expect(blendCurrentPicks([picks[0]], taste, new Map(), today)).toEqual([]);
  });

  it('restores the first held pick after reverting a skip on the same feed', () => {
    const shown = new Map([[trend.seedKey!, new Set([1, 2])]]);
    expect(blendCurrentPicks([pick(1), pick(2)], taste, shown, today).map(item => item.id)).toEqual([1]);
  });

  it.each([trend, recent])('keeps a visible $shortReason when a stronger match and duplicate arrive', (first) => {
    const later = first === trend ? recent : trend;
    const early = pick(1, first, { genre_ids: [28, 35] });
    const shown = new Map([[first.seedKey!, new Set([early.id])]]);
    const ordered = shownCurrentFirst([pick(1, later), pick(2, later), early, pick(3, first)], shown);
    const curated = curateDiscovery(ordered, [], [], new Set());
    expect(blendCurrentPicks(curated, taste, shown, today)).toMatchObject([early, pick(2, later)]);
  });

  it('keeps the two sources spaced out when For you takes turns between recommendation seeds', () => {
    const matches = Array.from({ length: 8 }, (_, id) =>
      makeDiscoveryItem({ id: id + 1, kind: 'recommendation', seedKey: id < 4 ? 'movie:a' : 'movie:b' }));
    const blended = blendCurrentPicks([...matches, pick(9), pick(10, recent)], taste, new Map(), today);
    expect(forYouTiles(blended, [], new Map()).map(item => item.id)).toEqual([1, 5, 9, 2, 6, 3, 7, 10, 4, 8]);
    const weaker = pick(9, trend, { genre_ids: [28, 35] });
    expect(blendCurrentPicks([...matches, weaker], taste, new Map(), today)[4].id).toBe(9);
  });
});

describe('wildcards on a page of suggestions', () => {
  const rec = (id: number, seedKey: string, extra: Partial<DiscoveryItem> = {}) =>
    makeDiscoveryItem({ id, kind: 'recommendation', seedKey, release_date: '2010-01-01', ...extra });
  const wild = (id: number) => rec(id, 'wildcard:movie', { wildcard: true, vote_count: 0 });

  it('takes two wildcards a page, each one more turn after the seeds', () => {
    const items = [
      ...[1, 2, 3, 4].map((id) => rec(id, 'movie:a')),
      ...[5, 6, 7, 8].map((id) => rec(id, 'movie:b')),
      ...[90, 91, 92, 93].map(wild),
    ];
    expect(interleaveBySeed(items).map((item) => item.id)).toEqual([1, 5, 90, 2, 6, 91, 3, 7, 4, 8]);
  });

  it('keeps TMDB’s order for wildcards when seeds are ranked by fit', () => {
    const items = [rec(1, 'movie:a', { vote_count: 1 }), rec(2, 'movie:a', { vote_count: 9 }), wild(90), { ...wild(91), vote_count: 50 }];
    const fit = (entry: DiscoveryItem) => entry.vote_count ?? 0;
    expect(interleaveFreshBySeed(items, new Set(), fit).map((item) => item.id)).toEqual([2, 90, 1, 91]);
  });

  it('never counts a wildcard as a seed agreeing on a title', () => {
    const items = [rec(10, 'movie:a'), { ...wild(10), seedKey: 'wildcard:movie' }];
    expect(likelySeenConsensus(items, new Set(['movie:a', 'wildcard:movie']), new Date(2026, 10, 18), 2)).toEqual([]);
  });
});

describe('admitWildcards', () => {
  type Tile = { key: string; wildcard?: boolean };
  const keyOf = (tile: Tile) => tile.key;
  const others = (n: number, from = 0): Tile[] => Array.from({ length: n }, (_, i) => ({ key: `movie:${from + i}` }));
  const wild = (key: string): Tile => ({ key, wildcard: true });
  /** What keepFirstSeenOrder records once a list is shown. */
  const show = (tiles: Tile[], seen: Map<string, number>) => keepFirstSeenOrder(tiles, keyOf, seen);

  it('lets in one wildcard for every five other titles on screen, in the list’s order', () => {
    expect(admitWildcards([...others(4), wild('w1')], keyOf, new Map())).toHaveLength(4);
    const shown = admitWildcards([wild('w1'), ...others(10), wild('w2'), wild('w3')], keyOf, new Map());
    expect(shown.filter((tile) => tile.wildcard).map(keyOf)).toEqual(['w1', 'w2']);
  });

  it('keeps a wildcard once shown when other tiles are answered, and lets no new one in', () => {
    const seen = new Map<string, number>();
    expect(show(admitWildcards([...others(5), wild('w1')], keyOf, seen), seen).map(keyOf)).toContain('w1');
    // Four of the five are answered and leave the list.
    expect(admitWildcards([...others(1), wild('w1'), wild('w2')], keyOf, seen).map(keyOf)).toEqual(['movie:0', 'w1']);
  });

  it('does not let wildcards creep up as other tiles are answered page after page', () => {
    const seen = new Map<string, number>();
    let screen: Tile[] = [];
    for (let page = 0; page < 10; page++) {
      // Each page brings five new others and four wildcards; every other tile is answered.
      const pageTiles = [...others(5, page * 10), ...[0, 1, 2, 3].map((i) => wild(`w${page}-${i}`))];
      screen = show(admitWildcards([...screen, ...pageTiles], keyOf, seen), seen).filter((tile) => tile.wildcard);
    }
    expect(screen.filter((tile) => tile.wildcard)).toHaveLength(1);
  });

  it('keeps a title shown as a seed’s suggestion when it comes back as a wildcard', () => {
    const seen = new Map<string, number>();
    show(admitWildcards([...others(2), { key: 'x' }], keyOf, seen), seen);
    expect(admitWildcards([...others(2), wild('x')], keyOf, seen).map(keyOf)).toEqual(['movie:0', 'movie:1', 'x']);
  });
});

describe('likelySeenTmdbPage', () => {
  const walk = (week: number) => Array.from({ length: LIKELY_SEEN_POOL_PAGES }, (_, index) => likelySeenTmdbPage(index, week));

  it('reads every page of the pool once, whatever the week', () => {
    for (const week of [0, 1, 14, 15, 34, 35, 2930, -3]) {
      expect([...walk(week)].sort((a, b) => a - b)).toEqual(Array.from({ length: LIKELY_SEEN_POOL_PAGES }, (_, i) => i + 1));
    }
  });

  it('starts at the week\'s top page, then takes turns with the deeper pages', () => {
    const pages = walk(14);
    expect(pages[0]).toBe(15);
    expect(pages.slice(0, 6)).toEqual([15, 30, 1, 31, 2, 32]);
    for (let i = 0; i < 2 * LIKELY_SEEN_TOP_PAGES; i += 1) {
      if (i % 2 === 0) expect(pages[i]).toBeLessThanOrEqual(LIKELY_SEEN_TOP_PAGES);
      else expect(pages[i]).toBeGreaterThan(LIKELY_SEEN_TOP_PAGES);
    }
    expect(pages.slice(2 * LIKELY_SEEN_TOP_PAGES).every((page) => page > LIKELY_SEEN_TOP_PAGES)).toBe(true);
  });

  it('moves the top pages\' start on by one a week, as before', () => {
    expect(likelySeenTmdbPage(0, 0)).toBe(1);
    expect(likelySeenTmdbPage(0, 1)).toBe(2);
    expect(likelySeenTmdbPage(0, 15)).toBe(1);
  });
});

describe('likelySeenLanguage', () => {
  it('picks the strongest language other than English', () => {
    expect(likelySeenLanguage(new Map([['en', 0.9], ['hi', 0.05], ['ko', 0.04]]))).toBe('hi');
  });

  it('needs a few percent of the profile', () => {
    expect(likelySeenLanguage(new Map([['en', 0.98], ['hi', 0.02]]))).toBeNull();
    expect(likelySeenLanguage(new Map([['en', 0.97], ['hi', 0.03]]))).toBe('hi');
  });

  it('skips English, no language and languages turned away from', () => {
    expect(likelySeenLanguage(new Map([['en', 1]]))).toBeNull();
    expect(likelySeenLanguage(new Map([['en', 0.8], ['xx', 0.2]]))).toBeNull();
    expect(likelySeenLanguage(new Map([['en', 0.9], ['fr', -0.2]]))).toBeNull();
    expect(likelySeenLanguage(new Map())).toBeNull();
  });

  it('gives a tie to the earlier code, in any order', () => {
    expect(likelySeenLanguage(new Map([['ko', 0.05], ['ja', 0.05]]))).toBe('ja');
    expect(likelySeenLanguage(new Map([['ja', 0.05], ['ko', 0.05]]))).toBe('ja');
  });
});

describe('likelySeenPoolSources', () => {
  const today = '2026-11-26';

  it('reads the most-voted released films and series on the walked page', () => {
    const sources = likelySeenPoolSources(1, 14, today, { movie: null, tv: null });
    expect(sources.map((source) => [source.endpoint, source.params.page])).toEqual([
      ['discover/movie', String(likelySeenTmdbPage(1, 14))],
      ['discover/tv', String(likelySeenTmdbPage(1, 14))],
    ]);
    expect(sources[0].params).toMatchObject({ sort_by: 'vote_count.desc', 'release_date.lte': today });
    expect(sources[1].params).toMatchObject({ sort_by: 'vote_count.desc', 'first_air_date.lte': today });
    expect(sources.every((source) => source.shortReason === 'Widely watched' && !source.seedKey)).toBe(true);
  });

  it('adds the library language for the first three pages, from its own first page', () => {
    const languages = { movie: 'hi', tv: 'ko' };
    const language = (index: number) => likelySeenPoolSources(index, 14, today, languages).slice(2);
    expect(language(0).map((source) => [source.media, source.params.with_original_language, source.params.page])).toEqual([
      ['movie', 'hi', '1'],
      ['tv', 'ko', '1'],
    ]);
    expect(language(2).map((source) => source.params.page)).toEqual(['3', '3']);
    expect(language(3)).toEqual([]);
    const [hindi] = language(0);
    expect(hindi.params).toMatchObject({ sort_by: 'vote_count.desc', 'vote_count.gte': String(LIKELY_SEEN_LANGUAGE_MIN_VOTES), 'release_date.lte': today });
    expect(hindi.shortReason).toBe('Widely watched · Hindi');
    expect(hindi.reason).toContain('most watched Hindi films');
  });

  it('asks only for the media that has a language', () => {
    const sources = likelySeenPoolSources(0, 0, today, { movie: null, tv: 'ja' });
    expect(sources.slice(2).map((source) => source.endpoint)).toEqual(['discover/tv']);
  });
});

describe('likelySeenPoolPageItems', () => {
  const vote = (id: number, media: 'movie' | 'tv' = 'movie') => makeDiscoveryItem({ id, media, kind: 'recommendation', shortReason: 'Widely watched' });
  const lang = (id: number, media: 'movie' | 'tv' = 'movie') => {
    const [source] = likelySeenPoolSources(0, 0, '2026-11-26', { movie: 'hi', tv: 'hi' }).filter((s) => s.seedKey && s.media === media);
    return makeDiscoveryItem({ id, media, kind: source.kind, seedKey: source.seedKey, shortReason: source.shortReason });
  };
  const ids = (items: DiscoveryItem[]) => items.map((item) => `${item.media}:${item.id}`);

  it('takes turns between the most-voted and the language titles, keeping each order', () => {
    expect(ids(likelySeenPoolPageItems([vote(1), vote(2), vote(3), lang(10), lang(11)], 'movie')))
      .toEqual(['movie:1', 'movie:10', 'movie:2', 'movie:11', 'movie:3']);
  });

  it('shows one media in Films and Series', () => {
    const items = [vote(1), vote(2, 'tv'), lang(10), lang(11, 'tv')];
    expect(ids(likelySeenPoolPageItems(items, 'movie'))).toEqual(['movie:1', 'movie:10']);
    expect(ids(likelySeenPoolPageItems(items, 'tv'))).toEqual(['tv:2', 'tv:11']);
  });

  it('takes turns between films and series within each in All', () => {
    const items = [vote(1), vote(2), vote(3, 'tv'), lang(10), lang(11, 'tv')];
    expect(ids(likelySeenPoolPageItems(items, 'all')))
      .toEqual(['movie:1', 'movie:10', 'tv:3', 'tv:11', 'movie:2']);
  });
});

describe('likelySeenLanguage with answers', () => {
  const today = new Date(2026, 10, 26);
  const film = (id: number, language: string) => ({
    id: String(id), title: `Film ${id}`, category: 'Movies', created_at: '2026-01-01', tmdb_id: id, original_language: language, genre_ids: [18], watched: true,
  }) as WatchlistItem;
  const library = [
    ...Array.from({ length: 90 }, (_, i) => film(i + 1, 'en')),
    ...Array.from({ length: 10 }, (_, i) => film(i + 101, 'hi')),
  ];
  const notInterested = (facts: { language: string } | null): DismissalAnswer => ({
    reason: 'not_interested', source: 'likely_seen', answeredAt: '2026-11-26T21:40:00Z',
    ...(facts ? { facts: { genreIds: [18], language: facts.language, year: 2010 } } : {}),
  });
  const pick = (answers: DismissalAnswers) => likelySeenLanguage(buildTasteProfiles(tasteTitles(library, [], answers, true, today)).movie.language);

  it('keeps a language the library watches', () => {
    expect(pick(new Map())).toBe('hi');
  });

  it('switches it off once Not interested answers pile up in it', () => {
    const answers = new Map(Array.from({ length: 45 }, (_, i) => [`movie:${i + 1000}`, notInterested({ language: 'hi' })] as const));
    expect(pick(answers)).toBeNull();
  });

  it('ignores answers without facts and answers on library titles', () => {
    const answers = new Map<string, DismissalAnswer>([
      ...Array.from({ length: 45 }, (_, i) => [`movie:${i + 1000}`, notInterested(null)] as const),
      ...Array.from({ length: 10 }, (_, i) => [`movie:${i + 101}`, notInterested({ language: 'hi' })] as const),
    ]);
    expect(pick(answers)).toBe('hi');
  });
});

describe('likelySeenStillPaging', () => {
  const base = { ready: true, shown: 0, target: 12, libraryLoading: false, failed: false, fetchingNext: false, hasNext: true, autoPagesLeft: 3 };

  it('is paging while a page is on its way or an automatic one is still to be asked for', () => {
    expect(likelySeenStillPaging(base)).toBe(true);
    expect(likelySeenStillPaging({ ...base, autoPagesLeft: 0, fetchingNext: true })).toBe(true);
  });

  it('is done once its automatic pages are spent or there are none, even with nothing shown', () => {
    expect(likelySeenStillPaging({ ...base, autoPagesLeft: 0 })).toBe(false);
    expect(likelySeenStillPaging({ ...base, shown: 3, autoPagesLeft: 0 })).toBe(false);
    expect(likelySeenStillPaging({ ...base, hasNext: false })).toBe(false);
  });

  it('is not paging before the grid opens, when it is full, or after a failure', () => {
    expect(likelySeenStillPaging({ ...base, ready: false })).toBe(false);
    expect(likelySeenStillPaging({ ...base, shown: 12 })).toBe(false);
    expect(likelySeenStillPaging({ ...base, failed: true, fetchingNext: true })).toBe(false);
    expect(likelySeenStillPaging({ ...base, libraryLoading: true })).toBe(false);
  });
});

describe('taste-scored upcoming and likely-seen ranking', () => {
  it('keeps priority franchise titles first in interleaveUpcoming and ranks the rest by score', () => {
    const items: DiscoveryItem[] = [
      { id: 1, media: 'movie', title: 'Franchise Sequel', poster_path: null, overview: '', kind: 'upcoming', reason: 'In your franchise · X', shortReason: 'In your franchise' },
      { id: 2, media: 'movie', title: 'Low Fit Film', poster_path: null, overview: '', kind: 'upcoming', reason: 'In UK cinemas soon' },
      { id: 3, media: 'movie', title: 'High Fit Film', poster_path: null, overview: '', kind: 'upcoming', reason: 'In UK cinemas soon' },
      { id: 4, media: 'tv', name: 'Low Fit Show', poster_path: null, overview: '', kind: 'upcoming', reason: 'New series' },
      { id: 5, media: 'tv', name: 'High Fit Show', poster_path: null, overview: '', kind: 'upcoming', reason: 'New series' },
    ];
    const scores = new Map([[2, -0.5], [3, 0.8], [4, -0.2], [5, 0.9]]);
    const ranked = interleaveUpcoming(items, (item) => scores.get(item.id) ?? 0);
    expect(ranked.map((i) => i.id)).toEqual([1, 3, 5, 2, 4]);
  });

  it('prefers higher taste relevance over imminent dates, and sooner dates when relevance is equal', () => {
    const todayIso = '2026-12-05';
    const highFar = upcomingRelevanceScore(0.85, '2028-06-01', todayIso);
    const lowSoon = upcomingRelevanceScore(0.2, '2026-12-20', todayIso);
    expect(highFar).toBeGreaterThan(lowSoon);

    const sameSoon = upcomingRelevanceScore(0.7, '2027-01-15', todayIso);
    const sameLater = upcomingRelevanceScore(0.7, '2027-10-01', todayIso);
    expect(sameSoon).toBeGreaterThan(sameLater);

    const tied: DiscoveryItem[] = [
      { id: 1, media: 'movie', title: 'Later Film', release_date: '2027-09-01', poster_path: null, overview: '', kind: 'upcoming', reason: 'Upcoming film' },
      { id: 2, media: 'movie', title: 'Sooner Film', release_date: '2027-01-10', poster_path: null, overview: '', kind: 'upcoming', reason: 'Upcoming film' },
    ];
    expect(interleaveUpcoming(tied, () => 0.7).map((i) => i.id)).toEqual([2, 1]);
  });

  it('extracts top positive genres and avoided genres for TMDB upcoming discovery', () => {
    const profile = {
      genre: new Map([[878, 0.4], [28, 0.3], [18, 0.2], [53, 0.15], [35, 0.08], [27, -0.3]]),
      decade: new Map(),
      language: new Map(),
    };
    expect(upcomingGenreParams(profile)).toEqual({
      with_genres: '878|28|18|53',
      without_genres: '27',
    });
  });

  it('ranks likelySeenPoolPageItems within each sub-pool by score while keeping ties in TMDB order', () => {
    const items: DiscoveryItem[] = [
      { id: 10, media: 'movie', title: 'Low Fit', poster_path: null, overview: '', kind: 'recommendation', reason: 'Widely watched' },
      { id: 11, media: 'movie', title: 'High Fit A', poster_path: null, overview: '', kind: 'recommendation', reason: 'Widely watched' },
      { id: 12, media: 'movie', title: 'High Fit B', poster_path: null, overview: '', kind: 'recommendation', reason: 'Widely watched' },
    ];
    const scores = new Map([[10, -0.4], [11, 0.7], [12, 0.7]]);
    const ranked = likelySeenPoolPageItems(items, 'movie', (item) => scores.get(item.id) ?? 0);
    expect(ranked.map((i) => i.id)).toEqual([11, 12, 10]);
  });
});
