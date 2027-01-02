import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { listFiles } from './storage-review';
import type { UsageLine } from './storage-usage';
import { makeZip, type ZipEntry } from './zip';

/** Not copied, and why. Everything else the database lists is, a table added tomorrow included. */
export const LEFT_OUT: Record<string, string> = {
  admin_users: 'who may sign in as the owner',
  api_usage_events: 'the log of each call the site made; the daily totals are here',
  dev_backfill_daily: 'rolling coverage totals for Dev',
  dev_job_presses: 'when Run was last pressed',
  api_request_budgets: 'live service allowances that must be checked with the provider before a restore',
  streaming_link_checks: 'temporary retry times for Watchlist links',
  rate_limits: 'counters that empty themselves',
  finance_truelayer_connection: 'the keys to your banks. Connect them again instead',
  finance_truelayer_oauth_states: 'the keys to your banks. Connect them again instead',
  finance_truelayer_source_sync: 'when each bank account was last asked',
  'calendar-feeds': 'the Finance calendar behind its secret address. It is made again from the rows',
};

/** A phone that slept or changed network can leave a file neither arriving nor failing. */
const FILE_WAIT_MS = 60_000;
async function soon<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Too slow')), FILE_WAIT_MS); });
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); }
}

/** What tells a table's rows apart, where it is not `id`. */
export const KEYS: Record<string, string[]> = {
  ai_arena_scores: ['arena', 'model_name'],
  book_lookups: ['book_id'],
  finance_deleted_bank_payments: ['profile_id', 'transaction_id'],
  finance_merchant_logos: ['slug'],
  finance_payroll_names: ['role_key'],
  image_cache: ['source_hash'],
  inventory_kit_items: ['kit_id', 'item_id'],
  inventory_private: ['item_id'],
  inventory_uses: ['item_id', 'used_on'],
  link_checks: ['link_id'],
  news_sync_status: ['source'],
  photo_camera_details: ['image_url'],
  recipe_book_entries: ['recipe_id', 'recipe_book_id'],
  site_content: ['key'],
  travel_import_declined: ['owner_id', 'source_key'],
  travel_trip_purposes: ['trip_id'],
  uk_bank_holidays: ['region', 'date'],
  watchlist_collection_parts: ['collection_id', 'tmdb_id'],
  watchlist_subscriptions: ['platform'],
  watchlist_wikidata_cache: ['lookup'],
};

type Row = Record<string, unknown>;

async function readTable(table: string, signal: AbortSignal): Promise<Row[]> {
  const keys = KEYS[table] ?? ['id'];
  const { data, error } = await selectAllPages<Row>((from, to) => {
    let query = (supabase as unknown as SupabaseClient).from(table).select('*', { count: 'exact' });
    for (const key of keys) query = query.order(key);
    return query.range(from, to).abortSignal(signal);
  }, (row) => JSON.stringify(keys.map((key) => row[key])));
  if (error) throw new Error(error.message);
  return data;
}

/** Runs `work` over `items` four at a time, and says how it went for each rather than stopping at the first fault. */
async function each<T>(items: T[], signal: AbortSignal, work: (item: T) => Promise<void>, failed: (item: T) => void) {
  const queue = [...items];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      signal.throwIfAborted();
      try { await work(item); } catch {
        signal.throwIfAborted();
        try { await work(item); } catch { signal.throwIfAborted(); failed(item); }
      }
    }
  }));
}

export interface Progress { done: number; total: number }
export interface SiteBackup { zip: Blob; name: string; rows: number; files: number; missing: string[] }

/**
 * Everything typed in or uploaded, in one zip: a JSON file for each table and every stored file as it is. What the
 * database says it holds is what is asked for and what the copy is checked against, so a gap is named, never passed over.
 */
export async function backUpSite(signal: AbortSignal, onProgress: (progress: Progress) => void, now = new Date()): Promise<SiteBackup> {
  const { data, error } = await supabase.rpc('get_storage_usage').abortSignal(signal);
  if (error) throw new Error(error.message);
  const lines = data as UsageLine[];
  const tables = lines.filter((line) => line.kind === 'table' && !LEFT_OUT[line.name]);
  const buckets = lines.filter((line) => line.kind === 'bucket' && !LEFT_OUT[line.name]);
  const missing: string[] = [];
  const entries: ZipEntry[] = [];
  const counts: Record<string, number> = {};
  let done = 0;
  let total = tables.length + buckets.reduce((sum, bucket) => sum + (bucket.items ?? 0), 0);
  const step = () => onProgress({ done: ++done, total });
  onProgress({ done, total });

  let covers: string[] = [];
  await each(tables, signal, async ({ name, items }) => {
    const rows = await readTable(name, signal);
    // Fewer than the database counted is a rule hiding some, or a row deleted since. Keep what came, and say so.
    if (rows.length < (items ?? 0)) missing.push(`data/${name}.json (${rows.length} of ${items} rows)`);
    if (name === 'books') covers = rows.flatMap((row) => typeof row.cover_path === 'string' ? row.cover_path : []);
    entries.push({ name: `data/${name}.json`, bytes: new TextEncoder().encode(JSON.stringify(rows, null, 1)) });
    counts[name] = rows.length;
    step();
  }, ({ name }) => missing.push(`data/${name}.json`));

  const files: { bucket: string; path: string }[] = [];
  await each(buckets, signal, async ({ name: bucket, items }) => {
    // Nobody may list this one, but every file a book uses is named by the book.
    const paths = bucket === 'book-covers' ? covers : (await soon(listFiles(bucket, signal))).map((file) => file.path);
    if (paths.length < (items ?? 0)) missing.push(`files/${bucket}/ (${paths.length} of ${items} files)`);
    total += paths.length - (items ?? 0);
    files.push(...paths.map((path) => ({ bucket, path })));
  }, ({ name }) => missing.push(`files/${name}/`));

  await each(files, signal, async ({ bucket, path }) => {
    const bytes = await soon(supabase.storage.from(bucket).download(path).then(({ data: file, error: fileError }) => {
      if (fileError) throw fileError;
      return file.arrayBuffer();
    }));
    entries.push({ name: `files/${bucket}/${path}`, bytes: new Uint8Array(bytes) });
    step();
  }, ({ bucket, path }) => missing.push(`files/${bucket}/${path}`));

  const rows = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const copied = entries.length - Object.keys(counts).length;
  entries.sort((a, b) => a.name.localeCompare(b.name));
  entries.unshift({ name: 'README.txt', bytes: new TextEncoder().encode(readme({ now, counts, copied, missing })) });
  return { zip: await makeZip(entries, now), name: `site-backup-${now.toLocaleDateString('en-CA')}.zip`, rows, files: copied, missing };
}

function readme({ now, counts, copied, missing }: { now: Date; counts: Record<string, number>; copied: number; missing: string[] }) {
  return [
    `A copy of the whole site, made ${now.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })} by version ${__BUILD__.commit?.slice(0, 7) || 'local'}.`,
    '',
    'PRIVATE: it holds your finances and payslips, and is not locked. Keep it where only you can open it.',
    '',
    'data/    one file for each table, every row and column',
    'files/   every stored file, by folder',
    '',
    ...(missing.length ? ['NOT COPIED, or not all of it:', ...missing.map((name) => `  ${name}`), ''] : ['Nothing failed to copy.', '']),
    'Left out on purpose:',
    ...Object.entries(LEFT_OUT).map(([name, why]) => `  ${name}: ${why}`),
    '',
    'The code is on GitHub and is not in here. There is no button to put a copy back: the rows go back into',
    'the tables they are named after, and the files into the folders they are in.',
    '',
    `Files copied: ${copied}. Rows copied:`,
    ...Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => `  ${name}: ${count}`),
    '',
  ].join('\r\n');
}
