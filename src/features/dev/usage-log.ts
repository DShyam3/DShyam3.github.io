import { supabase } from '@/integrations/supabase/client';
import type { UsageRow } from '@/features/dev/api-status';

export const BASE_USAGE_COLUMNS = 'id, occurred_at, provider, endpoint, source, status_code, outcome, duration_ms, request_count';
const FULL_USAGE_COLUMNS = `${BASE_USAGE_COLUMNS}, error_message, trace_id`;
const ERROR_LOG_LIMIT = 40;
const RECENT_LOG_LIMIT = 60;

/** Newest events, one call or batch each; falls back cleanly if error_message/trace_id migration is not pushed yet. */
async function fetchLogRows(limit: number, errorsOnly: boolean): Promise<UsageRow[]> {
  const read = (columns: string) => {
    let query = supabase.from('api_usage_events').select(columns);
    if (errorsOnly) query = query.neq('outcome', 'ok');
    return query
      .order('occurred_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit);
  };
  const first = await read(FULL_USAGE_COLUMNS);
  if (!first.error) return (first.data ?? []) as unknown as UsageRow[];
  if (first.error.code === '42703' || first.error.message.includes('error_message')) {
    const fallback = await read(BASE_USAGE_COLUMNS);
    if (fallback.error) throw fallback.error;
    return (fallback.data ?? []) as unknown as UsageRow[];
  }
  throw first.error;
}

export const fetchErrorLogRows = () => fetchLogRows(ERROR_LOG_LIMIT, true);
/** For "All calls": raw events whatever the chart's range, never the daily totals. */
export const fetchRecentLogRows = () => fetchLogRows(RECENT_LOG_LIMIT, false);
