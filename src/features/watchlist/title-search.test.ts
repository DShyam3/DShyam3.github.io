import { describe, expect, it } from 'vitest';
import { searchEntries } from '@/collections/record-search';
import type { TitleDetails } from './title-details-query';
import { titleEntries } from './title-search';
import type { WatchlistItem } from './watchlist-types';

const item = (id: string, title: string, more: Partial<WatchlistItem> = {}) =>
  ({ id, title, category: 'Movies', year: 2020, created_at: '', ...more }) as WatchlistItem;
const library = [
  item('1', 'Example Film'),
  item('1', 'Example Show', { category: 'TV Shows' }),
  item('3', 'Example Secret', { library_state: 'hidden' }),
];
const details = { titles: { 'Movies:1': { description: '', directors: ['Ann Sample'], top_cast: ['Bo Tester'] } }, episodes: {}, seasonTrailers: {} } as TitleDetails;

const find = (details: TitleDetails | undefined, query: string, isAdmin = false) =>
  searchEntries(titleEntries(library, details, isAdmin), query).flatMap((group) => group.hits);

describe('titleEntries', () => {
  it('opens a film and a show that share an id at their own addresses', () => {
    expect(titleEntries(library, undefined, false).map((entry) => entry.to))
      .toEqual(['/watchlist/library?title=movie-1', '/watchlist/library?title=tv-1']);
  });

  it('finds a title by its people once they are loaded, and says who matched', () => {
    expect(find(undefined, 'tester')).toEqual([]);
    expect(find(details, 'tester')[0]).toMatchObject({ title: 'Example Film', subtitle: 'Ann Sample, Bo Tester' });
  });

  it('keeps a hidden title from a visitor', () => {
    expect(find(details, 'secret')).toEqual([]);
    expect(find(details, 'secret', true)).toHaveLength(1);
  });
});
