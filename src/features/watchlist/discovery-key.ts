/** What Discover calls a title. On its own, so the taste rules and the feeds built on them can both use it. */
import type { WatchlistItem } from './watchlist-types';

export type DiscoveryMedia = 'movie' | 'tv';

export const discoveryKey = (media: DiscoveryMedia, id: number) => `${media}:${id}`;

export const mediaOf = (item: WatchlistItem): DiscoveryMedia => (item.category === 'Movies' ? 'movie' : 'tv');
