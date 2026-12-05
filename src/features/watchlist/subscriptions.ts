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

/** Special filter keys used in LibraryFiltersPopover for signed-in owners. */
export const FILTER_MY_SUBSCRIPTIONS = '__subscribed__' as const;
export const FILTER_WATCH_ONLINE = '__watch_online__' as const;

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

/**
 * Whether an item matches the active Library platform filter, including the
 * owner-only `My subscriptions` and `Watch online` smart filters.
 */
export function matchesPlatformFilter(
  item: PlatformAwareItem,
  selectedPlatform: string | null,
  subscribed: ReadonlySet<string> | null | undefined,
): boolean {
  if (!selectedPlatform) return true;

  if (selectedPlatform === FILTER_MY_SUBSCRIPTIONS) {
    if (!subscribed || subscribed.size === 0) return true;
    return resolveWatchAvailability(item, subscribed).mode === 'subscribed';
  }

  if (selectedPlatform === FILTER_WATCH_ONLINE) {
    if (!subscribed || subscribed.size === 0) return true;
    const availability = resolveWatchAvailability(item, subscribed);
    return availability.mode === 'online-only' || availability.mode === 'online-unsubscribed';
  }

  if (selectedPlatform === 'Online') {
    return itemPlatforms(item).length === 0;
  }

  return itemPlatforms(item).includes(selectedPlatform);
}
