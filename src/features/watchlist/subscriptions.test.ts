import { describe, expect, it } from 'vitest';
import {
  FILTER_MY_SUBSCRIPTIONS,
  FILTER_WATCH_ONLINE,
  itemPlatforms,
  matchesPlatformFilter,
  resolveWatchAvailability,
} from './subscriptions';

describe('itemPlatforms', () => {
  it('uses streaming_platforms when synced, excluding Online', () => {
    expect(
      itemPlatforms({
        streaming_platform: 'Netflix',
        streaming_platforms: ['Netflix', 'Prime Video'],
      }),
    ).toEqual(['Netflix', 'Prime Video']);

    expect(
      itemPlatforms({
        streaming_platform: 'Online',
        streaming_platforms: [],
      }),
    ).toEqual([]);
  });

  it('falls back to streaming_platform when streaming_platforms is null/undefined', () => {
    expect(itemPlatforms({ streaming_platform: 'Paramount+' })).toEqual(['Paramount+']);
    expect(itemPlatforms({ streaming_platform: 'Online' })).toEqual([]);
  });
});

describe('resolveWatchAvailability', () => {
  const subs = new Set(['Netflix', 'Prime Video', 'BBC iPlayer']);

  it('returns default mode for visitors or empty subscription sets', () => {
    expect(resolveWatchAvailability({ streaming_platform: 'Paramount+' }, null)).toEqual({
      mode: 'default',
      platform: 'Paramount+',
      allPlatforms: ['Paramount+'],
    });
    expect(resolveWatchAvailability({ streaming_platform: 'Paramount+' }, new Set())).toEqual({
      mode: 'default',
      platform: 'Paramount+',
      allPlatforms: ['Paramount+'],
    });
  });

  it('promotes a subscribed service even when it is not the first platform', () => {
    expect(
      resolveWatchAvailability(
        {
          streaming_platform: 'Paramount+',
          streaming_platforms: ['Paramount+', 'Prime Video', 'Netflix'],
        },
        subs,
      ),
    ).toEqual({
      mode: 'subscribed',
      platform: 'Prime Video',
      otherSubscribed: ['Netflix'],
      allPlatforms: ['Paramount+', 'Prime Video', 'Netflix'],
    });
  });

  it('resolves Tulsa King on Paramount+ without Paramount+ sub to online-unsubscribed', () => {
    expect(
      resolveWatchAvailability({ streaming_platform: 'Paramount+' }, subs),
    ).toEqual({
      mode: 'online-unsubscribed',
      fallbackPlatform: 'Paramount+',
      allPlatforms: ['Paramount+'],
    });
  });

  it('resolves Online titles to online-only', () => {
    expect(
      resolveWatchAvailability({ streaming_platform: 'Online', streaming_platforms: [] }, subs),
    ).toEqual({
      mode: 'online-only',
      allPlatforms: [],
    });
  });
});

describe('matchesPlatformFilter', () => {
  const subs = new Set(['Netflix', 'Prime Video']);
  const tulsaKing = { streaming_platform: 'Paramount+', streaming_platforms: ['Paramount+'] };
  const multi = { streaming_platform: 'Disney+', streaming_platforms: ['Disney+', 'Prime Video'] };
  const onlineOnly = { streaming_platform: 'Online', streaming_platforms: [] };

  it('matches My subscriptions against all stored platforms', () => {
    expect(matchesPlatformFilter(multi, FILTER_MY_SUBSCRIPTIONS, subs)).toBe(true);
    expect(matchesPlatformFilter(tulsaKing, FILTER_MY_SUBSCRIPTIONS, subs)).toBe(false);
    expect(matchesPlatformFilter(onlineOnly, FILTER_MY_SUBSCRIPTIONS, subs)).toBe(false);
  });

  it('matches Watch online for both unsubscribed services and online-only titles', () => {
    expect(matchesPlatformFilter(tulsaKing, FILTER_WATCH_ONLINE, subs)).toBe(true);
    expect(matchesPlatformFilter(onlineOnly, FILTER_WATCH_ONLINE, subs)).toBe(true);
    expect(matchesPlatformFilter(multi, FILTER_WATCH_ONLINE, subs)).toBe(false);
  });

  it('matches specific platform filters across multi-platform titles', () => {
    expect(matchesPlatformFilter(multi, 'Prime Video', subs)).toBe(true);
    expect(matchesPlatformFilter(multi, 'Disney+', subs)).toBe(true);
    expect(matchesPlatformFilter(tulsaKing, 'Paramount+', subs)).toBe(true);
    expect(matchesPlatformFilter(onlineOnly, 'Online', subs)).toBe(true);
    expect(matchesPlatformFilter(tulsaKing, 'Online', subs)).toBe(false);
  });
});
