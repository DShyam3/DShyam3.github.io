import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeAddressTitle, parseTitleSlug, previewSlug, titleSlug } from './useTitleInAddress';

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
