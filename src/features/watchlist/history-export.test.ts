import { describe, expect, it } from 'vitest';
import type { WatchRecord } from './diary';
import { diaryRows, scoreRows } from './history-export';
import { cleanNote } from './notes-query';
import type { Rewatch } from './rewatch';
import type { WatchlistItem } from './watchlist-types';

const film: WatchlistItem = {
  id: '1', title: 'Invented film', category: 'Movies', created_at: '', watched: true, watched_at: '2026-07-01T23:30:00Z',
  runtime: 100, genres: ['Drama', 'Comedy'], streaming_platform: 'Netflix', personal_rating: 8.5, imdb_rating: 7.1,
};
const show: WatchlistItem = {
  id: '1', title: 'Invented show', category: 'TV Shows', created_at: '',
  seasons: [{
    season_number: 1, personal_rating: 7, episodes: [
      { id: 11, episode_number: 1, title: '', watched: true, watched_at: '2026-07-03T20:00:00Z', runtime: 30, personal_rating: 9 },
      { id: 12, episode_number: 2, title: 'Two', watched: true, watched_at: null },
      { id: 13, episode_number: 3, title: '', watched: false },
    ],
  }],
};
const records = [{ kind: 'episode', id: 11, episodeTitle: 'One' }, { kind: 'movie', id: 12, episodeTitle: 'No' }] as WatchRecord[];
const again: Rewatch = { id: 1, kind: 'show', titleId: '1', seasonNumber: null, watchedOn: '2026-07-03', title: 'Invented show', poster: null, runtime: null };

describe('history export', () => {
  it('has every watch, latest first, undated ones last, each on its local day', () => {
    const [headings, ...rows] = diaryRows([film, show], records, [again], 'Europe/London');
    expect(rows.every((row) => row.length === headings.length)).toBe(true);
    expect(rows.map((row) => row.slice(0, 7))).toEqual([
      ['2026-07-03', 'Yes', 'Series', 'Invented show', null, null, null],
      ['2026-07-03', null, 'Episode', 'Invented show', 1, 1, 'One'],
      ['2026-07-02', null, 'Film', 'Invented film', null, null, null],
      [null, null, 'Episode', 'Invented show', 1, 2, 'Two'],
    ]);
    expect(rows[2].slice(7)).toEqual([100, 8.5, 'Netflix', 'Drama, Comedy']);
  });

  it('has each score once, and a title with only a note', () => {
    const [, ...rows] = scoreRows([show, film], { 'show:1': 'Worth a second go' });
    expect(rows.map((row) => row.slice(0, 6))).toEqual([
      ['Film', 'Invented film', null, null, 8.5, undefined],
      ['Series', 'Invented show', null, null, undefined, 'Worth a second go'],
      ['Season', 'Invented show', 1, null, 7],
      ['Episode', 'Invented show', 1, 1, 9, null],
    ]);
  });
});

it('keeps a note to one line, and takes it away when nothing is typed', () => {
  expect(cleanNote('  two\nlines\t here ')).toBe('two lines here');
  expect(cleanNote(' \n ')).toBeNull();
});
