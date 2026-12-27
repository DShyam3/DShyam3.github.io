import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import { blurbOf, coverSource, fetchCover, firstAuthor, lookUp, MAX_COVER_BYTES, pickEdition, Stop, Unavailable, type Get, type Wanted } from './catalogue.ts'

const book = (more: Partial<Wanted> = {}): Wanted => ({ title: 'An Invented Book', author: 'Ann Example', cover_url: null, page_count: null, isbn: null, description: null, ...more })
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])
const ISBN = '9780306406157'

/** Answers by the start of the address, and keeps what was asked. */
const answers = (map: Record<string, () => Response>) => {
  const asked: string[] = []
  const get: Get = (url) => {
    asked.push(url)
    const key = Object.keys(map).find((start) => url.startsWith(start))
    return key ? Promise.resolve(map[key]()) : Promise.reject(new Unavailable())
  }
  return { get, asked }
}
const refused = async (work: Promise<unknown>, kind: new () => Error) => {
  try { await work } catch (error) { return assertEquals(error instanceof kind, true) }
  throw new Error('It was not refused')
}
const OL = 'https://openlibrary.org'
const search = (...docs: unknown[]) => () => Response.json({ docs })
const work = { key: '/works/OL1W', title: 'An Invented Book', author_name: ['Ann Example'], cover_i: 9, number_of_pages_median: 300 }

Deno.test('takes cover, pages and ISBN from one edition, and the blurb from the work', async () => {
  const { get } = answers({
    [`${OL}/search.json`]: search({ ...work, title: 'An Invented Workbook' }, work),
    [`${OL}/works/OL1W/editions.json`]: () => Response.json({ entries: [
      { title: 'An Invented Book', covers: [4] },
      { title: 'Ein erfundenes Buch', isbn_13: [ISBN], covers: [5], number_of_pages: 1 },
      { title: 'An Invented Book', languages: [{ key: '/languages/ger' }], isbn_13: [ISBN], covers: [6], number_of_pages: 2 },
      { title: 'An Invented Book', isbn_10: ['0306406152'], covers: [7], number_of_pages: 212 },
    ] }),
    [`${OL}/works/OL1W.json`]: () => Response.json({ description: { value: 'Invented.' } }),
  })
  assertJsonEquals(await lookUp(book(), get), { cover: 'https://covers.openlibrary.org/b/id/7-L.jpg?default=false', pages: 212, isbn: ISBN, description: 'Invented.' })
})

Deno.test('is not sure of another title or author, and says so rather than guessing', async () => {
  for (const doc of [{ ...work, title: 'An Invented Book Club' }, { ...work, author_name: ['Cy Sample'] }, { ...work, author_name: undefined }, { ...work, author_name: ['Bob Example'] }]) {
    const { get, asked } = answers({ [`${OL}/search.json`]: search(doc) })
    assertEquals(await lookUp(book(), get), null)
    assertEquals(asked.length, 1)
  }
})

Deno.test('never takes one volume for another, or picks between books that share a name', async () => {
  const found = async (title: string, ...docs: Record<string, unknown>[]) =>
    (await lookUp(book({ title, cover_url: 'x', isbn: 'x', description: 'x' }), answers({
      [`${OL}/search.json`]: search(...docs.map((doc, i) => ({ ...work, key: `/works/OL${i + 1}W`, number_of_pages_median: i + 1, ...doc }))),
      [OL]: () => Response.json({ entries: [] }),
    }).get))?.pages
  assertEquals(await found('Invented History: Volume One', { title: 'Invented History: Volume Two' }), undefined)
  assertEquals(await found('Invented History: Volume One', { title: 'Invented History', subtitle: 'Volume Two' }, { title: 'Invented History', subtitle: 'Volume One' }), 2)
  assertEquals(await found('Invented History (Book 1)', { title: 'Invented History (Book 2)' }), undefined)
  assertEquals(await found('Invented History', { title: 'Invented History: Volume Two' }), undefined)
  assertEquals(await found('Invented History', { title: 'Invented History: A Memoir' }, { title: 'Invented History: The Early Years' }), undefined)
  assertEquals(await found('Invented History', { title: 'Invented History: A Memoir' }, { title: 'Invented History' }), 2)
  assertEquals(await found('Invented History: A Memoir', { title: 'Invented History' }), 1)
})

Deno.test('leaves the pages alone when the ISBN is of a printing it does not have', async () => {
  const { get } = answers({ [`${OL}/isbn/`]: () => new Response('', { status: 404 }), [`${OL}/search.json`]: search(work), [`${OL}/works/OL1W.json`]: () => Response.json({ description: 'Blurb' }), [OL]: () => Response.json({ entries: [] }) })
  const found = await lookUp(book({ isbn: ISBN }), get)
  assertEquals(found?.pages, undefined)
  assertEquals(found?.description, 'Blurb')
})

Deno.test('asks only for what is missing', async () => {
  const { get, asked } = answers({ [`${OL}/search.json`]: search(work), [`${OL}/works/OL1W.json`]: () => Response.json({}) })
  await lookUp(book({ cover_url: 'x', page_count: 1, isbn: 'x' }), get)
  assertEquals(asked.length, 2)
})

Deno.test('trusts the ISBN a book has only for a book of its title', async () => {
  const edition = (title: string) => () => Response.json({ title, number_of_pages: 99, works: [{ key: '/works/OL1W' }], description: 'Blurb' })
  const right = answers({ [`${OL}/isbn/`]: edition('An Invented Book') })
  assertEquals((await lookUp(book({ isbn: ISBN }), right.get))?.pages, 99)
  const wrong = answers({ [`${OL}/isbn/`]: edition('Something Else'), [`${OL}/search.json`]: search() })
  assertEquals(await lookUp(book({ isbn: ISBN }), wrong.get), null)
})

Deno.test('follows an ISBN to its edition, and never off Open Library', async () => {
  const to = (location: string) => () => new Response(null, { status: 302, headers: { location } })
  const right = answers({ [`${OL}/isbn/`]: to('/books/OL2M.json'), [`${OL}/books/OL2M.json`]: () => Response.json({ title: 'An Invented Book', number_of_pages: 5, description: 'B', works: [{ key: '/works/OL1W' }] }) })
  assertEquals((await lookUp(book({ isbn: ISBN }), right.get))?.pages, 5)
  await refused(lookUp(book({ isbn: ISBN }), answers({ [`${OL}/isbn/`]: to('http://127.0.0.1/') }).get), Unavailable)
})

Deno.test('tells "not there" from "could not ask" and from "too many"', async () => {
  assertEquals(await lookUp(book(), answers({ [OL]: () => new Response('', { status: 404 }) }).get), null)
  await refused(lookUp(book(), answers({ [OL]: () => new Response('', { status: 500 }) }).get), Unavailable)
  await refused(lookUp(book(), answers({ [OL]: () => new Response('<html>') }).get), Unavailable)
  await refused(lookUp(book(), answers({ [OL]: () => Response.json({ error: 'busy' }) }).get), Unavailable)
  await refused(lookUp(book(), answers({ [OL]: () => new Response('', { status: 429 }) }).get), Stop)
})

Deno.test('keeps to the edition whose cover the book already shows', () => {
  const editions = [
    { title: 'An Invented Book', covers: [1], isbn_13: [ISBN], number_of_pages: 10 },
    { title: 'An Invented Book', covers: [2], number_of_pages: 20 },
  ]
  assertEquals(pickEdition(editions, book())?.number_of_pages, 10)
  assertEquals(pickEdition(editions, book({ cover_url: 'http://covers.openlibrary.org/b/id/2-M.jpg' }))?.number_of_pages, 20)
})

Deno.test('reads the first of several authors, but not half of one written backwards', () => {
  assertEquals(firstAuthor('Ann Example, Cy Sample'), 'Ann Example')
  assertEquals(firstAuthor('Ann Example and Cy Sample'), 'Ann Example')
  for (const one of ['Example, Ann', 'De Sample, Ann', 'Plato']) assertEquals(firstAuthor(one), one)
})

Deno.test('leaves the notes off a blurb', () => {
  assertEquals(blurbOf('Two lines\r\nof it. ([source][1])\r\n\r\n[1]: https://example.com/a\r\n'), 'Two lines\nof it.')
  assertEquals(blurbOf({ value: 'A [linked](https://example.com) word.\n\n----------\nAlso in: x' }), 'A linked word.')
  assertEquals(blurbOf('  '), undefined)
  assertEquals(blurbOf(undefined), undefined)
})

Deno.test('fetches a cover only from the hosts it knows, over https', () => {
  assertEquals(coverSource('http://books.google.com/books/content?id=x'), 'https://books.google.com/books/content?id=x')
  assertEquals(coverSource('https://ia800505.us.archive.org/view_archive.php'), 'https://ia800505.us.archive.org/view_archive.php')
  for (const address of ['https://covers.openlibrary.org.example.com/x', 'https://a.b.us.archive.org/', 'https://covers.openlibrary.org:8443/x', 'https://x@covers.openlibrary.org/x', 'ftp://covers.openlibrary.org/x', 'data:image/png;base64,x', '/x.png', '', null]) {
    assertEquals(coverSource(address), null)
  }
})

const COVER = 'https://covers.openlibrary.org/b/id/7-L.jpg?default=false'
Deno.test('checks every hop on the way to a cover, and the file by its bytes', async () => {
  const to = (location: string) => () => new Response(null, { status: 302, headers: { location } })
  const good = answers({ [COVER]: to('https://archive.org/download/x'), 'https://archive.org/': to('https://ia1.us.archive.org/x.jpg'), 'https://ia1.us.archive.org/': () => new Response(JPEG) })
  assertEquals((await fetchCover(COVER, good.get))?.ext, 'jpg')
  const bad = answers({ [COVER]: to('http://169.254.169.254/latest'), '': () => new Response(JPEG) })
  await refused(fetchCover(COVER, bad.get), Unavailable)
  assertEquals(bad.asked.length, 1)
  const loop = answers({ [COVER]: to(COVER) })
  await refused(fetchCover(COVER, loop.get), Unavailable)
  for (const body of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<html>', 'GIF89a 1x1']) {
    assertEquals(await fetchCover(COVER, answers({ [COVER]: () => new Response(body, { headers: { 'content-type': 'image/jpeg' } }) }).get), null)
  }
  assertEquals(await fetchCover(COVER, answers({ [COVER]: () => new Response('', { status: 404 }) }).get), null)
  await refused(fetchCover(COVER, answers({ [COVER]: () => new Response('', { status: 503 }) }).get), Unavailable)
})

Deno.test('takes a size down when a cover is too heavy, and nothing when that is too', async () => {
  const heavy = () => { const bytes = new Uint8Array(MAX_COVER_BYTES + 1); bytes.set(JPEG); return new Response(bytes) }
  const { get, asked } = answers({ [COVER]: heavy, 'https://covers.openlibrary.org/b/id/7-M.jpg': () => new Response(JPEG) })
  assertEquals((await fetchCover(COVER, get))?.bytes.length, JPEG.length)
  assertEquals(asked[1], 'https://covers.openlibrary.org/b/id/7-M.jpg?default=false')
  assertEquals(await fetchCover(COVER, answers({ 'https://covers.openlibrary.org/': heavy }).get), null)
})
