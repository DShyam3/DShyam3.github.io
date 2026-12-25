import { discoveryKey, mediaOf } from './discovery-key';
import type { WatchlistItem } from './watchlist-types';

// Search results have no credits. Use the people in cached library credits to
// choose which favourites to ask about, without a detail request per suggestion.
export function preferredCreditSeeds(
  usable: readonly WatchlistItem[],
  favouriteKeys: ReadonlySet<string>,
  seen: ReadonlySet<WatchlistItem>,
  ratings: ReadonlyMap<WatchlistItem, number>,
): Set<string> {
  const first = new Map<string, string>();
  const repeated = new Set<string>();
  const strong = new Set<string>();
  for (const item of usable) {
    if (!item.tmdb_id || !(item.directors || item.creators || item.top_cast)) continue;
    const media = mediaOf(item);
    const key = discoveryKey(media, item.tmdb_id);
    if (favouriteKeys.has(key) || (ratings.get(item) ?? 0) >= 8) strong.add(key);
    else if (!seen.has(item)) continue;
    const makers = media === 'movie' ? item.directors : item.creators;
    for (const [role, names] of [['maker', makers], ['cast', item.top_cast]] as const) {
      if (!Array.isArray(names)) continue;
      for (const raw of names) {
        if (typeof raw !== 'string') continue;
        const name = raw.trim().replace(/\s+/g, ' ').toLowerCase();
        if (!name) continue;
        const person = `${media}:${role}:${name}`;
        const other = first.get(person);
        if (!other) first.set(person, key);
        else if (other !== key) {
          repeated.add(other);
          repeated.add(key);
        }
      }
    }
  }
  return new Set([...strong].filter(key => repeated.has(key)));
}
