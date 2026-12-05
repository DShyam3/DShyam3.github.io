import { describe, expect, it } from 'vitest';
import { providerSearchUrl } from './provider-links';
import { TRACKED_PLATFORMS } from './subscriptions';

describe('providerSearchUrl', () => {
  it('builds a valid https search URL for every tracked platform', () => {
    for (const platform of TRACKED_PLATFORMS) {
      const url = providerSearchUrl(platform, 'Tulsa King');
      expect(url).toBeTruthy();
      expect(url).toMatch(/^https:\/\//);
      expect(url).toContain('Tulsa%20King');
    }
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
