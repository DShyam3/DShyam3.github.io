import { supabase } from '@/integrations/supabase/client';
import type { UsageRow } from '@/features/dev/api-status';

export const BASE_USAGE_COLUMNS = 'id, occurred_at, provider, endpoint, source, status_code, outcome, duration_ms, request_count';
const FULL_USAGE_COLUMNS = `${BASE_USAGE_COLUMNS}, error_message, trace_id`;
const ERROR_LOG_LIMIT = 40;

/** Fetches recent non-OK rows; falls back cleanly if error_message/trace_id migration is not pushed yet. */
export async function fetchErrorLogRows(): Promise<UsageRow[]> {
  const first = await supabase
    .from('api_usage_events')
    .select(FULL_USAGE_COLUMNS)
    .neq('outcome', 'ok')
    .order('occurred_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(ERROR_LOG_LIMIT);
  if (!first.error) return (first.data ?? []) as UsageRow[];
  if (first.error.code === '42703' || first.error.message.includes('error_message')) {
    const fallback = await supabase
      .from('api_usage_events')
      .select(BASE_USAGE_COLUMNS)
      .neq('outcome', 'ok')
      .order('occurred_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(ERROR_LOG_LIMIT);
    if (fallback.error) throw fallback.error;
    return (fallback.data ?? []) as UsageRow[];
  }
  throw first.error;
}
