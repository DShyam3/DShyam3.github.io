import { describe, expect, it } from 'vitest';
import { findExistingTitle } from './existing-title';
import { buildOrderView, libraryLookup, tvFranchisesFromLinks } from './franchise';
import { knownDiscoveryKeys } from './discovery';
import { buildLibraryIndex } from './import-match';
import { libraryStatus, nextEpisodeToWatch } from './library-state';
import type { WatchlistItem } from './watchlist-types';

const today = new Date(2026, 11, 26, 12);
const episode = (id: number, episode_number: number, watched: boolean, release_date: string) => ({ id, episode_number, title: '', watched, release_date });

// One season of its own on TMDB (10); its second is listed as another show (20).
const show: WatchlistItem = {
  id: '1', title: 'Court Room (2023)', category: 'TV Shows', created_at: '', tmdb_id: 10, series_status: 'Ended',
  joined_shows: [{ tmdb_id: 20, title: 'Court Room Presents: The Office (2026)', first_season: 2 }],
  seasons: [
    { id: 100, season_number: 1, episodes: [episode(1, 1, true, '2023-04-07')] },
    { id: 200, season_number: 2, episodes: [episode(2, 1, true, '2026-03-20'), episode(3, 2, false, '2026-03-27')] },
  ],
};
const tmdb = (id: number, name: string) => ({ id, name, media_type: 'tv' as const, poster_path: null, overview: '' });

describe('a show joined as a later season', () => {
  it('counts as in the library, so it is never offered or added on its own', () => {
    expect(knownDiscoveryKeys([show], [], new Set())).toEqual(new Set(['tv:10', 'tv:20']));
    expect(findExistingTitle([show], tmdb(20, 'Court Room Presents: The Office'))).toBe(show);
  });

  it('is part of status and what is next', () => {
    expect(libraryStatus(show, today)).toBe('Watching');
    expect(nextEpisodeToWatch(show, today)).toMatchObject({ season: 2, episode: { episode_number: 2 } });
    const seen = { ...show, seasons: show.seasons!.map((s) => ({ ...s, episodes: s.episodes.map((ep) => ({ ...ep, watched: true })) })) };
    expect(libraryStatus(seen, today)).toBe('Completed');
  });

  it('keeps its own progress in a viewing order', () => {
    const entry = (tmdbId: number) => ({ key: `tv:${tmdbId}`, mediaType: 'tv' as const, tmdbId, title: '', releaseDate: null, poster: null });
    const view = buildOrderView([entry(10), entry(20)], libraryLookup([show], today));
    expect(view.entries.map((e) => [e.libraryId, e.state])).toEqual([['1', 'watched'], ['1', 'in-progress']]);
  });

  it('is not a spin-off of the title it is part of, and brings its other spin-offs along', () => {
    const link = (seedTmdbId: number, relatedTmdbId: number, relatedTitle: string) =>
      ({ seedTmdbId, seedTitle: 'Court Room', relatedTmdbId, relatedTitle, relatedMediaType: 'tv' as const, releaseDate: '2026-03-20', posterPath: null });
    expect(tvFranchisesFromLinks([link(10, 20, 'The Office')] as never, [show])).toEqual([]);
    const [group] = tvFranchisesFromLinks([link(10, 20, 'The Office'), link(20, 30, 'Jury Room')] as never, [show]);
    expect(group.entries.map((e) => e.key).sort()).toEqual(['tv:10', 'tv:30']);
  });

  it('takes imported watches under its own id and season numbers', () => {
    const index = buildLibraryIndex([show]);
    const part = index.showByTmdb.get(20)!;
    expect(index.episodeId(part, 1, 2)).toBe(3);
    expect(index.seasonId(part, 1)).toBe(200);
    expect(index.episodeId(index.showByTmdb.get(10)!, 1, 1)).toBe(1);
  });
});
