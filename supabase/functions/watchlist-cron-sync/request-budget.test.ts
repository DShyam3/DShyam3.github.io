import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import {
  episodeScorePatch, omdbAllowance, omdbEpisodePatch, omdbPatch, omdbQueue, omdbResponse,
  streamingBatch, streamingUsage, titleIdentityPatch,
} from './request-budget.ts'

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

Deno.test('only one OMDb lookup per valid ID, with every due row and first checks before refreshes', () => {
  const now = Date.parse('2026-02-01T00:00Z')
  const due = { ...older, scores_checked_at: '2025-09-01T00:00Z' }
  const fresh = { ...recent, scores_checked_at: '2026-01-31T00:00Z' }
  const duplicate = { ...recent, platform: 'Other' }
  const queued = omdbQueue([due, recent, duplicate, fresh, { ...older, imdb_id: 'bad' }], now, false, 2)
  assertJsonEquals(queued.map(group => group.rows), [[recent, duplicate], [due]])
  assertJsonEquals(omdbQueue([due, recent, duplicate], now, false, 1).map(group => group.rows), [[recent, duplicate]])
  assertEquals(omdbQueue([fresh], now, true, 1).length, 1)
})

Deno.test('only an assigned due title can request a lookup, with writeback to all other due shards', () => {
  const now = Date.parse('2026-01-05T00:00Z')
  const assigned = (item: { shard: number }) => item.shard === 0
  const first = { ...recent, shard: 0 }
  const sibling = { ...recent, shard: 1 }
  const unassigned = { ...older, shard: 2 }
  const fresh = { ...recent, shard: 2, scores_checked_at: '2026-01-04T00:00Z' }
  const queue = omdbQueue([unassigned, sibling, first, fresh], now, false, 1, assigned)
  assertJsonEquals(queue.map(group => group.rows), [[sibling, first]])
  assertJsonEquals(omdbQueue([sibling, { ...fresh, shard: 0 }], now, false, 1, assigned), [])
  // The single-title query reads only that title, even when another row shares its identity.
  assertJsonEquals(omdbQueue([fresh], now, true, 1)[0].rows, [fresh])
})

Deno.test('only an actual IMDb identity replacement invalidates prior scores', () => {
  const a = older.imdb_id
  const b = recent.imdb_id
  assertEquals(titleIdentityPatch(a, a), null)
  assertEquals(titleIdentityPatch(a, 'invalid'), null)
  assertEquals(titleIdentityPatch(a, null), null)
  assertJsonEquals(titleIdentityPatch(undefined, b), { imdb_id: b, scores_checked_at: null })
  assertJsonEquals(titleIdentityPatch(a, b), {
    imdb_id: b, scores_checked_at: null, imdb_rating: null, imdb_votes: null, metascore: null, rt_score: null,
  })
  const previous = { episode_number: 1, imdb_id: a, imdb_rating: 7 }
  assertEquals(episodeScorePatch(previous, { imdb_id: a, imdb_rating: null }), null)
  assertEquals(episodeScorePatch(previous, { imdb_id: null, imdb_rating: null }), null)
  assertEquals(episodeScorePatch({ ...previous, imdb_id: null }, { imdb_id: b, imdb_rating: null })?.imdb_rating, 7)
  for (const imdb_rating of [null, 5]) {
    assertJsonEquals(episodeScorePatch(previous, { imdb_id: b, imdb_rating }), {
      episode_number: 1, previous_id: a, previous_rating: 7, imdb_id: b, imdb_rating,
    })
  }
  assertEquals(previous.imdb_id, a)
  assertEquals(previous.imdb_rating, 7)
})

Deno.test('unscored mature items wait 30 days, recent and scored items wait seven', () => {
  const now = Date.parse('2026-02-01T00:00Z')
  const ready = (age: number, release_date: string | null, imdb_rating: number | null = null) => {
    const scores_checked_at = new Date(now - age * 86_400_000).toISOString()
    return omdbQueue([{ ...older, release_date, imdb_rating, scores_checked_at }], now, false, 1).length
  }
  assertEquals(ready(8, older.release_date), 0)
  assertEquals(ready(30, older.release_date), 0)
  assertEquals(ready(31, older.release_date), 1)
  assertEquals(ready(8, older.release_date, 8.4), 1)
  assertEquals(ready(7, recent.release_date), 0)
  assertEquals(ready(8, recent.release_date), 1)
  assertEquals(ready(8, '2025-02-01'), 1)
  assertEquals(ready(8, '2025-01-31'), 0)
  assertEquals(ready(8, null), 1)
})

Deno.test('OMDb patches preserve stored ratings when a field or title is absent', () => {
  const checked = '2026-01-01T12:00Z'
  const patch = omdbPatch({ imdb_rating: null, imdb_votes: 0, rt_score: null, metascore: 64 }, checked)
  assertJsonEquals(JSON.parse(JSON.stringify(patch)), { scores_checked_at: checked, imdb_votes: 0, metascore: 64 })
  assertJsonEquals(JSON.parse(JSON.stringify(omdbPatch(null, checked))), { scores_checked_at: checked })
})

Deno.test('a season check does not delay direct fallback and a changed air date invalidates a prior miss', () => {
  const now = Date.parse('2026-01-04T00:00Z')
  const episode = { ...recent, imdb_checked_at: null }
  const missed = { ...recent, imdb_checked_at: '2026-01-02T00:00Z' }
  assertEquals(omdbQueue([episode], now, false, 1).length, 1)
  assertEquals(omdbQueue([missed], now, false, 1).length, 0)
  assertEquals(omdbQueue([{ ...missed, release_date: '2026-01-03' }], now, false, 1).length, 1)
  const at = '2026-01-04T00:00Z'
  assertEquals(omdbEpisodePatch({ kind: 'error', message: 'offline' }, at), null)
  assertEquals(omdbEpisodePatch({ kind: 'limit' }, at), null)
  const scores = { imdb_rating: null, imdb_votes: null, rt_score: null, metascore: null }
  assertEquals(omdbEpisodePatch({ kind: 'not-found' }, at)?.imdb_checked_at, at)
  assertEquals(omdbEpisodePatch({ kind: 'scores', scores }, at)?.imdb_checked_at, at)
  assertEquals(omdbEpisodePatch({ kind: 'scores', scores: { ...scores, imdb_rating: 7 } }, at)?.imdb_rating, 7)
})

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

Deno.test('transient OMDb failures cannot stamp a title or episode as checked without a score', async () => {
  const parse = () => ({ kind: 'not-found' as const })
  for (const [status, message] of [[200, 'Error getting data.'], [503, 'Movie not found!']] as const) {
    const response = Response.json({ Response: 'False', Error: message }, { status })
    const result = await omdbResponse(response, parse, async () => { throw new Error('not a quota response') })
    assertEquals(result.kind, 'error')
    // Only the call that was answered with a refusal may hold its episode back.
    assertEquals('refused' in result && result.refused, status === 200)
  }
  const response = Response.json({ Response: 'False', Error: 'Movie not found!' })
  assertEquals((await omdbResponse(response, parse, async () => {})).kind, 'not-found')
})
