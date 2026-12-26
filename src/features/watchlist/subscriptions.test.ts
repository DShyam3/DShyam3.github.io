import { describe, expect, it } from 'vitest';
import {
  allButMine,
  countPlatformsOff,
  itemPlatforms,
  matchesPlatformFilter,
  PLATFORM_SWITCHES,
  platformsOff,
  platformsOffParam,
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

describe('platform switches', () => {
  const both = { streaming_platforms: ['Netflix', 'Prime Video'] };
  const paramount = { streaming_platforms: ['Paramount+'] };
  const none = { streaming_platform: 'Online', streaming_platforms: [] };
  const mine = new Set(['Netflix', 'BBC iPlayer']);
  /** What shows, of the three above, for an address. */
  const shows = (value: string | null, subscribed: ReadonlySet<string> | null = null) =>
    [both, paramount, none].map((item) => matchesPlatformFilter(item, platformsOff(value, subscribed)));

  it('shows everything with none off', () => {
    expect(shows(null)).toEqual([true, true, true]);
  });
  it('leaves one out, keeping a title that is on another service too', () => {
    expect(shows('-Netflix')).toEqual([true, true, true]);
    expect(shows('-Netflix,Prime Video')).toEqual([false, true, true]);
    expect(shows('-Paramount+')).toEqual([true, false, true]);
  });
  it('has a switch of its own for titles on no service', () => {
    expect(shows('-Online')).toEqual([true, true, false]);
    expect(shows('Online')).toEqual([false, false, true]);
  });
  it('still opens old links: one service, my subscriptions, watch online', () => {
    expect(shows('Prime Video')).toEqual([true, false, false]);
    expect(shows('__subscribed__', mine)).toEqual([true, false, false]);
    expect(shows('__watch_online__', mine)).toEqual([true, true, true]);
    expect(shows('__subscribed__')).toEqual([true, true, true]);
  });
  it('never hides everything for an address it cannot read or one that turns all off', () => {
    expect(shows('Betamax')).toEqual([true, true, true]);
    expect(shows(`-${PLATFORM_SWITCHES.join(',')}`)).toEqual([true, true, true]);
  });
  it('counts only the services off that have something on the shelf', () => {
    expect(countPlatformsOff(new Set(['Netflix', 'NOW']), { Netflix: 3, NOW: 0, ITVX: 2 })).toBe(1);
  });
  it('keeps My services as that, so a service taken up later shows', () => {
    const kept = platformsOffParam(allButMine(mine), mine);
    expect(platformsOff(kept, new Set([...mine, 'NOW'])).has('NOW')).toBe(false);
    expect(platformsOffParam(new Set(['Netflix']), mine)).toBe('-Netflix');
  });
  it('counts a service without a switch as none', () => {
    const unknown = { streaming_platforms: ['Betamax'] };
    expect(matchesPlatformFilter(unknown, platformsOff('Netflix', null))).toBe(false);
    expect(matchesPlatformFilter(unknown, platformsOff('-Netflix', null))).toBe(true);
  });
  it('writes an address that reads back the same', () => {
    expect(platformsOffParam(new Set())).toBeNull();
    for (const off of [new Set(['ITVX']), new Set(['Netflix', 'Disney+']), allButMine(mine), allButMine(new Set(['NOW']))]) {
      expect(platformsOff(platformsOffParam(off), null)).toEqual(off);
    }
    expect(platformsOffParam(allButMine(new Set(['NOW'])))).toBe('NOW');
  });
});
