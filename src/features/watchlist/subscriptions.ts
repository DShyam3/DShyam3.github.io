/**
 * Pure streaming-subscription helpers for the Watchlist.
 *
 * Owner-only subscription sets override how a title is presented:
 * - If any of the title's UK platforms is in the owner's active services,
 *   that platform is promoted as the primary watch option.
 * - If the title streams on a tracked UK service the owner does NOT have
 *   (e.g. Tulsa King on Paramount+), it resolves to `online-unsubscribed`
 *   so the UI shows "Watch online" while still acknowledging the provider.
 * - Visitors (or an owner who has not configured any services yet) get
 *   `default`, keeping raw platform badges unchanged.
 */

export const PAID_SUBSCRIPTION_PLATFORMS = [
  'Netflix',
  'Prime Video',
  'Disney+',
  'Apple TV+',
  'NOW',
  'Paramount+',
  'Crunchyroll',
] as const;

export const FREE_UK_PLATFORMS = [
  'BBC iPlayer',
  'ITVX',
  'Channel 4',
] as const;

export const TRACKED_PLATFORMS = [
  ...PAID_SUBSCRIPTION_PLATFORMS,
  ...FREE_UK_PLATFORMS,
] as const;

export type TrackedPlatform = (typeof TRACKED_PLATFORMS)[number];

/** A title on none of the tracked services: a switch of its own in the filter. */
export const NO_SERVICE = 'Online';
/** Every switch in the platform filter, in the order it shows them. */
export const PLATFORM_SWITCHES: readonly string[] = [...TRACKED_PLATFORMS, NO_SERVICE];

/** The owner's own services, whichever they are on the day. */
const MY_SUBSCRIPTIONS = '__subscribed__';
/** A choice older links can hold. It now sets the switches. */
const OLD_WATCH_ONLINE = '__watch_online__';

export interface PlatformAwareItem {
  streaming_platform?: string;
  streaming_platforms?: string[] | null;
}

export type WatchAvailability =
  | { mode: 'default'; platform: string | undefined; allPlatforms: string[] }
  | { mode: 'subscribed'; platform: string; otherSubscribed: string[]; allPlatforms: string[] }
  | { mode: 'online-unsubscribed'; fallbackPlatform: string; allPlatforms: string[] }
  | { mode: 'online-only'; allPlatforms: [] };

/**
 * All tracked streaming services a title is available on (excluding `'Online'`).
 * Uses the multi-platform array once synced, falling back to the single primary
 * `streaming_platform` column for older rows.
 */
export function itemPlatforms(item: PlatformAwareItem): string[] {
  if (Array.isArray(item.streaming_platforms)) {
    return item.streaming_platforms.filter((p) => Boolean(p) && p !== 'Online');
  }
  if (item.streaming_platform && item.streaming_platform !== 'Online') {
    return [item.streaming_platform];
  }
  return [];
}

/**
 * Resolve how a title's streaming availability should be displayed for the
 * current viewer. Pass `null` (or an empty set) for signed-out visitors or
 * before the owner selects any services.
 */
export function resolveWatchAvailability(
  item: PlatformAwareItem,
  subscribed: ReadonlySet<string> | null | undefined,
): WatchAvailability {
  const allPlatforms = itemPlatforms(item);

  if (!subscribed || subscribed.size === 0) {
    return {
      mode: 'default',
      platform: item.streaming_platform,
      allPlatforms,
    };
  }

  const matchedSubscribed = allPlatforms.filter((p) => subscribed.has(p));
  if (matchedSubscribed.length > 0) {
    const [platform, ...otherSubscribed] = matchedSubscribed;
    return {
      mode: 'subscribed',
      platform,
      otherSubscribed,
      allPlatforms,
    };
  }

  if (allPlatforms.length > 0) {
    return {
      mode: 'online-unsubscribed',
      fallbackPlatform: allPlatforms[0],
      allPlatforms,
    };
  }

  return {
    mode: 'online-only',
    allPlatforms: [],
  };
}

const allBut = (on: Iterable<string>): Set<string> => {
  const kept = new Set(on);
  return new Set(PLATFORM_SWITCHES.filter((platform) => !kept.has(platform)));
};

/**
 * The services an address turns off. `-Netflix,ITVX` names them, `Netflix`
 * alone leaves only that one on, and nothing leaves every service on. Nothing
 * known, or everything off, counts as nothing off.
 * My services is kept as that, so it follows a service taken up or dropped.
 */
export function platformsOff(value: string | null, subscribed: ReadonlySet<string> | null | undefined): ReadonlySet<string> {
  const mine = subscribed && subscribed.size > 0 ? subscribed : null;
  let off = new Set<string>();
  if (value?.startsWith('-')) {
    const named = value.slice(1).split(',');
    off = new Set(PLATFORM_SWITCHES.filter((platform) => named.includes(platform)));
  } else if (value === MY_SUBSCRIPTIONS) off = mine ? allBut(mine) : off;
  else if (value === OLD_WATCH_ONLINE) off = new Set(mine);
  else if (value && PLATFORM_SWITCHES.includes(value)) off = allBut([value]);
  return off.size < PLATFORM_SWITCHES.length ? off : new Set();
}

/** The address for a set of services turned off; null when every one is on. */
export function platformsOffParam(off: ReadonlySet<string>, subscribed?: ReadonlySet<string> | null): string | null {
  if (isOnlyMine(off, subscribed)) return MY_SUBSCRIPTIONS;
  const on = PLATFORM_SWITCHES.filter((platform) => !off.has(platform));
  if (on.length === PLATFORM_SWITCHES.length || on.length === 0) return null;
  return on.length === 1 ? on[0] : `-${PLATFORM_SWITCHES.filter((platform) => off.has(platform)).join(',')}`;
}

/** The services to turn off so that only the owner's own stay on. */
export const allButMine = (subscribed: ReadonlySet<string>): ReadonlySet<string> => allBut(subscribed);

/** Whether exactly the owner's own services are on. */
export function isOnlyMine(off: ReadonlySet<string>, subscribed?: ReadonlySet<string> | null): boolean {
  if (!subscribed || subscribed.size === 0) return false;
  const others = allButMine(subscribed);
  return others.size === off.size && [...others].every((platform) => off.has(platform));
}

/**
 * How many services are off among those with a title in `counts`. One with
 * nothing on the shelf has no switch there and hides nothing.
 */
export const countPlatformsOff = (off: ReadonlySet<string>, counts: Record<string, number>): number =>
  [...off].filter((platform) => counts[platform] > 0).length;

/** Whether a title shows with these services off: it does if any service it is on is still on. */
export function matchesPlatformFilter(item: PlatformAwareItem, off: ReadonlySet<string>): boolean {
  if (off.size === 0) return true;
  // A service with no switch yet counts as none, or nothing could turn its titles off.
  const platforms = itemPlatforms(item).filter((platform) => PLATFORM_SWITCHES.includes(platform));
  return platforms.length > 0 ? platforms.some((platform) => !off.has(platform)) : !off.has(NO_SERVICE);
}
