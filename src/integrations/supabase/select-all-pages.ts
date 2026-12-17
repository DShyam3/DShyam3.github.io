/**
 * Rows asked for per request. The server may return fewer -- its `max_rows`
 * (1,000, in supabase/config.toml and on the hosted project) wins -- and the
 * read below copes with that, so this only sets how few requests it takes.
 */
export const PAGE_ROWS = 1000;

/** Whole reads attempted before giving up. Reads are idempotent. */
const READ_ATTEMPTS = 2;

// Share the budget across large reads. First pages, interactive reads and writes bypass it.
const PAGE_CONCURRENCY = 4;
const waiting: Array<() => void> = [];
let available = PAGE_CONCURRENCY;

async function nextPage<T>(read: () => PromiseLike<T>): Promise<T> {
  if (available) available--;
  else await new Promise<void>(resolve => waiting.push(resolve));
  try {
    return await read();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else available++;
  }
}

type ReadError = { message: string; code?: string };
export const isMissingRelation = (error: ReadError) => error.code === 'PGRST205' || error.code === '42P01';
type PageResult<Row> = { data: Row[] | null; error: ReadError | null; count?: number | null };
type ReadResult<Row> = { data: Row[]; error: null } | { data: null; error: ReadError };

const readOnce = async <Row>(
  page: (from: number, to: number) => PromiseLike<PageResult<Row>>,
  keyOf: (row: Row) => string,
  prefetchSecondPage: boolean,
): Promise<ReadResult<Row>> => {
  const firstPage = page(0, PAGE_ROWS - 1);
  // An unused speculative read must neither delay nor fail a smaller table.
  const second = prefetchSecondPage
    ? nextPage(() => page(PAGE_ROWS, 2 * PAGE_ROWS - 1)).catch(() => ({ data: null, error: { message: 'Page read failed.' } }))
    : undefined;
  const first = await firstPage;
  if (first.error) return { data: null, error: first.error };
  if (typeof first.count !== 'number') return { data: null, error: { message: 'A paged read needs an exact row count.' } };
  const expected = first.count;
  const rows = new Map<string, Row>();
  const firstRows = first.data ?? [];
  for (const row of firstRows) rows.set(keyOf(row), row);

  if (firstRows.length > 0 && firstRows.length < expected) {
    // Use the server's actual page size (respecting any server-side max_rows cap
    // lower than PAGE_ROWS) to slice remaining ranges and fetch them in parallel.
    const step = firstRows.length;
    for (let start = step; start < expected; start += step * PAGE_CONCURRENCY) {
      const batch = [];
      for (let from = start; from < expected && batch.length < PAGE_CONCURRENCY; from += step) {
        // A smaller server cap changes the offsets. Only reuse the matching range.
        batch.push(second && from === PAGE_ROWS ? second : nextPage(() => page(from, from + PAGE_ROWS - 1)));
      }
      for (const res of await Promise.all(batch)) {
        if (res.error) return { data: null, error: res.error };
        if (res.count !== expected) {
          return { data: null, error: { message: 'Rows changed while they were being read.' } };
        }
        for (const row of res.data ?? []) rows.set(keyOf(row), row);
      }
    }
  }

  return rows.size === expected
    ? { data: [...rows.values()], error: null }
    : { data: null, error: { message: 'Rows changed while they were being read.' } };
};

/**
 * Reads every row a query matches. For known large tables, opt in to
 * fetching the second page alongside the first, within the shared budget.
 *
 * The Data API caps each response at `max_rows` and says nothing when it does:
 * a plain select of a bigger table returns the first thousand rows as if that
 * were all of them. The finance ledger passed that, and the page silently
 * worked from about a quarter of it.
 *
 * `page` builds a fresh query for each range. It must ask for
 * `count: 'exact'` and apply a total order, a unique column last. The count is
 * what ends the read, so a server cap lower than PAGE_ROWS cannot pass for
 * the end of the table. Offsets shift if rows are added or removed ahead of
 * the read position mid-read (a sync re-importing history, a delete in another
 * tab): a repeated row is dropped by `keyOf`, and a skipped one shows as a
 * count mismatch, which retries the whole read once.
 *
 * A read that still fails is returned as a failure. Part of a ledger is the
 * bug this exists to fix, so it is never returned as if it were the whole.
 */
export async function selectAllPages<Row>(
  page: (from: number, to: number) => PromiseLike<PageResult<Row>>,
  keyOf: (row: Row) => string,
  { prefetchSecondPage = false } = {},
): Promise<ReadResult<Row>> {
  let result = await readOnce(page, keyOf, prefetchSecondPage);
  for (let attempt = 1; result.error && attempt < READ_ATTEMPTS; attempt++) {
    // Retrying a missing table or view delays the caller's rollout fallback.
    if (isMissingRelation(result.error)) break;
    result = await readOnce(page, keyOf, false);
  }
  return result;
}
