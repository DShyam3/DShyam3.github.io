import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildPublicSnapshot, hydratePublicSnapshot } from '@/lib/query-cache-persistence';
import { discoverySourceOptions, readDiscoverySource } from './discovery-source-cache';
import { restoreDiscoveryPages } from './useDiscoveryPages';
import type { Task } from '@/hooks/site-queue';
import { prepareDiscovery, recommendationTasks } from './discovery-warmup';
import { historyFilmsQuery, personCreditsQuery } from './discovery-requests';
import { watchlistLibraryQuery } from './library-query';
import { watchlistRatingsQuery } from './ratings-query';
import { dismissedSuggestionsQuery } from './useDismissedSuggestions';

const { invoke, from } = vi.hoisted(() => ({ invoke: vi.fn(), from: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, from } }));

const client = new QueryClient();
async function plannedTasks() {
  const planned: Task[] = [];
  await prepareDiscovery(client, batch => planned.unshift(...batch));
  return planned;
}
const endpoints = () => invoke.mock.calls.map(([url]) => new URL(url, 'https://example.test').searchParams.get('endpoint'));

beforeEach(() => {
  invoke.mockResolvedValue({ data: { results: [{ id: 80, title: 'A match' }] }, error: null });
  client.setQueryData(watchlistLibraryQuery.queryKey, {
    watchlist: [
      { id: '1', title: 'Private seed', category: 'Movies', tmdb_id: 10, created_at: '', watched: true },
      { id: '2', title: 'Low score', category: 'Movies', tmdb_id: 20, created_at: '', watched: true },
      { id: '3', title: 'Hidden', category: 'Movies', tmdb_id: 30, created_at: '', library_state: 'hidden' },
    ],
    favourites: [{ id: '4', title: 'Series', category: 'Hollywood', tmdb_id: 40, media_type: 'tv', created_at: '', facts: {} }],
  });
  client.setQueryData(watchlistRatingsQuery.queryKey, [
    { movie_id: 2, tv_show_id: null, season_id: null, episode_id: null, rating: 3 },
  ]);
  client.setQueryData(dismissedSuggestionsQuery.queryKey, []);
  client.setQueryData(historyFilmsQuery(true).queryKey, []);
});

afterEach(() => {
  client.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('warms the selected media from watched and rated titles and shares fresh sources with Discover', async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'watchlist-news-type' ? 'movie' : 'might_like' });
  const tasks = await plannedTasks();
  expect(invoke).not.toHaveBeenCalled();
  await Promise.all(tasks.map(task => task()));
  expect(endpoints()).toEqual(['movie/10/recommendations']);
  const cold = vi.fn();
  const data = await client.fetchQuery(discoverySourceOptions('movie/10/recommendations', {}, cold));
  expect(data.results?.[0].id).toBe(80);
  expect(cold).not.toHaveBeenCalled();
  const pages = buildPublicSnapshot(client).state.queries.filter(q => q.queryKey[1] === 'discovery-source');
  expect(pages).toHaveLength(1);
  expect(JSON.stringify(pages)).not.toContain('Private seed');
});

it('works without storage, preparing both media and the default Upcoming query just once', async () => {
  client.removeQueries({ queryKey: historyFilmsQuery(true).queryKey });
  const tasks = await plannedTasks();
  for (const task of tasks) await task();
  expect(endpoints()).toEqual(['discover/movie', 'discover/tv', 'movie/10/recommendations', 'tv/40/recommendations']);
  for (const task of await plannedTasks()) await task();
  expect(invoke).toHaveBeenCalledTimes(4);
});

it('queues only loved people after the film seeds and shares raw credits with For You', async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'watchlist-news-type' ? 'movie' : 'might_like' });
  client.setQueryData(historyFilmsQuery(true).queryKey, Array.from({ length: 6 }, (_, i) => ({
    id: i + 1, tmdb_id: 10 * (i + 1), directors: [i < 3 ? 'Favourite director' : 'Other director'], top_cast: [],
  })));
  client.setQueryData(watchlistRatingsQuery.queryKey, [
    { movie_id: 1, tv_show_id: null, season_id: null, episode_id: null, rating: 9 },
    { movie_id: 2, tv_show_id: null, season_id: null, episode_id: null, rating: 3 },
  ]);
  const tasks = await plannedTasks();
  await tasks.shift()!();
  expect(endpoints()).toEqual(['movie/10/recommendations']);
  await tasks.shift()!();
  expect(tasks).toHaveLength(1);
  const crew = [{ id: 1, media_type: 'movie', job: 'Director', vote_count: 5000 }];
  invoke.mockResolvedValueOnce({ data: { results: [{ id: 55, name: 'Favourite director' }] } })
    .mockResolvedValueOnce({ data: { crew } });
  await tasks.shift()!();
  const query = personCreditsQuery({ name: 'Favourite director', role: 'director', watched: 3 }, '2026-12-13');
  expect(await client.fetchQuery(query)).toEqual({ cast: [], crew });
  expect(endpoints()).toEqual(['movie/10/recommendations', 'search/person', 'person/55/combined_credits']);
  const saved = buildPublicSnapshot(client).state.queries.filter(q => q.queryKey[1] === 'discovery-person');
  expect(saved).toHaveLength(1);
  expect(JSON.stringify(saved)).not.toContain('Private seed');
  expect(JSON.stringify(saved)).not.toContain('loved');
});

it('skips film credits for a series-only For You grid', async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'watchlist-news-type' ? 'tv' : 'might_like' });
  client.removeQueries({ queryKey: historyFilmsQuery(true).queryKey });
  for (const task of await plannedTasks()) await task();
  expect(endpoints()).toEqual(['tv/40/recommendations']);
});

it('joins a request in progress and leaves a failed background read retryable on demand', async () => {
  const endpoint = 'movie/10/recommendations';
  const [warm] = recommendationTasks(client, [{ endpoint, params: {}, media: 'movie', kind: 'recommendation', reason: 'Private' }]);
  invoke.mockResolvedValueOnce({ error: new Error('Unavailable') });
  await Promise.all([warm(), warm()]);
  expect(invoke).toHaveBeenCalledTimes(1);
  const retry = vi.fn(async () => ({ results: [] }));
  await client.fetchQuery(discoverySourceOptions(endpoint, {}, retry));
  expect(retry).toHaveBeenCalledTimes(1);
});

it('uses one 24-hour cutoff across feedback pages and advances it on the next read', async () => {
  let now = Date.parse('2026-12-14T12:00:00Z');
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
  const query = {
    select: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: async (start: number) => {
      now += 1000;
      const reason = start ? 'skip' : 'not_interested';
      return { data: [{ id: start + 1, media: 'tv', tmdb_id: start + 1, reason }], count: 2, error: null };
    },
  };
  from.mockReturnValue(query);
  try {
    const results = await dismissedSuggestionsQuery.queryFn();
    expect(results.map(([, answer]) => answer.reason)).toEqual(['not_interested', 'skip']);
    await dismissedSuggestionsQuery.queryFn();
    const first = 'reason.eq.not_interested,answered_at.gt.2026-12-13T12:00:00.000Z';
    const next = 'reason.eq.not_interested,answered_at.gt.2026-12-13T12:00:02.000Z';
    expect(query.or.mock.calls).toEqual([[first], [first], [next], [next]]);
  } finally {
    clock.mockRestore();
    from.mockReset();
  }
});

it('starts personalised title matches while the last answer page is pending', async () => {
  const queryKey = dismissedSuggestionsQuery.queryKey;
  client.removeQueries({ queryKey });
  let finish!: () => void;
  const slow = new Promise<[]>(resolve => { finish = () => resolve([]); });
  void client.fetchQuery({ queryKey, queryFn: () => slow });
  const planned: Task[] = [];
  const preparing = prepareDiscovery(client, batch => planned.push(...batch));
  await vi.waitFor(() => expect(planned).toHaveLength(2));
  await planned[0]();
  expect(endpoints()).toEqual(['movie/10/recommendations']);
  finish();
  await preparing;
  expect(planned).toHaveLength(3);
});

it('keeps the next batch out of the restored grid until requested, then restores it too', async () => {
  const queryKey = ['watchlist', 'discovery', 'recommendations', 'movie'];
  const read = vi.fn(async () => ({ results: [] }));
  const sources = (_: null, index: number) => [{
    endpoint: `movie/${index + 1}/recommendations`, params: {}, media: 'movie' as const,
    kind: 'recommendation' as const, reason: 'Match',
  }];
  const reload = () => {
    const snapshot = buildPublicSnapshot(client);
    client.clear();
    hydratePublicSnapshot(client, snapshot);
    restoreDiscoveryPages(client, { queryKey, enabled: true, staleTime: Infinity, limit: 2, sources, context: null, read });
    return client.getQueryData<{ pages: unknown[] }>(queryKey)?.pages;
  };
  await recommendationTasks(client, sources(null, 0))[0]();
  await recommendationTasks(client, sources(null, 1), true)[0]();
  expect(reload()).toHaveLength(1);
  const [{ endpoint, params }] = sources(null, 1);
  await readDiscoverySource(client, discoverySourceOptions(endpoint, params, read));
  expect(read).not.toHaveBeenCalled();
  expect(reload()).toHaveLength(2);
});
