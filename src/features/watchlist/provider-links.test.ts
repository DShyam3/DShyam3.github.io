import { describe, expect, it } from 'vitest';
import { providerSearchUrl, providerWatchUrl, watchLinkFromUrl } from './provider-links';
import { TRACKED_PLATFORMS } from './subscriptions';

describe('providerSearchUrl', () => {
  it('builds a valid https URL for every tracked platform', () => {
    const homeOnly = new Set(['Disney+', 'Channel 4']);
    for (const platform of TRACKED_PLATFORMS) {
      const url = providerSearchUrl(platform, 'Tulsa King');
      expect(url).toBeTruthy();
      expect(url).toMatch(/^https:\/\//);
      if (!homeOnly.has(platform)) {
        expect(url).toContain('Tulsa%20King');
      }
    }
  });

  it('uses UK Apple TV+ search and working home URLs for Disney+ and Channel 4', () => {
    expect(providerSearchUrl('Apple TV+', 'Severance')).toBe(
      'https://tv.apple.com/gb/search?term=Severance',
    );
    expect(providerSearchUrl('Disney+', 'Percy Jackson')).toBe(
      'https://www.disneyplus.com/home',
    );
    expect(providerSearchUrl('Channel 4', 'Taskmaster')).toBe(
      'https://www.channel4.com/',
    );
  });

  it('uses primevideo.com for Prime Video and strips trailing release year from search queries', () => {
    expect(providerSearchUrl('Prime Video', 'The Boys')).toBe(
      'https://www.primevideo.com/search/ref=atv_nb_sr?phrase=The%20Boys',
    );
    expect(providerSearchUrl('Prime Video', '12 Strong (2018)')).toBe(
      'https://www.primevideo.com/search/ref=atv_nb_sr?phrase=12%20Strong',
    );
  });

  it('returns null for Online and unknown platforms', () => {
    expect(providerSearchUrl('Online', 'Tulsa King')).toBeNull();
    expect(providerSearchUrl(null, 'Tulsa King')).toBeNull();
    expect(providerSearchUrl('UnknownService', 'Tulsa King')).toBeNull();
  });
});

describe('watchLinkFromUrl', () => {
  it('recognises and normalises streaming deep links across providers', () => {
    expect(watchLinkFromUrl('https://tv.apple.com/us/show/the-morning-show/umc.cmc.25tn3v8ku4b39tr6ccgb8nl6m')).toEqual([
      'Apple TV+',
      'https://tv.apple.com/gb/show/umc.cmc.25tn3v8ku4b39tr6ccgb8nl6m',
    ]);
    expect(watchLinkFromUrl('https://www.amazon.com/gp/video/detail/B08WJN83XZ/')).toEqual([
      'Prime Video',
      'https://www.primevideo.com/detail/B08WJN83XZ',
    ]);
    expect(watchLinkFromUrl('https://www.disneyplus.com/series/percy-jackson/ql33aq42HBdr')).toEqual([
      'Disney+',
      'https://www.disneyplus.com/series/percy-jackson/ql33aq42HBdr',
    ]);
    expect(watchLinkFromUrl('https://www.netflix.com/gb/title/80057281')).toEqual([
      'Netflix',
      'https://www.netflix.com/title/80057281',
    ]);
    expect(watchLinkFromUrl('https://www.channel4.com/programmes/taskmaster')).toEqual([
      'Channel 4',
      'https://www.channel4.com/programmes/taskmaster',
    ]);
    expect(watchLinkFromUrl('https://www.crunchyroll.com/series/GY9PJ5KWR/naruto')).toEqual([
      'Crunchyroll',
      'https://www.crunchyroll.com/series/GY9PJ5KWR/naruto',
    ]);
  });

  it('rejects bare home pages, non-streaming domains, and non-http protocols', () => {
    expect(watchLinkFromUrl('https://www.disneyplus.com/home')).toBeNull();
    expect(watchLinkFromUrl('https://www.example.com/movie/123')).toBeNull();
    expect(watchLinkFromUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('providerWatchUrl', () => {
  it('prefers verified direct watch_links over fallback search URLs', () => {
    const links = {
      'Apple TV+': 'https://tv.apple.com/gb/show/umc.cmc.25tn3v8ku4b39tr6ccgb8nl6m',
      'Prime Video': 'https://www.primevideo.com/detail/0K677J96WQ96K6UY6BL15O70CO',
    };
    expect(providerWatchUrl('Apple TV+', 'The Morning Show', links)).toBe(
      'https://tv.apple.com/gb/show/umc.cmc.25tn3v8ku4b39tr6ccgb8nl6m',
    );
    expect(providerWatchUrl('Prime Video', 'Invincible', links)).toBe(
      'https://www.primevideo.com/detail/0K677J96WQ96K6UY6BL15O70CO',
    );
    expect(providerWatchUrl('Netflix', 'Stranger Things', links)).toBe(
      'https://www.netflix.com/search?q=Stranger%20Things',
    );
  });

  it('ignores non-https watch_links entries and falls back safely', () => {
    expect(providerWatchUrl('Netflix', 'Dark', { Netflix: 'javascript:alert(1)' })).toBe(
      'https://www.netflix.com/search?q=Dark',
    );
  });
});
