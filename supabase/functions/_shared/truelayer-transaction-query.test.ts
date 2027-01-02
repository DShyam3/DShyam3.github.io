import { buildTrueLayerTransactionQuery, cardBalance, cardPendingBalance, cardStatementFields, cursorToStore, formatTrueLayerDate, isHistoryBoundary, isHistoryBoundaryStatus, isListFailure, londonDate, mergeCardStatement, needsHistoryAgain, recentWindowStart } from './truelayer-transaction-query.ts'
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

Deno.test('the recent window starts a week before the source last succeeded, however long ago', () => {
  const now = new Date('2026-12-20T05:00:00.000Z')
  assertJsonEquals(
    ['2026-12-19T05:00:00.000Z', '2026-11-20T05:00:00.000Z', null, '2027-01-01T00:00:00.000Z']
      .map(last => recentWindowStart(last, now, 7, 90).toISOString().slice(0, 10)),
    ['2026-12-12', '2026-11-13', '2026-12-13', '2026-12-13'],
  )
})

Deno.test('dates a payment by the UK day, in summer and in winter', () => {
  assertJsonEquals(
    ['2026-06-30T23:30:00Z', '2026-06-30T22:59:00.000Z', '2026-12-31T23:30:00Z', '2026-07-01T00:30:00+01:00', '2026-07-01T00:00:00', '2026-07-01']
      .map(londonDate),
    ['2026-07-01', '2026-06-30', '2026-12-31', '2026-07-01', '2026-07-01', '2026-07-01'],
  )
})

Deno.test('a card is in credit only when more than its limit is left to spend', () => {
  assertJsonEquals(
    [
      cardBalance(120, 880, 1000), // owed
      cardBalance(-120, 880, 1000), // owed, from a provider that sends it negative
      cardBalance(-40, 1040, 1000), // overpaid
      cardBalance(40, 1040, 1000),
      cardBalance(120, undefined, 1000), // nothing to tell by, so owed
      cardBalance(120, 880, NaN),
      cardBalance(500, 2000, 0), // a charge card, with no limit
    ],
    [-120, -120, 40, 40, -120, -120, -500],
  )
})

Deno.test('a refused list is a fault unless the bank has none', () => {
  assertJsonEquals(
    [isListFailure(200, true), isListFailure(501, false), isListFailure(403, false), isListFailure(403, true), isListFailure(503, false), isListFailure(429, false)],
    [false, false, false, true, true, true],
  )
})

Deno.test('a gap longer than one window asks for the newest window and walks the history again', () => {
  const now = new Date('2026-12-20T05:00:00.000Z')
  assertEquals(recentWindowStart('2026-08-01T05:00:00.000Z', now, 7, 90).toISOString().slice(0, 10), '2026-09-21')
  assertJsonEquals(
    ['2026-08-01T05:00:00.000Z', '2026-12-01T05:00:00.000Z', null].map(last => needsHistoryAgain(last, now, 7, 90)),
    [true, false, false],
  )
})

Deno.test('extracts full card statement balance and dates, ignoring minimum payment and invalid dates', () => {
  assertJsonEquals(
    cardStatementFields({
      current: 640.5,
      last_statement_balance: 412.3,
      last_statement_date: '2026-09-18T00:00:00Z',
      payment_due: 12.5,
      payment_due_date: '2026-10-14',
    }),
    { statement_balance: 412.3, statement_date: '2026-09-18', statement_due_date: '2026-10-14' },
  )
  // Negative-for-debt provider convention.
  assertJsonEquals(
    cardStatementFields({ current: -500, last_statement_balance: -420.5, payment_due_date: '2026-10-11' }),
    { statement_balance: 420.5, statement_due_date: '2026-10-11' },
  )
  // Credit balance on statement means £0 owed; missing fields stay omitted.
  assertJsonEquals(
    cardStatementFields({ current: 100, last_statement_balance: -15, payment_due_date: null }),
    { statement_balance: 0 },
  )
  // Due date before statement date drops the whole payload so balance is never grafted onto invalid dates.
  assertJsonEquals(
    cardStatementFields({ current: 200, last_statement_balance: 180, last_statement_date: '2026-10-25', payment_due_date: '2026-10-10' }),
    {},
  )
  // Overpaid positive-for-debt card keeps its positive statement balance; £0 card keeps credit statement at £0.
  assertJsonEquals(
    cardStatementFields({ current: -40, available: 1040, credit_limit: 1000, last_statement_balance: 300, payment_due_date: '2026-10-14' }),
    { statement_balance: 300, statement_due_date: '2026-10-14' },
  )
  assertJsonEquals(
    cardStatementFields({ current: 0, last_statement_balance: -15 }),
    { statement_balance: 0 },
  )
})

Deno.test('derives unsettled pending card spend from limit, available and current balance', () => {
  assertJsonEquals(
    [
      cardPendingBalance(640.5, 4120.25, 5000), // 5000 - 4120.25 - 640.5 = 239.25
      cardPendingBalance(-640.5, 4120.25, 5000), // negative-for-debt provider
      cardPendingBalance(800, 1200, 2000), // no pending
      cardPendingBalance(-40, 2040, 2000), // in credit -> 0 pending
      cardPendingBalance(640.5, undefined, 5000), // missing available -> undefined
      cardPendingBalance(640.5, 4120.25, 0), // no limit -> undefined
    ],
    [239.25, 239.25, 0, 0, undefined, undefined],
  )
})

Deno.test('merges TrueLayer statements without overwriting newer manual overrides', () => {
  const existing = { statement_balance: 412.3, statement_date: null, statement_due_date: '2026-10-14' }
  // Bank omits statement fields -> leave manual values alone.
  assertJsonEquals(mergeCardStatement({}, existing, '2026-10-02'), {})
  // Bank returns a lagging older statement -> leave newer manual entry alone.
  assertJsonEquals(
    mergeCardStatement({ statement_balance: 310, statement_due_date: '2026-09-14' }, existing, '2026-10-02'),
    {},
  )
  // Bank returns balance only with no dates while an active manual statement exists -> keep manual.
  assertJsonEquals(
    mergeCardStatement({ statement_balance: 310 }, existing, '2026-10-02'),
    {},
  )
  // Bank returns the current or next statement with dates -> accept and enrich statement_date.
  assertJsonEquals(
    mergeCardStatement({ statement_balance: 412.3, statement_date: '2026-09-18', statement_due_date: '2026-10-14' }, existing, '2026-10-02'),
    { statement_balance: 412.3, statement_date: '2026-09-18', statement_due_date: '2026-10-14' },
  )
  // Bank returns a new statement_date later than an old stored due date -> clear stale due date.
  assertJsonEquals(
    mergeCardStatement(
      { statement_balance: 400, statement_date: '2026-10-18' },
      { statement_balance: 412.3, statement_date: '2026-09-18', statement_due_date: '2026-10-14' },
      '2026-10-20',
    ),
    { statement_balance: 400, statement_date: '2026-10-18', statement_due_date: null },
  )
})
