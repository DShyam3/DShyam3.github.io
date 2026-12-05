import { describe, expect, it } from 'vitest';
import { providerSearchUrl } from './provider-links';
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

  it('uses primevideo.com for Prime Video so mobile triggers the Prime Video app', () => {
    expect(providerSearchUrl('Prime Video', 'The Boys')).toBe(
      'https://www.primevideo.com/search/ref=atv_nb_sr?phrase=The%20Boys',
    );
  });

  it('returns null for Online and unknown platforms', () => {
    expect(providerSearchUrl('Online', 'Tulsa King')).toBeNull();
    expect(providerSearchUrl(null, 'Tulsa King')).toBeNull();
    expect(providerSearchUrl('UnknownService', 'Tulsa King')).toBeNull();
  });
});
