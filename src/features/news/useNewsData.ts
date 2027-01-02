import { useMemo, useState } from 'react';
import { keepPreviousData, queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { supabaseTableQuery } from '@/hooks/useSupabaseTable';
import { collectionQuery } from '@/collections/useCollection';
import { inventoryCollection } from '@/features/inventory/inventory';
import { BENCHMARK_IDS, BENCHMARK_META, type AiModelRow, type ArenaScoreRow, type BenchmarkId } from './ai-catalogue';
import { FOLLOWED, withFollowed } from './follow';
import { hasWords, likePattern } from './search';
import type { SyncStatusRow } from './sync-status';

export interface HeadlineRow {
  id: string;
  source_id: string;
  title: string;
  url: string;
  summary: string | null;
  published_at: string | null;
}

export interface NewsSourceRow {
  id: string;
  name: string;
  topic: string;
  site_url: string | null;
  feed_url: string;
  created_at: string;
}

const HEADLINES = 60;
const PER_FOLLOWED_SITE = 5;

const headlinesQuery = supabaseTableQuery<HeadlineRow>('news_items', {
  // The inner join drops a disabled source's items before the limit, not after it.
  columns: 'id, source_id, title, url, summary, published_at, news_sources!inner(enabled)',
  filter: { column: 'news_sources.enabled', value: true },
  orderBy: { column: 'published_at' },
  limit: HEADLINES,
});
/** The latest of each followed site, which may be older than every headline above. */
const followedQuery = queryOptions({
  queryKey: ['news_items', FOLLOWED],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('news_sources')
      .select('news_items(id, source_id, title, url, summary, published_at)')
      .eq('topic', FOLLOWED)
      .eq('enabled', true)
      .order('published_at', { referencedTable: 'news_items', ascending: false })
      .limit(PER_FOLLOWED_SITE, { referencedTable: 'news_items' });
    if (error) throw error;
    return data.flatMap((source): HeadlineRow[] => source.news_items);
  },
});
const SEARCH_LIMIT = 50;
/** Every headline the database keeps, not only the newest the page loads. */
export const headlineSearchQuery = (words: readonly string[]) => queryOptions({
  queryKey: ['news_items', 'search', words],
  queryFn: async ({ signal }) => {
    let query = supabase
      .from('news_items')
      .select('id, source_id, title, url, summary, published_at, news_sources!inner(enabled)')
      .eq('news_sources.enabled', true);
    // Chained filters are ANDed. Typed text never goes into an `.or()` string.
    for (const word of words) query = query.ilike('title', likePattern(word));
    const { data, error } = await query
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(SEARCH_LIMIT)
      .abortSignal(signal);
    if (error) throw error;
    const starred = words.filter((word) => word.includes('*'));
    return {
      rows: (data as HeadlineRow[]).filter((row) => hasWords(row.title, starred)),
      // There may be more than were asked for.
      full: data.length === SEARCH_LIMIT,
    };
  },
  enabled: words.length > 0,
  placeholderData: keepPreviousData,
  // Each set of words is its own entry, and the app otherwise keeps them all.
  gcTime: 5 * 60_000,
});
const sourcesQuery = supabaseTableQuery<NewsSourceRow>('news_sources', {
  columns: 'id, name, topic, site_url, feed_url, created_at',
  filter: { column: 'enabled', value: true },
  orderBy: { column: 'name', ascending: true },
});
const modelsQuery = supabaseTableQuery<AiModelRow>('ai_models', {
  columns:
    'id, name, author, listed_at, context_length, input_usd_per_mtok, output_usd_per_mtok, is_open_weight, hugging_face_id, license, parameters_b, mixture_of_experts',
  orderBy: { column: 'listed_at' },
});
const boards = BENCHMARK_IDS.map((id) =>
  supabaseTableQuery<ArenaScoreRow>('ai_arena_scores', {
    columns: 'arena, model_name, organization, license, rating, rating_lower, rating_upper, votes, rank, published_on',
    filter: { column: 'arena', value: id },
    orderBy: { column: 'rating' },
  }),
);
const syncStatusQuery = supabaseTableQuery<SyncStatusRow>('news_sync_status', {
  columns: 'source, synced_at',
  orderBy: { column: 'synced_at', ascending: true },
});
export const newsQueries = [headlinesQuery, followedQuery, sourcesQuery, modelsQuery, syncStatusQuery, ...boards];

/** Everything the News page reads: the synced tables, and the inventory for "run it yourself". */
export function useNewsData() {
  const newest = useQuery(headlinesQuery);
  const followed = useQuery(followedQuery);
  const headlines = useMemo(() => withFollowed(newest.data ?? [], followed.data ?? []), [newest.data, followed.data]);
  const sources = useQuery(sourcesQuery);
  const models = useQuery(modelsQuery);
  const syncStatus = useQuery(syncStatusQuery);
  const benchmarkQueries = useQueries({ queries: boards });
  const [textQ, webdevQ, visionQ, eciQ] = benchmarkQueries;
  const benchmarks = useMemo<Record<BenchmarkId, readonly ArenaScoreRow[]>>(
    () => ({
      text: textQ.data ?? [],
      webdev: webdevQ.data ?? [],
      vision: visionQ.data ?? [],
      eci: eciQ.data ?? [],
    }),
    [textQ.data, webdevQ.data, visionQ.data, eciQ.data],
  );
  // Each board loads and fails on its own, so the page can say which one is missing.
  const boardState = (read: (query: (typeof benchmarkQueries)[number]) => boolean) =>
    Object.fromEntries(BENCHMARK_IDS.map((id, i) => [id, read(benchmarkQueries[i])])) as Record<BenchmarkId, boolean>;
  const benchmarksPending = boardState((q) => q.isPending);
  const benchmarksFailed = boardState((q) => q.isError);
  // Same key as the Inventory page, so one read serves both.
  const inventory = useQuery(collectionQuery(inventoryCollection));

  const parts = [
    { label: 'headlines', query: newest },
    { label: 'sites you follow', query: followed },
    { label: 'news sources', query: sources },
    { label: 'models and prices', query: models },
    { label: 'refresh times', query: syncStatus },
    ...BENCHMARK_IDS.map((id, i) => ({ label: `${BENCHMARK_META[id].label} scores`, query: benchmarkQueries[i] })),
    { label: 'Inventory', query: inventory },
  ];
  const failed = parts.filter(({ query }) => query.isError);
  // A query with no data stops counting as failed the moment it is asked again, so the names are held until it answers.
  const [retried, setRetried] = useState<string[]>([]);
  const retry = () => {
    setRetried(failed.map(({ label }) => label));
    void Promise.all(failed.map(({ query }) => query.refetch())).finally(() => setRetried([]));
  };

  return {
    headlines, headlinesPending: newest.isPending, headlinesFailed: newest.isError, sources, models, syncStatus, benchmarks, benchmarksPending, benchmarksFailed, inventory,
    failed: retried.length ? retried : failed.map(({ label }) => label),
    retrying: retried.length > 0,
    retry,
  };
}
