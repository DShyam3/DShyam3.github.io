import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { supabaseTableQuery } from '@/hooks/useSupabaseTable';
import { collectionQuery } from '@/collections/useCollection';
import { inventoryCollection } from '@/collections/inventory';
import { BENCHMARK_IDS, type AiModelRow, type ArenaScoreRow, type BenchmarkId } from './ai-catalogue';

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
}

const HEADLINES = 60;

/** Everything the News page reads: the synced tables, and the inventory for "run it yourself". */
export function useNewsData() {
  const headlines = useQuery(
    supabaseTableQuery<HeadlineRow>('news_items', {
      // The inner join drops a disabled source's items before the limit, not after it.
      columns: 'id, source_id, title, url, summary, published_at, news_sources!inner(enabled)',
      filter: { column: 'news_sources.enabled', value: true },
      orderBy: { column: 'published_at' },
      limit: HEADLINES,
    }),
  );
  const sources = useQuery(
    supabaseTableQuery<NewsSourceRow>('news_sources', {
      columns: 'id, name, topic, site_url',
      filter: { column: 'enabled', value: true },
      orderBy: { column: 'name', ascending: true },
    }),
  );
  const models = useQuery(
    supabaseTableQuery<AiModelRow>('ai_models', {
      columns:
        'id, name, author, listed_at, context_length, input_usd_per_mtok, output_usd_per_mtok, is_open_weight, hugging_face_id, license, parameters_b, updated_at',
      orderBy: { column: 'listed_at' },
    }),
  );
  // One query per benchmark stays well under PostgREST's 1,000-row cap and caches each board independently.
  const benchmarkQueries = useQueries({
    queries: BENCHMARK_IDS.map((id) =>
      supabaseTableQuery<ArenaScoreRow>('ai_arena_scores', {
        columns: 'arena, model_name, organization, license, rating, rating_lower, rating_upper, votes, rank, published_on',
        filter: { column: 'arena', value: id },
        orderBy: { column: 'rating' },
      }),
    ),
  });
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
  const benchmarksPending = benchmarkQueries.every((q) => q.isPending);
  const benchmarksError = benchmarkQueries.some((q) => q.isError);
  // Same key as the Inventory page, so one read serves both.
  const inventory = useQuery(collectionQuery(inventoryCollection));

  return { headlines, sources, models, benchmarks, benchmarksPending, benchmarksError, inventory };
}
