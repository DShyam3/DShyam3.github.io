import { describe, expect, it, vi } from 'vitest';

// The pure helpers only; the read itself is not run here.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { mergeTitleDetails, withoutTitleDetails, withTitleDetails, type TitleDetails } from './title-details-query';
import type { WatchlistItem } from './WatchlistContext';

const film: WatchlistItem = { id: '7', title: 'Heat', category: 'Movies', created_at: '', descriptionLoaded: false };
const show: WatchlistItem = {
  id: '7',
  title: 'Severance',
  category: 'TV Shows',
  created_at: '',
  descriptionLoaded: false,
  episodesLoaded: false,
  seasons: [{
    id: 70,
    season_number: 1,
    episodes: [
      { id: 701, episode_number: 1, title: '', watched: true },
      { id: 702, episode_number: 2, title: '', watched: false },
    ],
  }],
};

const details: TitleDetails = {
  titles: {
    'Movies:7': { description: 'A heist.', directors: ['Michael Mann'], top_cast: ['Al Pacino'], backdrop_url: 'b.jpg' },
    'TV Shows:7': { description: 'Work and life, split.', creators: ['Dan Erickson'] },
  },
  episodes: {
    701: { title: 'Good News About Hell', imdb_rating: 8.1 },
    702: { title: null },
  },
  seasonTrailers: { 70: 'abc' },
};

describe('title details', () => {
  it('fills a film and a show that share a row id, each from its own entry', () => {
    const [nextFilm, nextShow] = mergeTitleDetails([film, show], details);
    expect(nextFilm).toMatchObject({ description: 'A heist.', directors: ['Michael Mann'], backdrop_url: 'b.jpg', descriptionLoaded: true });
    expect(nextShow).toMatchObject({ description: 'Work and life, split.', creators: ['Dan Erickson'], episodesLoaded: true });
    expect(nextShow.seasons?.[0].trailer_key).toBe('abc');
    expect(nextShow.seasons?.[0].episodes.map((ep) => [ep.title, ep.watched, ep.imdb_rating])).toEqual([
      ['Good News About Hell', true, 8.1],
      ['Episode 2', false, undefined],
    ]);
  });

  it('never overwrites what a title loaded itself, and returns the same objects when nothing is new', () => {
    const loaded = { ...film, description: 'Fresher.', descriptionLoaded: true };
    expect(withTitleDetails(loaded, details)).toBe(loaded);
    const items = [loaded];
    expect(mergeTitleDetails(items, details)).toBe(items);
    expect(mergeTitleDetails(items, undefined)).toBe(items);
  });

  it('leaves a show to load its own episodes when one is missing from the read', () => {
    const added = { ...show, seasons: [{ ...show.seasons![0], episodes: [...show.seasons![0].episodes, { id: 703, episode_number: 3, title: '' }] }] };
    const next = withTitleDetails(added, details);
    expect(next.episodesLoaded).toBe(false);
    expect(next.seasons?.[0].episodes[2].title).toBe('');
  });

  it('strips the detail fields for the library cache entry but keeps watch state', () => {
    const merged = withTitleDetails(show, details);
    const stripped = withoutTitleDetails(merged);
    expect(stripped).toMatchObject({ descriptionLoaded: false, episodesLoaded: false, description: undefined, creators: undefined });
    expect(stripped.seasons?.[0].episodes[0]).toEqual({ id: 701, episode_number: 1, title: '', watched: true });
    expect(withoutTitleDetails(film)).toBe(film);
  });
});
