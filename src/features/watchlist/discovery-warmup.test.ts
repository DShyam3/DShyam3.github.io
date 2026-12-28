import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildPublicSnapshot, hydratePublicSnapshot } from '@/lib/query-cache-persistence';
import { discoverySourceOptions, readDiscoverySource } from './discovery-source-cache';
import { restoreDiscoveryPages } from './useDiscoveryPages';
import type { Task } from '@/hooks/site-queue';
import { prepareDiscovery, recommendationTasks } from './discovery-warmup';
import { historyFilmsQuery, personCreditsQuery, upcomingQuery } from './discovery-requests';
import { buildTasteProfiles } from './taste-profile';
import { matchSources } from './current-picks';
import { watchlistLibraryQuery } from './library-query';
import { watchlistRatingsQuery } from './ratings-query';
import { titleDetailsQuery } from './title-details-query';
import { dismissedSuggestionsQuery } from './useDismissedSuggestions';

const { invoke, rpc } = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, rpc } }));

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

it('warms a recurring lead from cached credits without extra calls or personal reasons on disk', async () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'watchlist-news-type' ? 'movie' : 'might_like' });
  const films = [40, 41].map(id => ({
    id: String(id), title: 'Private title', tmdb_id: id, category: 'Movies' as const, watched: true, created_at: '',
  }));
  const favourites = Array.from({ length: 40 }, (_, i) => ({
    id: String(i), title: 'Favourite', tmdb_id: i + 1, media_type: 'movie' as const,
    category: 'Hollywood' as const, created_at: i === 39 ? '2020-01-01' : '2026-01-01', facts: {},
  }));
  client.setQueryData(watchlistLibraryQuery.queryKey, { watchlist: films, favourites });
  const credits = { top_cast: ['Recurring lead'], description: '' };
  client.setQueryData(titleDetailsQuery.queryKey, {
    titles: { 'Movies:40': credits, 'Movies:41': credits }, episodes: {}, seasonTrailers: {},
  });
  for (const task of await plannedTasks()) await task();
  expect(endpoints()).toHaveLength(4);
  expect(endpoints()).toContain('movie/40/recommendations');
  const raw = buildPublicSnapshot(client).state.queries.filter(q => q.queryKey[1] === 'discovery-source');
  expect(JSON.stringify(raw)).not.toContain('Recurring lead');
});

it('works without storage, preparing both media and the default Upcoming query just once', async () => {
  client.removeQueries({ queryKey: historyFilmsQuery(true).queryKey });
  const tasks = await plannedTasks();
  for (const task of tasks) await task();
  expect(endpoints()).toEqual(['discover/movie', 'discover/tv', 'movie/10/recommendations', 'tv/40/recommendations']);
  for (const task of await plannedTasks()) await task();
  expect(invoke).toHaveBeenCalledTimes(4);
});

it('shares Upcoming pages across overlapping filters while keeping media and dates separate', async () => {
  const taste = buildTasteProfiles([]);
  const [all, series] = await Promise.all([
    client.fetchInfiniteQuery(upcomingQuery('all', '2026-12-22', taste)),
    client.fetchInfiniteQuery(upcomingQuery('tv', '2026-12-22', taste)),
  ]);
  const films = await client.fetchInfiniteQuery(upcomingQuery('movie', '2026-12-22', taste));
  expect(all.pages[0].items.map(item => item.media)).toEqual(['movie', 'tv']);
  expect(series.pages[0].items.map(item => item.media)).toEqual(['tv']);
  expect(films.pages[0].items.map(item => item.media)).toEqual(['movie']);
  expect(endpoints()).toEqual(['discover/movie', 'discover/tv']);
  expect(buildPublicSnapshot(client).state.queries.some(q => q.queryKey[2] === 'upcoming-page')).toBe(false);
  await client.fetchInfiniteQuery(upcomingQuery('tv', '2026-12-23', taste));
  expect(endpoints()).toEqual(['discover/movie', 'discover/tv', 'discover/tv']);
});

it('retries a failed Upcoming source when its filter opens', async () => {
  const taste = buildTasteProfiles([]);
  invoke.mockResolvedValueOnce({ error: new Error('Unavailable') });
  const all = await client.fetchInfiniteQuery(upcomingQuery('all', '2026-12-22', taste));
  expect(all.pages[0].failed).toBe(true);
  const films = await client.fetchInfiniteQuery(upcomingQuery('movie', '2026-12-22', taste));
  expect(films.pages[0].failed).toBe(false);
  expect(endpoints()).toEqual(['discover/movie', 'discover/tv', 'discover/movie']);
});

it('releases unused raw Upcoming pages after an hour even if the app keeps other queries', async () => {
  vi.useFakeTimers();
  const tab = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  try {
    const query = upcomingQuery('tv', '2026-12-22', buildTasteProfiles([]));
    await tab.fetchInfiniteQuery(query);
    const raw = () => tab.getQueriesData({ queryKey: ['watchlist', 'discovery', 'upcoming-page'] });
    expect(raw()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(raw()).toHaveLength(0);
    expect(tab.getQueryData(query.queryKey)).toBeDefined();
  } finally {
    tab.clear();
    vi.useRealTimers();
  }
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

it('reuses confirmed feedback blocks while advancing the 90-day cutoff', async () => {
  const queryKey = dismissedSuggestionsQuery.queryKey;
  client.removeQueries({ queryKey });
  let now = Date.parse('2026-12-14T12:00:00Z');
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
  const token = 'a'.repeat(32);
  const skipped = { reason: 'skip', source: 'coming_soon', answeredAt: '2026-12-13T00:00:00Z' };
  rpc.mockResolvedValueOnce({ data: [[token, {
    dismissed: [['tv:1', 'franchise', '2026-01-01T00:00:00Z', [28], 'en', 2020]],
    skips: [['movie', 'coming_soon', skipped.answeredAt, [2, 3]]],
  }]], error: null }).mockResolvedValueOnce({ data: [[token, null]], error: null });
  try {
    const first = await client.fetchQuery(dismissedSuggestionsQuery);
    expect(Object.fromEntries(first[0].entries)).toEqual({
      'tv:1': {
        reason: 'not_interested', source: 'franchise', answeredAt: '2026-01-01T00:00:00Z',
        facts: { genreIds: [28], language: 'en', year: 2020 },
      },
      'movie:2': skipped,
      'movie:3': skipped,
    });
    now += 2000;
    await client.invalidateQueries({ queryKey });
    const refreshed = await client.fetchQuery(dismissedSuggestionsQuery);
    expect(refreshed[0]).toBe(first[0]);
    expect(rpc.mock.calls).toEqual([
      ['discovery_feedback', { p_cutoff: '2026-09-15T12:00:00.000Z', p_known: [] }, { get: true }],
      ['discovery_feedback', { p_cutoff: '2026-09-15T12:00:02.000Z', p_known: [token] }, { get: true }],
    ]);
  } finally {
    clock.mockRestore();
    rpc.mockReset();
  }
});

it('retries a transient feedback failure on a cold visit', async () => {
  client.removeQueries({ queryKey: dismissedSuggestionsQuery.queryKey });
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'Unavailable' } })
    .mockResolvedValueOnce({ data: [['a'.repeat(32), {
      dismissed: [], skips: [['movie', 'coming_soon', '2026-12-13T00:00:00Z', [2]]],
    }]], error: null });
  const result = await client.fetchQuery({ ...dismissedSuggestionsQuery, retryDelay: 0 });
  expect(result[0].entries[0][0]).toBe('movie:2');
  expect(rpc).toHaveBeenCalledTimes(2);
});

it('keeps valid feedback on a bad refresh and drops removed blocks, including a full reset', async () => {
  const { queryKey } = dismissedSuggestionsQuery;
  client.removeQueries({ queryKey });
  const a = 'a'.repeat(32);
  const b = 'b'.repeat(32);
  const c = 'c'.repeat(32);
  const batch = (id: number) => ({ dismissed: [], skips: [['tv', 'coming_soon', '2026-12-13T00:00:00Z', [id]]] });
  const refresh = async (data: unknown) => {
    rpc.mockResolvedValueOnce({ data, error: null });
    await client.invalidateQueries({ queryKey });
    return client.fetchQuery({ ...dismissedSuggestionsQuery, retry: false });
  };
  const first = await refresh([[a, batch(1)], [b, batch(2)]]);
  await expect(refresh([[a, null], [c, null]])).rejects.toThrow('Invalid Discover feedback');
  await expect(refresh([[a, null], [c, batch(-1)]])).rejects.toThrow('Invalid Discover feedback');
  expect(client.getQueryData(queryKey)).toBe(first);
  const updated = await refresh([[b, null], [c, batch(3)]]);
  expect(updated[0]).toBe(first[1]);
  expect(updated.flatMap(block => block.entries.map(([key]) => key))).toEqual(['tv:2', 'tv:3']);
  expect(await refresh([])).toEqual([]);
});

it('starts personalised title matches while feedback is pending', async () => {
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

it('serves a prepared film refill on Show more without repeating its requests', async () => {
  const taste = buildTasteProfiles([{ media: 'movie', genreIds: [35], language: 'en', weight: 3 }]);
  const sources = matchSources('movie', taste.movie, 19, 1);
  await Promise.all(recommendationTasks(client, sources, true).map(task => task()));
  expect(endpoints()).toEqual(['discover/movie', 'discover/movie', 'discover/movie']);
  const read = vi.fn(async () => ({ results: [] }));
  for (const { endpoint, params } of sources) {
    const options = discoverySourceOptions(endpoint, params, read);
    expect(client.getQueryData(options.queryKey)?.prepared).toBe(true);
    const page = await readDiscoverySource(client, options);
    expect(page.results?.[0].id).toBe(80);
    expect(client.getQueryData(options.queryKey)?.prepared).toBe(false);
  }
  expect(read).not.toHaveBeenCalled();
});
