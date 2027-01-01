import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { libraryHref, libraryViewFromParams, namesLibraryView, withLibraryView, type LibraryView } from './watchlist-shelves';

const params = (search: string) => new URLSearchParams(search);

describe('library view in the address', () => {
  it('round-trips a view and keeps an open title', () => {
    const view: LibraryView = {
      shelf: 'Up to date',
      type: 'tv',
      query: 'sever',
      searchAllShelves: false,
      platform: 'Apple TV+',
      genre: 'Drama',
      autoCategory: 'Sci-Fi',
      status: 'Returning Series',
      sort: 'recent',
    };
    const address = withLibraryView(params('title=tv-3'), view);
    expect(address.get('title')).toBe('tv-3');
    expect(address.get('shelf')).toBe('up-to-date');
    expect(libraryViewFromParams(address, 'all')).toEqual(view);
    // Written again, it is the same address: no navigation loop.
    expect(withLibraryView(address, view).toString()).toBe(address.toString());
  });

  it('takes a bare address as everything, and one that only opens a title as no change', () => {
    expect(namesLibraryView(params(''))).toBe(true);
    expect(namesLibraryView(params('shelf=upcoming'))).toBe(true);
    expect(namesLibraryView(params('title=movie-7'))).toBe(false);
  });

  it('leaves defaults out and starts a plain visit from the last type picked', () => {
    const plain = libraryViewFromParams(params(''), 'movie');
    expect(plain).toMatchObject({ shelf: 'Watching', type: 'movie', query: '', searchAllShelves: true, sort: 'alphabetical' });
    expect(withLibraryView(params(''), plain).toString()).toBe('shelf=watching&type=movie');
  });

  it('opens an old ?category= link on its shelf, on All unless it names a type', () => {
    expect(libraryViewFromParams(params('category=to-watch'), 'movie')).toMatchObject({ shelf: 'To watch', type: 'all' });
    expect(libraryViewFromParams(params('category=tv-shows'), 'movie')).toMatchObject({ shelf: 'To watch', type: 'tv' });
    expect(libraryViewFromParams(params('shelf=finished'), 'all')).toMatchObject({ shelf: 'Watching' });
    expect(withLibraryView(params('category=to-watch'), libraryViewFromParams(params('category=to-watch'), 'all')).has('category')).toBe(false);
  });

  it('ignores what the page cannot show', () => {
    expect(libraryViewFromParams(params('shelf=nowhere&type=books&kind=Opera&sort=rating&genre=' + 'x'.repeat(81)), 'all'))
      .toMatchObject({ shelf: 'Watching', type: 'all', autoCategory: null, sort: 'alphabetical', genre: null });
  });
});

describe('libraryHref', () => {
  it('names one shelf with a genre on, which the page reads back', () => {
    const href = libraryHref('To watch', 'Sci-Fi & Fantasy');
    const [path, query] = href.split('?');
    expect(path).toBe('/watchlist/library');
    const view = libraryViewFromParams(new URLSearchParams(query), 'movie');
    expect([view.shelf, view.type, view.genre]).toEqual(['To watch', 'all', 'Sci-Fi & Fantasy']);
  });

  it('sends Finished to its own page', () => {
    expect(libraryHref('Finished', 'Drama')).toBe('/watchlist/finished?type=all&genre=Drama');
  });
});
