import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeAddressTitle, parseTitleSlug, personLink, previewSlug, titleLink, titleSlug } from './useTitleInAddress';

afterEach(() => vi.unstubAllGlobals());

describe('Watchlist title addresses', () => {
  it('keeps identical library and TMDB ids distinct across films and shows', () => {
    expect(parseTitleSlug(titleSlug({ id: '75', category: 'Movies' }))).toEqual({ preview: false, category: 'Movies', id: '75' });
    expect(parseTitleSlug(previewSlug('tv', 75))).toEqual({ preview: true, category: 'TV Shows', id: '75' });
    expect(parseTitleSlug('tmdb-movie-0')).toBeNull();
    expect(parseTitleSlug('movie-9007199254740992')).toBeNull();
  });

  it('closes a bookmark in place while preserving its shelf, search, and fragment', () => {
    vi.stubGlobal('window', { location: new URL('https://example.test/watchlist/library?shelf=to-watch&q=test&title=movie-75#content'), history: { state: null } });
    const navigate = vi.fn();
    closeAddressTitle('movie-75', navigate);
    expect(navigate).toHaveBeenCalledWith({ pathname: '/watchlist/library', search: 'shelf=to-watch&q=test', hash: '#content' }, { replace: true, preventScrollReset: true });
  });

  it('pops a clicked title and ignores cleanup after its history entry changed', () => {
    vi.stubGlobal('window', { location: new URL('https://example.test/watchlist?title=movie-75'), history: { state: { usr: { watchlistTitleEntry: true } } } });
    const navigate = vi.fn();
    closeAddressTitle('tv-75', navigate);
    expect(navigate).not.toHaveBeenCalled();
    closeAddressTitle('movie-75', navigate);
    expect(navigate).toHaveBeenCalledWith(-1);
  });
});

describe('links to a title and a person', () => {
  const here = { search: '?tab=stats&name=Ann+Example&person=7', state: { watchlistPersonEntry: true } };

  it('opens a title without the person, who stays on the Back step', () => {
    expect(titleLink(here, 'tv-1')).toEqual({ to: { search: '?tab=stats&title=tv-1' }, state: { watchlistTitleEntry: true } });
  });

  it('opens a person over the title, keeping how it was opened', () => {
    expect(personLink({ search: '?title=tv-1', state: { watchlistTitleEntry: true } }, 'Cy Example')).toEqual({
      to: { search: '?title=tv-1&name=Cy+Example' },
      state: { watchlistTitleEntry: true, watchlistPersonEntry: true },
    });
  });
});
