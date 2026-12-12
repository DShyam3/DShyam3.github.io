import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { financeLoad, loads, observeLoads, resetLoads } from './load-metrics';

it('distinguishes preloads, imperative reads and reuse without retaining query keys', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const stop = observeLoads(client);
  const query = { queryKey: ['private-example'], queryFn: async () => 1 };
  await client.prefetchQuery({ ...query, meta: { warm: true } });
  await client.fetchQuery({ ...query, queryKey: ['library'] });
  const observer = new QueryObserver(client, query);
  const unsubscribe = observer.subscribe(() => {});
  await client.invalidateQueries({ queryKey: query.queryKey });
  expect(loads).toMatchObject({ foreground: 1, background: 1, hits: 1, invalidated: 1 });
  expect(JSON.stringify(loads)).not.toContain('private-example');
  financeLoad('Loading');
  financeLoad('Ready');
  financeLoad('Incomplete');
  expect(loads.finance).toBe('Incomplete');
  resetLoads();
  expect(loads.hits).toBe(0);
  unsubscribe();
  stop();
  client.clear();
});
