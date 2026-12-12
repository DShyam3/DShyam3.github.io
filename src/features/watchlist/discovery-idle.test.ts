import { onlineManager, QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it } from 'vitest';
import { discoveryLoading } from './discovery-idle';

const client = new QueryClient();
const discover = '/watchlist/discover';
const queryKey = ['watchlist', 'dismissed-suggestions'];

afterEach(() => {
  client.clear();
  onlineManager.setOnline(true);
});

it.each(['library', 'ratings', 'dismissed-suggestions', 'not-seen', 'discovery'])('gives the first %s read priority on Discover', async (name) => {
  const key = name === 'discovery' ? ['watchlist', name, 'recommendations', 'movie'] : ['watchlist', name];
  const pending = client.fetchQuery({ queryKey: key, queryFn: async () => [] });
  expect(discoveryLoading(client, discover)).toBe(true);
  expect(discoveryLoading(client, '/watchlist/library')).toBe(false);
  await pending;
  expect(discoveryLoading(client, discover)).toBe(false);
});

it('allows warmup during refreshes and unrelated reads', async () => {
  client.setQueryData(queryKey, []);
  const refresh = client.fetchQuery({ queryKey, queryFn: async () => [] });
  const other = client.fetchQuery({ queryKey: ['watchlist', 'schedule'], queryFn: async () => [] });
  expect(client.isFetching()).toBe(2);
  expect(discoveryLoading(client, discover)).toBe(false);
  await Promise.all([refresh, other]);
});

it('allows warmup after a failed read', async () => {
  await client.prefetchQuery({ queryKey, queryFn: async () => { throw new Error('Unavailable'); } });
  expect(discoveryLoading(client, discover)).toBe(false);
});

it('allows warmup when reads are paused offline', () => {
  onlineManager.setOnline(false);
  void client.prefetchQuery({ queryKey, queryFn: async () => [] });
  expect(client.getQueryState(queryKey)?.fetchStatus).toBe('paused');
  expect(discoveryLoading(client, discover)).toBe(false);
});
