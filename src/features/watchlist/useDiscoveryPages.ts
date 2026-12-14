import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { flushPublicQueryPersistence, MAX_PERSISTED_AGE_MS, waitForPublicQueryRestore } from '@/lib/query-cache-persistence';
import { discoverySourceOptions, readDiscoverySource } from './discovery-source-cache';
import { usedPreload } from '@/lib/load-metrics';
import type { DiscoveryItem, DiscoverySource } from './discovery';
import type { TMDBSearchResponse } from './tmdb-types';

type ReadSource = (endpoint: string, params: Record<string, string>) => Promise<TMDBSearchResponse>;
type Loaded = { items: DiscoveryItem[]; failed: boolean };
type Page<C> = Loaded & { context: C };
type Param<C> = { index: number; context: C | null };

export function sourceItems(source: DiscoverySource, data: TMDBSearchResponse): DiscoveryItem[] {
  return (data.results ?? [])
    .filter((row) => !(row as { adult?: boolean }).adult)
    .map((row) => ({
      ...row, media: source.media, reason: source.reason, kind: source.kind,
      seedKey: source.seedKey, shortReason: source.shortReason,
      ...(source.wildcard ? { wildcard: true } : {}),
    }));
}

export async function loadSources(sources: DiscoverySource[], read: ReadSource): Promise<Loaded> {
  const results = await Promise.allSettled(sources.map(async (source) =>
    sourceItems(source, await read(source.endpoint, source.params))));
  if (results.length && results.every((result) => result.status === 'rejected')) {
    throw new Error('Failed to load suggestions');
  }
  return {
    items: results.flatMap((result) => result.status === 'fulfilled' ? result.value : []),
    failed: results.some((result) => result.status === 'rejected'),
  };
}

interface Feed<C> {
  queryKey: QueryKey;
  enabled: boolean;
  staleTime: number;
  limit: number;
  context: C;
  sources: (context: C, index: number) => DiscoverySource[];
  read: ReadSource;
}

// Rebuild completed pages in one pass, including pages with zero results.
// The infinite query then continues at the first missing page. Personal
// reasons and rankings are always rebuilt from the current library.
export function restoreDiscoveryPages<C>(client: QueryClient, feed: Feed<C>) {
  if (client.getQueryData(feed.queryKey)) return;
  const pages: Page<C>[] = [];
  const pageParams: Param<C>[] = [];
  if (!client.getQueryCache().find({ queryKey: ['watchlist', 'discovery-source'], exact: false })) return;
  completed: for (let index = 0; index < feed.limit; index++) {
    const items: DiscoveryItem[] = [];
    const consumed: QueryKey[] = [];
    for (const source of feed.sources(feed.context, index)) {
      const options = discoverySourceOptions(source.endpoint, source.params, () => feed.read(source.endpoint, source.params));
      const cached = client.getQueryState(options.queryKey);
      if (!cached?.data || (index > 0 && cached.data.prepared) || Date.now() - cached.dataUpdatedAt >= MAX_PERSISTED_AGE_MS) {
        continue completed;
      }
      try {
        items.push(...sourceItems(source, cached.data));
        consumed.push(options.queryKey);
      } catch {
        client.removeQueries({ queryKey: options.queryKey, exact: true });
        continue completed;
      }
    }
    for (const key of consumed) usedPreload(client, key);
    pages.push({ context: feed.context, items, failed: false });
    pageParams.push({ index, context: index === 0 ? null : feed.context });
  }
  if (pages.length) client.setQueryData(feed.queryKey, { pages, pageParams });
}

export function nextDiscoveryPage(params: readonly { index: number }[], limit: number): number | undefined {
  const restored = new Set(params.map((p) => p.index));
  for (let index = 0; index < limit; index++) {
    if (!restored.has(index)) return index;
  }
}

export function useDiscoveryPages<C>(feed: Feed<C>) {
  const client = useQueryClient();
  const restored = useQuery({
    queryKey: [...feed.queryKey, 'restore'],
    enabled: feed.enabled,
    staleTime: Infinity,
    networkMode: 'always',
    retry: false,
    queryFn: async () => {
      await waitForPublicQueryRestore(client);
      restoreDiscoveryPages(client, feed);
      return true;
    },
  });
  return useInfiniteQuery<Page<C>, Error, InfiniteData<Page<C>, Param<C>>, QueryKey, Param<C>>({
    queryKey: feed.queryKey,
    enabled: feed.enabled && !restored.isPending,
    staleTime: feed.staleTime,
    retry: false,
    initialPageParam: { index: 0, context: null },
    queryFn: async ({ pageParam }) => {
      const context = pageParam.context ?? feed.context;
      const loaded = await loadSources(feed.sources(context, pageParam.index), (endpoint, params) =>
        readDiscoverySource(client, discoverySourceOptions(endpoint, params, () => feed.read(endpoint, params))));
      // Start saving immediately without holding the grid behind IndexedDB.
      void flushPublicQueryPersistence(client);
      return { ...loaded, context };
    },
    getNextPageParam: (last, _pages, _param, params) => {
      const index = nextDiscoveryPage(params, feed.limit);
      return index === undefined ? undefined : { index, context: last.context };
    },
  });
}
