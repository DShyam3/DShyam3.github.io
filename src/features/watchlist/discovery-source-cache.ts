import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { usedPreload } from '@/lib/load-metrics';
import { MAX_PERSISTED_AGE_MS } from '@/lib/query-cache-persistence';
import type { TMDBSearchResponse } from './tmdb-types';

/** Store the public TMDB page before adding personal reasons or filtering answered titles. */
export function discoverySourceOptions(endpoint: string, params: Record<string, string>, fetchPage: () => Promise<TMDBSearchResponse & { prepared?: boolean }>) {
  return queryOptions({
    queryKey: ['watchlist', 'discovery-source', endpoint, params] as const,
    queryFn: fetchPage,
    staleTime: MAX_PERSISTED_AGE_MS,
    gcTime: MAX_PERSISTED_AGE_MS,
    retry: false,
  });
}

// A prepared batch becomes part of the restored grid only when requested.
export async function readDiscoverySource(client: QueryClient, options: ReturnType<typeof discoverySourceOptions>) {
  const request = client.fetchQuery(options);
  usedPreload(client, options.queryKey);
  const page = await request;
  if (page.prepared) {
    const updatedAt = client.getQueryState(options.queryKey)?.dataUpdatedAt;
    client.setQueryData(options.queryKey, { ...page, prepared: false }, { updatedAt });
  }
  return page;
}
