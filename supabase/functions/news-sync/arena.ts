import { arenaRows, type ArenaRow } from './catalogue.ts'

/** Leave time for writes and telemetry inside the two-minute cron request. */
export async function readArenaBoard(
  arena: string,
  read: (offset: number, timeoutMs: number) => Promise<unknown>,
  sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
) {
  const deadline = Date.now() + 75_000
  const rows = new Map<string, ArenaRow>()
  let total: number | undefined
  let retried = false
  for (let offset = 0; offset < 1000; offset += 100) {
    const fetchPage = (timeout: number) => {
      const remaining = deadline - Date.now()
      if (remaining <= 0) throw new Error('Leaderboard time budget exhausted')
      return read(offset, Math.min(remaining, timeout))
    }
    let payload
    try {
      payload = await fetchPage(12_000)
    } catch (error) {
      if (retried || !(error instanceof Error) || error.name !== 'TimeoutError') throw error
      // Stagger retries when multiple boards time out together.
      const backoff = 500 + Math.floor(Math.random() * 500)
      if (Date.now() + backoff >= deadline) throw error
      retried = true
      await sleep(backoff)
      payload = await fetchPage(20_000)
    }
    // Deleting absent models is safe only after a complete snapshot.
    if (!payload || typeof payload !== 'object' || !('num_rows_total' in payload)
      || typeof payload.num_rows_total !== 'number' || !Number.isInteger(payload.num_rows_total)
      || !('rows' in payload) || !Array.isArray(payload.rows) || ('partial' in payload && payload.partial)) {
      throw new Error('Incomplete leaderboard response')
    }
    total ??= payload.num_rows_total
    const page = arenaRows(payload, arena)
    if (total > 1000 || total !== payload.num_rows_total || page.length !== payload.rows.length
      || payload.rows.some((entry, index) => entry.row_idx !== offset + index || entry.truncated_cells?.length)
      || page.length !== Math.min(100, total - offset)) throw new Error('Leaderboard changed or returned an incomplete page')
    // WebDev can list the same model twice. Pagination counts source rows, not unique names.
    for (const row of page) rows.set(row.model_name, row)
    if (offset + page.length === total) return [...rows.values()]
  }
  throw new Error('Leaderboard exceeded the page limit')
}
