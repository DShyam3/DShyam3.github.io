import { buildTrueLayerTransactionQuery, cursorToStore, formatTrueLayerDate, isHistoryBoundary, isHistoryBoundaryStatus } from './truelayer-transaction-query.ts'
import { assertEquals, assertJsonEquals } from './test-assert.ts'

Deno.test('formats Data API v1 transaction dates without a time component', () => {
  assertEquals(
    formatTrueLayerDate(new Date('2026-09-10T23:59:59.999Z')),
    '2026-09-10',
  )
})

Deno.test('builds the documented inclusive transaction range', () => {
  assertEquals(
    buildTrueLayerTransactionQuery(
      new Date('2026-06-12T00:00:00.000Z'),
      new Date('2026-09-10T23:59:59.999Z'),
    ),
    'from=2026-06-12&to=2026-09-10',
  )
})

Deno.test('rejects a backwards transaction range before it reaches the provider', () => {
  let message = ''
  try {
    buildTrueLayerTransactionQuery(
      new Date('2026-09-11T00:00:00.000Z'),
      new Date('2026-09-10T00:00:00.000Z'),
    )
  } catch (error) {
    message = error instanceof Error ? error.message : ''
  }
  assertEquals(message, 'TrueLayer transaction range starts after it ends')
})

Deno.test('treats 400, 403 and 422 on a historical window as the end of history', () => {
  assertJsonEquals([400, 403, 422].map(isHistoryBoundaryStatus), [true, true, true])
})

Deno.test('keeps outages and rate limits as faults, not the end of history', () => {
  assertJsonEquals([401, 429, 500, 503].map(isHistoryBoundaryStatus), [false, false, false, false])
})

Deno.test('a refusal reaching into the newest window is a fault, not the end of history', () => {
  const now = new Date('2026-12-07T22:00:00.000Z')
  const day = 86_400_000
  assertJsonEquals(
    [
      // Brand-new source: frontier is now.
      isHistoryBoundary(403, now, now, 90),
      // A window ending one day short of a full window back still reaches in.
      isHistoryBoundary(403, new Date(now.getTime() - 89 * day), now, 90),
      // Second window in the same run: exactly one window back.
      isHistoryBoundary(403, new Date(now.getTime() - 90 * day), now, 90),
      // Cursor stored as a date from an earlier run, older than one window.
      isHistoryBoundary(422, new Date('2024-12-17T00:00:00.000Z'), now, 90),
      // An outage on an old window is still a fault.
      isHistoryBoundary(500, new Date('2024-12-17T00:00:00.000Z'), now, 90),
    ],
    [false, false, true, true, false],
  )
})

Deno.test('a source that fetched no history window keeps its stored cursor', () => {
  const now = new Date('2026-12-07T22:00:00.000Z')
  assertJsonEquals(
    [
      // New source whose first window failed: stays unset, so it retries from now.
      cursorToStore(now, now, null),
      // Older source that failed this run keeps the cursor it had.
      cursorToStore(new Date('2026-06-01T00:00:00.000Z'), now, '2026-06-01'),
      // A window that went through moves the cursor to its start.
      cursorToStore(new Date('2026-09-08T22:00:00.000Z'), now, null),
    ],
    [null, '2026-06-01', '2026-09-08'],
  )
})
