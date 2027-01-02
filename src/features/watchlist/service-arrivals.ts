import { itemPlatforms } from './subscriptions';
import { PLATFORM_ALLOWLIST } from './sync-logic';
import type { WatchlistEvent } from './useWatchlistNews';
import { daysUntil } from './watchlist-utils';

const ARRIVAL_DAYS = 14;

const rank = (platform: string) => PLATFORM_ALLOWLIST.findIndex((entry) => entry.displayName === platform);

/**
 * Platform changes that put a title on one of the owner's services, newest
 * first. `from` and `to` are only the title's primary service; 'Online' or
 * null means no tracked service. One per title: a later change is flicker.
 */
export function serviceArrivals(
  events: WatchlistEvent[],
  subscribed: ReadonlySet<string> | null,
  today: Date,
): WatchlistEvent[] {
  if (!subscribed) return [];
  const mine = (platform: string | null) => !!platform && subscribed.has(platform);
  const changes = events.filter((event) => event.kind === 'platform_change');
  return changes
    .filter((event) => {
      const { from, to } = event.payload;
      if (!to || !mine(to)) return false;
      // A `to` later than `from` may have been there all along: `from` merely left.
      if (from && from !== 'Online' && (mine(from) || rank(to) >= rank(from))) return false;
      const age = daysUntil(event.occurred_at.slice(0, 10), today);
      if (age === null || age > 0 || age < -ARRIVAL_DAYS) return false;
      if (!itemPlatforms({ streaming_platform: event.platform ?? undefined, streaming_platforms: event.platforms }).includes(to)) return false;
      return !changes.some((earlier) =>
        earlier.entity_type === event.entity_type &&
        earlier.entity_id === event.entity_id &&
        earlier.occurred_at < event.occurred_at &&
        (mine(earlier.payload.from) || mine(earlier.payload.to)));
    })
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
}
