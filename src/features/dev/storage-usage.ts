/** Rows and space per app, from `get_storage_usage` (supabase/schemas/92_dev.sql). */

/** Supabase free plan: 500 MB database and 1 GB of files. */
export const DATABASE_LIMIT_BYTES = 500 * 1024 * 1024;
export const FILES_LIMIT_BYTES = 1024 * 1024 * 1024;

export interface UsageLine {
  kind: string;
  name: string;
  items: number | null;
  bytes: number;
}

/** First match wins. A table no rule names is counted under "Site and shared". */
const TABLE_APPS: ReadonlyArray<[RegExp, string]> = [
  [/^finance_|^uk_bank_holidays$/, 'Finance'],
  [/^travel_|^visited_/, 'Travel'],
  [/^news_|^ai_/, 'News'],
  [/^episode_rating_history$|^streaming_link_checks$|^watchlist_|^tv_|^movies$|^viewing_|^sync_log$|^weekly_schedule$|^favourites$/, 'Watchlist'],
  [/^api_request_budgets$|^api_usage_|^rate_limits$|^dev_|^job_runs$/, 'Dev'],
  [/^inventory_/, 'Inventory'],
  [/^links$|^link_checks$/, 'Links'],
  [/^books$|^book_/, 'Books'],
  [/^articles$/, 'Articles'],
  [/^recipes$|^recipe_/, 'Recipes'],
  [/^inspirations$/, 'Inspiration'],
  [/^photos$|^photo_/, 'Photos'],
  [/^belief(s$|_)/, 'Beliefs'],
  [/^thoughts$/, 'Thoughts'],
  [/^projects$|^project_/, 'Projects'],
];

export const appForTable = (table: string) => TABLE_APPS.find(([pattern]) => pattern.test(table))?.[1] ?? 'Site and shared';

export function summariseStorage(lines: readonly UsageLine[]) {
  const apps = new Map<string, { app: string; rows: number; bytes: number }>();
  for (const line of lines) {
    if (line.kind !== 'table') continue;
    const app = appForTable(line.name);
    const total = apps.get(app) ?? { app, rows: 0, bytes: 0 };
    total.rows += line.items ?? 0;
    total.bytes += line.bytes;
    apps.set(app, total);
  }
  const buckets = lines.filter((line) => line.kind === 'bucket').sort((a, b) => b.bytes - a.bytes);
  return {
    databaseBytes: lines.find((line) => line.kind === 'database')?.bytes ?? 0,
    fileBytes: buckets.reduce((sum, bucket) => sum + bucket.bytes, 0),
    apps: [...apps.values()].sort((a, b) => b.bytes - a.bytes),
    buckets,
  };
}

export const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
};
