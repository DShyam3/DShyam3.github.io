import type { QueryClient } from '@tanstack/react-query';

// Tab-only counters. Query keys can contain personal data and never leave the cache.
const initial = () => ({
  foreground: 0, background: 0, invalidated: 0, hits: 0, errors: 0,
  writes: 0, writeErrors: 0,
  finance: 'Waiting', financeStart: 0,
});
export const loads = initial();

export function observeLoads(client: QueryClient) {
  return client.getQueryCache().subscribe(event => {
    const { query } = event;
    if (query.queryKey[0] === 'dev') return;
    if (event.type === 'observerAdded' && query.getObserversCount() === 1
      && query.state.status === 'success' && event.observer.getCurrentResult().isEnabled
      && !event.observer.getCurrentResult().isStale) {
      loads.hits++;
    }
    if (event.type !== 'updated') return;
    if (event.action.type === 'fetch') {
      if (query.state.isInvalidated) loads.invalidated++;
      else if (query.meta?.warm) loads.background++;
      else loads.foreground++;
    }
    if (event.action.type === 'error') loads.errors++;
  });
}

export function resetLoads() {
  Object.assign(loads, initial());
}

export function financeLoad(state: 'Loading' | 'Ready' | 'Incomplete' | 'Failed') {
  if (state === 'Loading') {
    if (loads.finance !== state) loads.financeStart = performance.now();
    loads.finance = state;
  } else if (loads.finance === 'Loading') {
    loads.finance = state + ' · ' + Math.round(performance.now() - loads.financeStart) + ' ms';
  } else if (state === 'Incomplete' || state === 'Failed') {
    loads.finance = state;
  }
}
