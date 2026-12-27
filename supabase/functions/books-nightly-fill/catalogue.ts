import { isConfidentBookMatch, isPageCount, sureMatch } from '../_shared/book-match.ts'
import { toIsbn13 } from '../_shared/isbn.ts'
import { readCapped } from '../_shared/read-capped.ts'
import { sniffImage } from '../item-image/images.ts'

/**
 * What Open Library knows about a book, and the picture of its cover. Kept
 * apart from the run and the handler so it is tested with a fake fetch.
 *
 * Google Books is not asked: without a key it has no daily allowance left.
 */

/** Too many requests, or no time left: the run stops, and nothing is held against the book. */
export class Stop extends Error {}
/** Could not be asked, which does not say the book is not there: it is tried again in a few days, not a month. */
export class Unavailable extends Error {}

/** The run's own fetch: one host at a time, spaced out, each call counted. */
export type Get = (url: string, headers?: Record<string, string>) => Promise<Response>

export interface Wanted {
  title: string
  author: string
  cover_url: string | null
  page_count: number | null
  isbn: string | null
  description: string | null
}

export interface Found {
  cover?: string
  pages?: number
  isbn?: string
  description?: string
}

interface Edition {
  title?: string
  subtitle?: string
  isbn_13?: string[]
  isbn_10?: string[]
  number_of_pages?: number
  covers?: number[]
  languages?: { key?: string }[]
  works?: { key?: string }[]
  description?: string | { value?: string }
}

export const isBlank = (value: string | null | undefined) => !value?.trim()

export const missingFrom = (book: Wanted) => ({
  cover: isBlank(book.cover_url),
  pages: book.page_count === null,
  isbn: isBlank(book.isbn),
  description: isBlank(book.description),
})

/** "Ann Example, Cy Sample" is two people, and a catalogue names each by themselves. "Example, Ann" and "De Sample, Ann" are one. */
export const firstAuthor = (author: string) => {
  const [first, second] = author.split(/;|&| and /)[0].split(',').map((name) => name.trim())
  return /\s/.test(first) && (!second || /\s/.test(second)) ? first : author.split(/;|&| and /)[0].trim()
}

const WORK = /^\/works\/OL\d+W$/
const coverAddress = (id: unknown) => Number.isSafeInteger(id) && Number(id) > 0
  ? `https://covers.openlibrary.org/b/id/${id}-L.jpg?default=false` : undefined
const coverId = (url: string | null) => Number(/^https?:\/\/covers\.openlibrary\.org\/b\/id\/(\d+)-/.exec(url ?? '')?.[1]) || undefined
const isbnOf = (edition: Edition) => {
  for (const isbn of [...(edition.isbn_13 ?? []), ...(edition.isbn_10 ?? [])]) {
    const digits = toIsbn13(String(isbn))
    if (digits) return digits
  }
}

/** Open Library's blurbs carry their sources and links to other editions after the text. */
export function blurbOf(description: Edition['description']): string | undefined {
  const text = typeof description === 'string' ? description : description?.value
  if (typeof text !== 'string') return undefined
  return text
    .replace(/\r/g, '')
    .split(/\n\s*-{4,}/)[0]
    .replace(/^\s*\[[^\]\n]+\]:\s*\S+.*$/gm, '')
    .replace(/\(\s*\[[^\]]*\](?:\[\d+\]|\([^)]*\))\s*\)/g, '')
    .replace(/\[([^\]]+)\]\((?:https?:)?[^)]*\)/g, '$1')
    .trim()
    .slice(0, 5000) || undefined
}

/**
 * The edition to take the facts from, all from one so they agree: the one whose
 * cover the book already shows, else the one that knows the most. Of the same
 * title, and in English where it says.
 */
export function pickEdition(editions: Edition[], book: Wanted): Edition | undefined {
  const author = firstAuthor(book.author)
  const shown = coverId(book.cover_url)
  const knows = (edition: Edition) =>
    (shown && edition.covers?.includes(shown) ? 10 : 0)
    + (isbnOf(edition) ? 1 : 0) + (isPageCount(edition.number_of_pages) ? 1 : 0) + (coverAddress(edition.covers?.[0]) ? 1 : 0)
  return editions
    .filter((edition) => edition.title
      && isConfidentBookMatch(book.title, author, { volumeInfo: { title: edition.title, subtitle: edition.subtitle, authors: [author] } })
      && (!edition.languages?.length || edition.languages.some(({ key }) => key === '/languages/eng')))
    .sort((a, b) => knows(b) - knows(a))[0]
}

async function getJson(get: Get, url: string): Promise<Record<string, unknown> | null> {
  let response = await get(url, { Accept: 'application/json' })
  // An ISBN's address sends on to its edition's. Never followed off Open Library.
  for (let hop = 0; hop < 3 && response.status >= 300 && response.status <= 399; hop++) {
    await response.body?.cancel()
    const next = URL.parse(response.headers.get('location') ?? '', url)
    if (next?.hostname !== 'openlibrary.org') throw new Unavailable()
    response = await get(`https://openlibrary.org${next.pathname}${next.search}`, { Accept: 'application/json' })
  }
  if (response.status === 404) {
    await response.body?.cancel()
    return null
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw response.status === 429 || response.status === 403 ? new Stop() : new Unavailable()
  }
  try {
    return await response.json()
  } catch {
    throw new Unavailable()
  }
}

/** The rows of an answer. One without them is not an answer that there are none. */
const rowsOf = <T>(answer: Record<string, unknown> | null, name: string): T[] => {
  if (!answer) return []
  if (!Array.isArray(answer[name])) throw new Unavailable()
  return answer[name] as T[]
}

/** Everything still missing from a book that the catalogue is sure of. Null when it does not have the book. */
export async function lookUp(book: Wanted, get: Get): Promise<Found | null> {
  const wants = missingFrom(book)
  const author = firstAuthor(book.author)

  // The number in the book says which edition it is, if the edition is of this title.
  const isbn = toIsbn13(book.isbn ?? '')
  const named = isbn ? await getJson(get, `https://openlibrary.org/isbn/${isbn}.json`) as Edition | null : null
  let edition = named?.title && isConfidentBookMatch(book.title, author, { volumeInfo: { title: named.title, subtitle: named.subtitle, authors: [author] } }) ? named : undefined
  // The owner's ISBN names a printing the catalogue does not have. Another's pages would not be its.
  if (isbn && !edition) wants.pages = false
  let work = edition?.works?.[0]?.key
  let median: unknown
  let workCover: unknown

  if (!work || !WORK.test(work)) {
    const title = book.title.split(':')[0].replace(/\([^)]*\)/g, '').trim() || book.title
    const params = new URLSearchParams({ title, author, limit: '10', fields: 'key,title,subtitle,author_name,cover_i,number_of_pages_median' })
    const answer = await getJson(get, `https://openlibrary.org/search.json?${params}`)
    const docs = rowsOf<Record<string, unknown>>(answer, 'docs').filter((doc) => typeof doc.title === 'string' && WORK.test(String(doc.key)))
    const match = sureMatch(book.title, author, docs.map((doc) => ({
      ...doc,
      title: doc.title as string,
      subtitle: typeof doc.subtitle === 'string' ? doc.subtitle : undefined,
      authors: Array.isArray(doc.author_name) ? doc.author_name.map(String) : [],
    })))
    const facts = match as Record<string, unknown> | undefined
    work = facts && String(facts.key)
    median = facts?.number_of_pages_median
    workCover = facts?.cover_i
  }
  if (!work) return edition ? factsOf(edition) : null

  if (!edition && (wants.cover || wants.pages || wants.isbn)) {
    const answer = await getJson(get, `https://openlibrary.org${work}/editions.json?limit=100`)
    edition = pickEdition(rowsOf<Edition>(answer, 'entries'), book)
  }
  const found = edition ? factsOf(edition) : {}
  found.cover ??= coverAddress(workCover)
  if (isPageCount(median)) found.pages ??= median
  if (!wants.pages) found.pages = undefined
  if (wants.description && !found.description) {
    found.description = blurbOf((await getJson(get, `https://openlibrary.org${work}.json`))?.description as Edition['description'])
  }
  return found
}

const factsOf = (edition: Edition): Found => ({
  cover: coverAddress(edition.covers?.[0]),
  pages: isPageCount(edition.number_of_pages) ? edition.number_of_pages : undefined,
  isbn: isbnOf(edition),
  description: blurbOf(edition.description),
})

/** Every host a cover is fetched from. Open Library keeps its pictures at the Internet Archive and sends there. */
const COVER_HOST = /^(?:covers\.openlibrary\.org|archive\.org|[a-z0-9]+\.(?:us|ca)\.archive\.org|books\.google\.com|books\.google\.co\.uk|books\.googleusercontent\.com)$/

/** The address as it may be fetched, or null. Nothing else is ever requested for a picture. */
export function coverSource(address: string | null, base?: string): string | null {
  try {
    const url = new URL(address ?? '', base)
    if (url.protocol === 'http:') url.protocol = 'https:'
    return url.protocol === 'https:' && !url.port && !url.username && COVER_HOST.test(url.hostname) ? url.href : null
  } catch {
    return null
  }
}

export const MAX_COVER_BYTES = 512 * 1024
const KINDS: Record<string, { type: string; ext: string }> = {
  jpeg: { type: 'image/jpeg', ext: 'jpg' },
  png: { type: 'image/png', ext: 'png' },
  webp: { type: 'image/webp', ext: 'webp' },
}
export interface Cover { bytes: Uint8Array<ArrayBuffer>; type: string; ext: string }

/** The picture at a cover's address, or null when there is none to keep. Every redirect is checked before it is followed. */
export async function fetchCover(address: string, get: Get): Promise<Cover | null> {
  let url = coverSource(address)
  if (!url) return null
  let response: Response | undefined
  for (let hop = 0; url && hop <= 4; hop++) {
    response = await get(url)
    if (response.status < 300 || response.status > 399) break
    await response.body?.cancel()
    const next = response.headers.get('location')
    response = undefined
    url = next && coverSource(next, url)
  }
  // Sent somewhere not on the list, or round in circles. Not the same as having no cover: the list may be what is wrong.
  if (!response) {
    console.warn('books-nightly-fill: a cover led off the list of hosts')
    throw new Unavailable()
  }
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 429) throw new Stop()
    if (response.status !== 404 && response.status !== 410) throw new Unavailable()
    return null
  }
  let read: Awaited<ReturnType<typeof readCapped>>
  try {
    read = await readCapped(response, MAX_COVER_BYTES)
  } catch {
    throw new Unavailable()
  }
  if (!read.whole) {
    // Too heavy for a shelf of them: the same cover a size down, where there is one.
    const smaller = address.replace(/^(https?:\/\/covers\.openlibrary\.org\/b\/.*)-L\.jpg/, '$1-M.jpg')
    return smaller === address ? null : fetchCover(smaller, get)
  }
  // By its own bytes, never by what the host calls it.
  const kind = KINDS[sniffImage(read.bytes) ?? '']
  return kind ? { bytes: read.bytes, ...kind } : null
}
