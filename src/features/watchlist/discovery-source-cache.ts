import { queryOptions } from '@tanstack/react-query';
import { MAX_PERSISTED_AGE_MS } from '@/lib/query-cache-persistence';
import type { TMDBSearchResponse } from './tmdb-types';

/** Store the public TMDB page before adding personal reasons or filtering answered titles. */
export function discoverySourceOptions(endpoint: string, params: Record<string, string>, fetchPage: () => Promise<TMDBSearchResponse>) {
  return queryOptions({
    queryKey: ['watchlist', 'discovery-source', endpoint, params] as const,
    queryFn: fetchPage,
    staleTime: MAX_PERSISTED_AGE_MS,
    gcTime: MAX_PERSISTED_AGE_MS,
    retry: false,
  });
}
