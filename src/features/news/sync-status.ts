/** When each News source last refreshed, and which one the page should own up to. */

import { BENCHMARK_IDS, BENCHMARK_META } from './ai-catalogue';

export interface SyncStatusRow {
  /** `models`, `arena:<board>` or `feed:<news source id>`. */
  source: string;
  synced_at: string;
}

export interface OldestSync {
  /** What went stale, or null when every source is on schedule. */
  staleLabel: string | null;
  /** Null when that source has never refreshed. */
  syncedAt: string | null;
}

/** The job runs every two hours, so this is three missed refreshes in a row. */
const STALE_AFTER_MS = 6 * 3_600_000;

/**
 * The source that has gone longest without a good refresh. Only sources on the
 * page count: a feed that was turned off keeps its row and must not age the page.
 */
export function oldestSync(
  rows: readonly SyncStatusRow[],
  feeds: readonly { id: string; name: string; created_at?: string }[],
  now: number = Date.now(),
): OldestSync | null {
  const labels = new Map<string, string>([
    ['models', 'Models and prices'],
    ...BENCHMARK_IDS.map((id) => [`arena:${id}`, `${BENCHMARK_META[id].label} scores`] as const),
    // One followed just now is waiting for its first run, not failing.
    ...feeds.filter((feed) => !(now - Date.parse(feed.created_at ?? '') < STALE_AFTER_MS)).map((feed) => [`feed:${feed.id}`, feed.name] as const),
  ]);
  if (rows.length === 0) return null;
  const seen = new Set(rows.map((row) => row.source));
  const never = [...labels].find(([source]) => !seen.has(source));
  if (never) return { staleLabel: never[1], syncedAt: null };
  let oldest: SyncStatusRow | null = null;
  for (const row of rows) {
    if (labels.has(row.source) && (!oldest || Date.parse(row.synced_at) < Date.parse(oldest.synced_at))) oldest = row;
  }
  if (!oldest) return null;
  const stale = now - Date.parse(oldest.synced_at) > STALE_AFTER_MS;
  return { staleLabel: stale ? labels.get(oldest.source)! : null, syncedAt: oldest.synced_at };
}
