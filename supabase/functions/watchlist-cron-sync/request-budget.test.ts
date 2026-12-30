import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import { omdbAllowance, omdbResponse, streamingBatch, streamingUsage } from './request-budget.ts'

Deno.test('three OMDb workers share a partial refill and cannot overspend', async () => {
  const granted = [20, 2]
  const take = omdbAllowance(async n => {
    assertEquals(n, 20)
    return granted.shift()!
  })
  const results = await Promise.all(Array.from({ length: 30 }, () => take(30)))
  assertEquals(results.filter(Boolean).length, 22)
  assertEquals(await take(1), false)
  assertEquals(granted.length, 0)
})

Deno.test('small runs reserve only what they need and fail closed on missing or invalid grants', async () => {
  const take = omdbAllowance(async n => n)
  assertEquals(await take(1), true)
  for (const invalid of [-1, 0, 1.5, 2, NaN]) {
    assertEquals(await omdbAllowance(async () => invalid)(1), false)
  }
  assertEquals(await omdbAllowance(() => Promise.reject(new Error('offline')))(5), false)
})

const older = { imdb_id: 'tt1000001', platform: 'Netflix', release_date: '2022-01-01' }
const recent = { ...older, imdb_id: 'tt1000002', release_date: '2026-01-01' }

Deno.test('only claim missing links once, newest first, and honour the database selection', async () => {
  const result = await streamingBatch([
    older, recent, older, { ...older, imdb_id: 'bad' },
    { ...older, imdb_id: 'tt1000003', platform: 'Online' },
    { ...older, imdb_id: 'tt1000004', watch_links: { Netflix: 'https://example.org' } },
  ], 10, async (ids, max) => {
    assertJsonEquals(ids, [recent.imdb_id, older.imdb_id])
    assertEquals(max, 10)
    return [older.imdb_id]
  })
  assertJsonEquals(result, [older])
})

Deno.test('an empty allowance, stale ID or invalid claim never authorises a lookup', async () => {
  for (const claim of [null, [], [recent.imdb_id], [older.imdb_id, older.imdb_id]]) {
    assertJsonEquals(await streamingBatch([older], 2, async () => claim), [])
  }
  assertJsonEquals(await streamingBatch([older, recent], 1, async ids => ids), [])
  assertJsonEquals(await streamingBatch([older], 0, () => { throw new Error('late') }), [])
})

Deno.test('the API request allowance is distinct from hourly traffic and account limits', () => {
  for (const key of ['API-Request', 'Requests']) {
    assertEquals(streamingUsage(new Headers({
      ['X-RateLimit-' + key + '-Limit']: '1000', ['X-RateLimit-' + key + '-Remaining']: '112',
    })), 888)
  }
  for (const left of ['9.5', '', '1001', '-1']) {
    assertEquals(streamingUsage(new Headers({
      'x-ratelimit-requests-limit': '1000', 'x-ratelimit-requests-remaining': left,
    })), null)
  }
  assertEquals(streamingUsage(new Headers({ 'x-ratelimit-limit': '1000', 'x-ratelimit-remaining': '0' })), null)
})

Deno.test('only an explicit OMDb daily limit closes future batches', async () => {
  let stopped = 0
  const read = (response: Response) => omdbResponse(response, () => ({ kind: 'other' }), async () => { stopped++ })
  assertJsonEquals(await read(new Response('later', { status: 429 })), { kind: 'limit' })
  assertEquals(stopped, 0)
  for (const message of ['Request limit reached!', 'Daily request limit reached!']) {
    const response = Response.json({ Response: 'False', Error: message }, { status: 401 })
    assertJsonEquals(await read(response), { kind: 'limit' })
  }
  assertEquals(stopped, 2)
})
