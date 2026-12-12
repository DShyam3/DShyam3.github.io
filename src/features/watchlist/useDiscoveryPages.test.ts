import { QueryClient, type InfiniteData } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { buildPublicSnapshot, hydratePublicSnapshot, MAX_PERSISTED_AGE_MS } from '@/lib/query-cache-persistence';
import { type DiscoverySource } from './discovery';
import { discoverySourceOptions } from './discovery-source-cache';
import { nextDiscoveryPage, restoreDiscoveryPages } from './useDiscoveryPages';

it.each(['recommendations', 'likely-seen-pool'])('resumes %s beyond empty pages after reload, with current reasons', (name) => {
  const prior = new QueryClient();
  const client = new QueryClient();
  const read = vi.fn(async () => ({ results: [] }));
  const queryKey = ['watchlist', 'discovery', name];
  const sources = (reason: string, index: number): DiscoverySource[] => [{
    endpoint: 'discover/movie', params: { page: String(index + 1) }, media: 'movie', kind: 'recommendation', reason,
  }];
  for (const index of [0, 1, 3, 4]) {
    const [source] = sources('prior reason', index);
    const options = discoverySourceOptions(source.endpoint, source.params, read);
    const results = index === 3 ? [{ id: 1, title: 'New title', poster_path: null, overview: '' }] : [];
    const updatedAt = index === 4 ? Date.now() - MAX_PERSISTED_AGE_MS : Date.now();
    prior.setQueryData(options.queryKey, { results }, { updatedAt });
  }
  hydratePublicSnapshot(client, buildPublicSnapshot(prior));
  restoreDiscoveryPages(client, { queryKey, enabled: true, staleTime: Infinity, limit: 50, sources, context: 'current reason', read });
  const data = client.getQueryData<InfiniteData<{ items: { reason: string }[] }, { index: number }>>(queryKey);
  expect(data?.pageParams.map((p) => p.index)).toEqual([0, 1, 3]);
  expect(data?.pages.map((p) => p.items.length)).toEqual([0, 0, 1]);
  expect(data?.pages[2].items[0].reason).toBe('current reason');
  expect(nextDiscoveryPage(data!.pageParams, 50)).toBe(2);
  expect(nextDiscoveryPage([...data!.pageParams, { index: 2 }], 50)).toBe(4);
  expect(read).not.toHaveBeenCalled();
  client.clear();
  prior.clear();
});

it('restores a complete later page without presenting a partial first page as complete', () => {
  const client = new QueryClient();
  const queryKey = ['watchlist', 'discovery', 'recommendations', 'movie'];
  const read = vi.fn(async () => ({ results: [] }));
  const sources = (_: null, index: number): DiscoverySource[] => [1, 2].map((offset) => ({
    endpoint: `movie/${index * 2 + offset}/recommendations`, params: {}, media: 'movie', kind: 'recommendation', reason: 'Match',
  }));
  for (const source of [sources(null, 0)[0], ...sources(null, 1)]) {
    const options = discoverySourceOptions(source.endpoint, source.params, read);
    client.setQueryData(options.queryKey, { results: [] });
  }
  restoreDiscoveryPages(client, { queryKey, enabled: true, staleTime: Infinity, limit: 2, sources, context: null, read });
  const data = client.getQueryData<InfiniteData<unknown, { index: number }>>(queryKey);
  expect(data?.pageParams.map((p) => p.index)).toEqual([1]);
  expect(nextDiscoveryPage(data!.pageParams, 2)).toBe(0);
  expect(read).not.toHaveBeenCalled();
  client.clear();
});
