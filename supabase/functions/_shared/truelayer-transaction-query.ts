/**
 * Query helpers for TrueLayer Data API v1 transaction endpoints.
 *
 * The v1 API accepts calendar dates, not ISO instants. Keeping this outside
 * the request handler makes it hard for one call path to quietly drift back to
 * a timestamp and lets the boundary behaviour be tested without a bank token.
 */
export function formatTrueLayerDate(value: Date): string {
  if (Number.isNaN(value.getTime())) throw new Error('Invalid TrueLayer transaction date')
  return value.toISOString().slice(0, 10)
}

/** Builds the documented, inclusive `from`/`to` range for a v1 request. */
export function buildTrueLayerTransactionQuery(from: Date, to: Date): string {
  const fromDate = formatTrueLayerDate(from)
  const toDate = formatTrueLayerDate(to)
  if (fromDate > toDate) throw new Error('TrueLayer transaction range starts after it ends')
  return new URLSearchParams({ from: fromDate, to: toDate }).toString()
}

/**
 * Whether a failed historical-window request marks the end of the history the
 * bank will serve unattended, rather than a fault to report.
 *
 * Only meaningful once the recent window has succeeded with the same token.
 * Banks refuse a window older than they serve without a fresh SCA, or past
 * their retention, each in their own way: HSBC 400, Revolut 403, others 422.
 */
export function isHistoryBoundaryStatus(status: number | undefined): boolean {
  return status === 400 || status === 403 || status === 422
}

const DAY_MS = 86_400_000

/**
 * Whether a refused historical window ends a source's import. A window that
 * still reaches into the newest `windowDays` is a source's first backfill step,
 * and UK banks serve the last 90 days on any live consent, so a refusal there
 * is reported as a fault rather than finishing the source with no history.
 */
export function isHistoryBoundary(
  status: number | undefined,
  windowTo: Date,
  now: Date,
  windowDays: number,
): boolean {
  return isHistoryBoundaryStatus(status) && now.getTime() - windowTo.getTime() >= windowDays * DAY_MS
}

/**
 * The source cursor to store after a run. A source whose frontier never left
 * `now` fetched no history window, so it keeps what was stored (null for a new
 * source): writing today's date would pin its first window, and each later
 * retry would reach a day further past the newest window.
 */
export function cursorToStore(frontier: Date, now: Date, stored: string | null): string | null {
  return frontier.getTime() === now.getTime() ? stored : formatTrueLayerDate(frontier)
}

/**
 * Where a source's recent window starts: `overlapDays` before its own last
 * success, or before now for one never read. Its history import covers what is
 * older than that the first time.
 *
 * Never more than `windowDays` back, which is as far as every bank answers. Past
 * that, `needsHistoryAgain` says to walk the source's history again for the rest.
 */
export function recentWindowStart(lastSyncedAt: string | null, now: Date, overlapDays: number, windowDays: number): Date {
  const last = lastSyncedAt ? new Date(lastSyncedAt).getTime() : NaN
  const from = (last < now.getTime() ? last : now.getTime()) - overlapDays * DAY_MS
  return new Date(Math.max(from, now.getTime() - windowDays * DAY_MS))
}

/** Whether a source's last success is further back than one recent window covers. */
export function needsHistoryAgain(lastSyncedAt: string | null, now: Date, overlapDays: number, windowDays: number): boolean {
  if (!lastSyncedAt) return false
  return new Date(lastSyncedAt).getTime() - overlapDays * DAY_MS < now.getTime() - windowDays * DAY_MS
}

const LONDON_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
})

/**
 * The UK calendar day of a payment. In summer UTC runs an hour behind, so its
 * date is the day before for a payment just after midnight. A time that names
 * no zone is already the bank's own, so its date is kept as written.
 */
export function londonDate(timestamp: string): string {
  const instant = new Date(timestamp)
  if (!/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp) || Number.isNaN(instant.getTime())) return timestamp.split('T')[0]
  const part = Object.fromEntries(LONDON_DAY.formatToParts(instant).map(({ type, value }) => [type, value]))
  return `${part.year}-${part.month}-${part.day}`
}

/**
 * A card's balance as the ledger keeps it: owed is negative, in credit positive.
 *
 * Providers do not agree on the sign of `current`, so it is not used. More left
 * to spend than the limit can only mean the card has been overpaid. A limit of
 * nought is a card with none, which says nothing.
 */
export function cardBalance(current: number, available: unknown, limit: number): number {
  const size = Math.abs(current)
  const spare = typeof available === 'number' ? available : NaN
  return size > 0 && limit > 0 && spare - limit >= 0.005 ? size : -size
}

/**
 * Whether a refused accounts or cards list is a fault to report. 501 is how a
 * bank says it has no such list (a card issuer has no accounts). A 403 or 404
 * can mean the same, unless that list has been read before.
 */
export function isListFailure(status: number, readBefore: boolean): boolean {
  if (status < 400 || status === 501) return false
  return readBefore || (status !== 403 && status !== 404)
}
