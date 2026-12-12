import type { QueryClient } from '@tanstack/react-query';

const firstReads = new Set(['library', 'ratings', 'dismissed-suggestions', 'not-seen', 'discovery']);

// The main thread can be idle while the network is still loading For You.
// Refreshes and extra pages already have data on screen and need no head start.
export function discoveryLoading(client: QueryClient, pathname: string): boolean {
  return pathname.startsWith('/watchlist/discover') && client.isFetching({
    queryKey: ['watchlist'],
    predicate: ({ queryKey, state }) => state.status === 'pending' && firstReads.has(String(queryKey[1])),
  }) > 0;
}

/** Remembered choices; unavailable storage falls back to the default. */
function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return allowed.find((value) => value === stored) ?? fallback;
  } catch {
    return fallback;
  }
}

export const readNewsType = () => readStored('watchlist-news-type', ['all', 'movie', 'tv'], 'all');
export const readDiscoverSection = () => readStored('watchlist-discover-section', ['coming_soon', 'might_like'], 'coming_soon');
