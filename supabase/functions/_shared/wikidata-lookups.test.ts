import {
  criticLinksFromBindings,
  fetchTvSpinoffs,
  filmUniverseCacheRow,
  parseSpinoffSeedIds,
  spinoffSeedIds,
  tvSpinoffCacheRow,
  visitorTvSeedIds,
} from './wikidata-lookups.ts'
import { assertEquals, assertJsonEquals } from './test-assert.ts'

const AT = '2026-11-22T06:20:00.000Z'

Deno.test('reads the proxy ids parameter as it always has', () => {
  assertJsonEquals(parseSpinoffSeedIds(' 3, 1,x,1, -2, 2.5,0,7 '), [3, 1, 7])
  assertJsonEquals(parseSpinoffSeedIds(null), [])
  assertEquals(parseSpinoffSeedIds(Array.from({ length: 1050 }, (_, i) => i + 1).join(',')).length, 1000)
  assertJsonEquals(spinoffSeedIds([5, 5, 2]), [5, 2])
})

Deno.test('builds the seed list a signed-out visitor sends', () => {
  assertJsonEquals(
    visitorTvSeedIds([
      { tmdb_id: 30, library_state: null },
      { tmdb_id: 10, library_state: 'watching' },
      { tmdb_id: 20, library_state: 'hidden' },
      { tmdb_id: 40, library_state: 'stopped' },
      { tmdb_id: 10 },
      { tmdb_id: null },
      { tmdb_id: 1.5 },
    ]),
    [10, 30],
  )
})

Deno.test('cache rows hold the whole seed list and the answer as given', () => {
  const links = [{
    seedTmdbId: 1,
    seedTitle: 'A',
    franchiseId: null,
    franchiseName: null,
    relatedMediaType: 'tv' as const,
    relatedTmdbId: 2,
    relatedTitle: 'B',
    releaseDate: null,
    posterPath: null,
  }]
  assertJsonEquals(tvSpinoffCacheRow([1, 9], links, AT), { lookup: 'tv-spinoffs', seed_ids: [1, 9], results: links, synced_at: AT })
  assertJsonEquals(filmUniverseCacheRow([], AT), { lookup: 'film-universes', seed_ids: [], results: [], synced_at: AT })
})

Deno.test('an empty seed list asks nothing and is complete', async () => {
  const original = globalThis.fetch
  let calls = 0
  globalThis.fetch = () => {
    calls++
    return Promise.reject(new Error('no call expected'))
  }
  try {
    assertJsonEquals(await fetchTvSpinoffs([]), { links: [], complete: true, siblings: 'not asked' })
    assertEquals(calls, 0)
  } finally {
    globalThis.fetch = original
  }
})

Deno.test('the caller signal ends the lookup', async () => {
  const original = globalThis.fetch
  globalThis.fetch = (_input, init) => {
    const signal = (init as { signal?: AbortSignal } | undefined)?.signal
    return signal?.aborted ? Promise.reject(signal.reason) : Promise.reject(new Error('signal not passed'))
  }
  try {
    let message = ''
    try {
      await fetchTvSpinoffs([1], { signal: AbortSignal.abort(new Error('run ceiling')) })
    } catch (error) {
      message = (error as Error).message
    }
    assertEquals(message, 'run ceiling')
  } finally {
    globalThis.fetch = original
  }
})

Deno.test('the franchise queries wait as long as the caller allows', async () => {
  const original = globalThis.fetch
  // The spin-off and seed-franchise queries answer at once; the sibling
  // queries, the ones that timed out every night, take 50ms.
  globalThis.fetch = (_input, init) => {
    const { signal, body } = (init ?? {}) as { signal?: AbortSignal; body?: string }
    const query = new URLSearchParams(body ?? '').get('query') ?? ''
    const bindings = query.includes('?seedShowTmdb ?seedLabel')
      ? [{ seedShowTmdb: { value: '1' }, seedLabel: { value: 'Seed' }, franchise: { value: 'http://www.wikidata.org/entity/Q5' } }]
      : []
    const answer = () => new Response(JSON.stringify({ results: { bindings } }))
    if (!query.includes('VALUES ?franchise')) return Promise.resolve(answer())
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(answer()), 50)
      signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) })
    })
  }
  const warn = console.warn
  console.warn = () => {}
  try {
    assertEquals((await fetchTvSpinoffs([1], { franchiseTimeoutMs: 10 })).siblings, 'failed')
    assertEquals((await fetchTvSpinoffs([1], { franchiseTimeoutMs: 1_000 })).siblings, 'answered')
  } finally {
    globalThis.fetch = original
    console.warn = warn
  }
})

Deno.test('folds critic page ids and the latest Tomatometer per title', () => {
  const v = (value: string) => ({ value })
  const links = criticLinksFromBindings(
    [
      { imdb: v('tt0816692'), rt: v('m/interstellar_2014'), mc: v('movie/interstellar'), score: v('72%'), date: v('2021-10-09T00:00:00Z') },
      { imdb: v('tt0816692'), rt: v('m/interstellar_2014'), mc: v('movie/interstellar'), score: v('73%'), date: v('2025-10-08T00:00:00Z') },
      // A season page and a film page on a show: only the show's own tv/ page fits.
      { imdb: v('tt14452776'), rt: v('tv/the_bear/s01'), mc: v('movie/the-bear') },
      { imdb: v('tt14452776'), rt: v('tv/the_bear'), mc: v('tv/the-bear'), score: v('n/a') },
      { imdb: v('tt0000001'), rt: v('m/not_asked') },
    ],
    [
      { imdbId: 'tt0816692', media: 'movie' },
      { imdbId: 'tt14452776', media: 'tv' },
      { imdbId: 'tt23849204', media: 'movie' },
    ],
  )
  assertJsonEquals(links, [
    { imdb_id: 'tt0816692', rt_id: 'm/interstellar_2014', metacritic_id: 'movie/interstellar', rt_score: 73 },
    { imdb_id: 'tt14452776', rt_id: 'tv/the_bear', metacritic_id: 'tv/the-bear', rt_score: null },
    // Asked but unanswered: cleared, not skipped.
    { imdb_id: 'tt23849204', rt_id: null, metacritic_id: null, rt_score: null },
  ])
})
