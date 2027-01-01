import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import { Stop, Unavailable, type Get } from './catalogue.ts'
import { FAILED_WAIT_MS, MAX_COPIES, MAX_LOOKUPS, plan, run, RUN_MS, unused, WAIT_MS, type Book, type Facts, type Lookup, type Store } from './run.ts'

const NOW = Date.parse('2026-12-27T01:35:00Z')
const COVER = 'https://covers.openlibrary.org/b/id/7-L.jpg?default=false'
const full: Book = { id: 'a', title: 'An Invented Book', author: 'Ann Example', cover_url: COVER, cover_path: 'kept.jpg', page_count: 1, isbn: 'x', description: 'x' }
const lookup = (more: Partial<Lookup>): Lookup => ({ book_id: 'a', title: full.title, author: full.author, looked_up_at: null, no_copy_of: null, no_copy_at: null, failed_at: null, ...more })
const ago = (ms: number) => new Date(NOW - ms).toISOString()

Deno.test('looks up only what is missing something, and waits a month after asking', () => {
  const due = (book: Book, lookups: Lookup[] = []) => plan([book], lookups, NOW).lookUps.length
  assertEquals(due(full), 0)
  for (const gap of [{ page_count: null }, { cover_url: '' }, { isbn: null }, { description: ' ' }]) assertEquals(due({ ...full, ...gap }), 1)
  const bare = { ...full, isbn: null }
  assertEquals(due(bare, [lookup({ looked_up_at: ago(WAIT_MS - 1000) })]), 0)
  assertEquals(due(bare, [lookup({ looked_up_at: ago(WAIT_MS + 1000) })]), 1)
  // Corrected since, so what was asked was another book.
  assertEquals(due({ ...bare, title: 'Renamed' }, [lookup({ looked_up_at: ago(1000) })]), 1)
})

Deno.test('copies a cover it may fetch, once, and tries a dead one again in a month or when it changes', () => {
  const due = (book: Partial<Book>, lookups: Lookup[] = []) => plan([{ ...full, cover_path: null, ...book }], lookups, NOW).copies.length
  assertEquals(due({}), 1)
  assertEquals(due({ cover_path: 'kept.jpg' }), 0)
  assertEquals(due({ cover_url: 'https://example.com/x.jpg' }), 0)
  assertEquals(due({}, [lookup({ no_copy_of: COVER, no_copy_at: ago(1000) })]), 0)
  assertEquals(due({}, [lookup({ no_copy_of: 'https://covers.openlibrary.org/b/id/1-L.jpg', no_copy_at: ago(1000) })]), 1)
  assertEquals(due({}, [lookup({ no_copy_of: COVER, no_copy_at: ago(WAIT_MS + 1000) })]), 1)
})

Deno.test('a book with no cover goes first', () => {
  assertEquals(plan([{ ...full, id: 'b', isbn: null }, { ...full, id: 'c', cover_url: null }], [], NOW).lookUps[0].id, 'c')
})

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
const openLibrary: Get = (url) => Promise.resolve(
  url.includes('/search.json') ? Response.json({ docs: [{ key: '/works/OL1W', title: full.title, author_name: [full.author], cover_i: 7, number_of_pages_median: 300 }] })
    : url.includes('covers.') ? new Response(JPEG) : Response.json({ entries: [] }))
/** A store that keeps what it was told, and fills whatever `filled` says. */
const keeping = (filled: (facts: Facts) => string[] = (facts) => Object.keys(facts).flatMap((name) => ({ cover_url: 'cover', copy_of: 'copy', page_count: 'pages' })[name] ?? [])) => {
  const log: string[] = [], facts: Facts[] = []
  const store: Store = {
    upload: (path) => { log.push(`up ${path}`); return Promise.resolve() },
    remove: (path) => { log.push(`down ${path}`); return Promise.resolve() },
    fill: (_, given) => { facts.push(given); return Promise.resolve(filled(given)) },
    remember: (book, learnt) => { log.push(`${book.id} ${Object.keys(learnt)}`); return Promise.resolve() },
  }
  return { store, log, facts }
}
const deps = (store: Store, get = openLibrary) => ({ store, get, now: () => NOW, newId: () => 'new' })

Deno.test('fills what is missing and nothing else', async () => {
  const { store, log, facts } = keeping()
  const reports: unknown[] = []
  const result = await run([{ ...full, cover_url: null, cover_path: null, page_count: null }], [], { ...deps(store), progress: async counts => { reports.push(counts) } })
  assertJsonEquals(facts, [{ cover_url: COVER, page_count: 300, cover_path: 'new.jpg' }])
  assertJsonEquals(log, ['up new.jpg', 'a looked_up_at'])
  assertJsonEquals(result, { total: 1, done: 1, filled: 1, failed: 0, remaining: 0 })
  assertJsonEquals(reports, [
    { total: 1, done: 0, filled: 0, failed: 0 },
    { total: 1, done: 1, filled: 1, failed: 0 },
  ])
})

Deno.test('takes a cover back when the book got one meanwhile', async () => {
  const { store, log } = keeping(() => ['pages'])
  await run([{ ...full, cover_url: null, cover_path: null, page_count: null }], [], deps(store))
  assertEquals(log.includes('down new.jpg'), true)
})

Deno.test('copies the cover a book has, for that address alone', async () => {
  const { store, facts } = keeping()
  assertEquals((await run([{ ...full, cover_path: null }], [], deps(store))).filled, 1)
  assertJsonEquals(facts, [{ copy_of: COVER, cover_path: 'new.jpg' }])
})

Deno.test('remembers a dead cover, and not one it could not reach', async () => {
  const dead = keeping()
  await run([{ ...full, cover_path: null }], [], deps(dead.store, () => Promise.resolve(new Response('', { status: 404 }))))
  assertJsonEquals(dead.log, ['a no_copy_of,no_copy_at'])
  const down = keeping()
  assertEquals((await run([{ ...full, cover_path: null }], [], deps(down.store, () => Promise.reject(new Unavailable())))).failed, 1)
  assertJsonEquals(down.log, ['a failed_at'])
})

Deno.test('stops asking a catalogue that is down or has had enough, and leaves the rest for tomorrow', async () => {
  const books = Array.from({ length: 40 }, (_, i) => ({ ...full, id: `${i}`, isbn: null }))
  const down = await run(books, [], deps(keeping().store, () => Promise.reject(new Unavailable())))
  assertJsonEquals(down, { total: MAX_LOOKUPS, done: 3, filled: 0, failed: 3, remaining: 40 })
  const reports: unknown[] = []
  const limited = await run(books, [], {
    ...deps(keeping().store, () => Promise.resolve(new Response('', { status: 429 }))),
    progress: async counts => { reports.push(counts) },
  })
  assertJsonEquals(reports.at(-1), { total: MAX_LOOKUPS, done: 1, filled: 0, failed: 1 })
  assertEquals(limited.done, 1)
  const late = keeping()
  await run(books, [], deps(late.store, () => Promise.reject(new Stop())))
  assertJsonEquals(late.log, [])
})

Deno.test('a book that failed lets the others go first for a few days', () => {
  const books = [{ ...full, cover_path: null, isbn: null }]
  const due = (ms: number) => { const { lookUps, copies } = plan(books, [lookup({ failed_at: ago(ms) })], NOW); return lookUps.length + copies.length }
  assertEquals(due(1000), 0)
  assertEquals(due(FAILED_WAIT_MS + 1000), 2)
})

Deno.test('keeps the rest of what it found when the cover will not come', async () => {
  const { store, log, facts } = keeping()
  const result = await run([{ ...full, cover_url: null, cover_path: null, page_count: null }], [], deps(store, (url) => url.includes('covers.') ? Promise.reject(new Unavailable()) : openLibrary(url)))
  assertJsonEquals(facts, [{ page_count: 300 }])
  assertJsonEquals(log, ['a failed_at'])
  assertEquals(result.failed, 1)
})

Deno.test('one book that cannot be saved does not stop the others', async () => {
  let first = true
  const { store } = keeping(() => { if (first) { first = false; throw new Error('refused') } return ['copy'] })
  const error = console.error
  console.error = () => {}
  try {
    assertJsonEquals(await run([{ ...full, cover_path: null }, { ...full, id: 'b', cover_path: null }], [], deps(store)), { total: 2, done: 2, filled: 1, failed: 1, remaining: 1 })
  } finally { console.error = error }
})

Deno.test('a run has an end, in books and in time', async () => {
  const books = Array.from({ length: 90 }, (_, i) => ({ ...full, id: `${i}`, cover_path: null }))
  assertEquals((await run(books, [], deps(keeping().store))).done, MAX_COPIES)
  let clock = NOW
  assertEquals((await run(books, [], { ...deps(keeping().store), now: () => (clock += RUN_MS / 3) })).done < MAX_COPIES, true)
})

Deno.test('cleans up only files no book names, a day old', () => {
  const files = [{ name: 'used.jpg', created_at: ago(9e8) }, { name: 'old.jpg', created_at: ago(9e7) }, { name: 'new.jpg', created_at: ago(1000) }, { name: 'undated', created_at: null }]
  assertJsonEquals(unused(files, new Set(['used.jpg']), NOW), ['old.jpg'])
})

Deno.test('duplicate catalogue misses share a lookup, but each book remembers its own result', async () => {
  const { store, log } = keeping()
  const book = { ...full, isbn: null }
  let calls = 0
  const get = () => { calls++; return Promise.resolve(Response.json({ docs: [] })) }
  await run([book, { ...book, id: 'b' }, { ...book, id: 'c', author: 'Else' }], [], deps(store, get))
  assertEquals(calls, 2)
  assertJsonEquals(log, ['a looked_up_at', 'b looked_up_at', 'c looked_up_at'])
})
