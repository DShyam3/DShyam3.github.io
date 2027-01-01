import { coverSource, fetchCover, isBlank, lookUp, missingFrom, Stop, Unavailable, type Cover, type Get, type Wanted } from './catalogue.ts'

/**
 * One night's work: a few books looked up, a few covers copied. What it may
 * write is all in Store, and the database's fill_book() fills only what is
 * still empty when it gets there.
 */

export interface Book extends Wanted {
  id: string
  cover_path: string | null
}

/** What earlier nights learnt about a book. The title and author are those it was asked for by. */
export interface Lookup {
  book_id: string
  title: string | null
  author: string | null
  looked_up_at: string | null
  no_copy_of: string | null
  no_copy_at: string | null
  /** The last time it could not be asked for or saved. */
  failed_at: string | null
}

export interface Facts {
  cover_url?: string
  cover_path?: string
  /** The address the book has already, which cover_path is a copy of. */
  copy_of?: string
  page_count?: number
  isbn?: string
  description?: string
}

export interface Store {
  upload(path: string, cover: Cover): Promise<void>
  remove(path: string): Promise<void>
  /** The names of what was empty and is now filled. */
  fill(book: Book, facts: Facts): Promise<string[]>
  remember(book: Book, learnt: Partial<Pick<Lookup, 'looked_up_at' | 'no_copy_of' | 'no_copy_at' | 'failed_at'>>): Promise<void>
}

export interface Result { total: number; done: number; filled: number; failed: number; remaining: number }

/** A book not found, or a cover that would not come, is left alone this long. */
export const WAIT_MS = 30 * 24 * 60 * 60 * 1000
/** And one that failed, this long, so that a few of them cannot stand at the front of the queue every night. */
export const FAILED_WAIT_MS = 3 * 24 * 60 * 60 * 1000
export const MAX_LOOKUPS = 15
export const MAX_COPIES = 30
/** No book is looked up after the first, or copied after the second; the platform stops a function at 150 s. */
export const LOOKUP_MS = 60_000
export const RUN_MS = 90_000
/** This many in a row that could not be asked: the catalogue is down, so stop asking. */
const GIVE_UP_AFTER = 3

const since = (at: string | null | undefined, now: number) => at ? now - Date.parse(at) : Infinity

/** Books to look up and covers to copy, most wanted first. */
export function plan(books: Book[], lookups: Lookup[], now: number) {
  const known = new Map(lookups.map((lookup) => [lookup.book_id, lookup]))
  const learnt = (book: Book) => {
    const lookup = known.get(book.id)
    return lookup?.title === book.title && lookup.author === book.author ? lookup : undefined
  }
  const ready = books.filter((book) => since(known.get(book.id)?.failed_at, now) > FAILED_WAIT_MS)
  const lookUps = ready
    .filter((book) => Object.values(missingFrom(book)).some(Boolean) && since(learnt(book)?.looked_up_at, now) > WAIT_MS)
    // A book with no cover first: that is what is seen.
    .sort((a, b) => Number(isBlank(b.cover_url)) - Number(isBlank(a.cover_url)))
  const copies = ready.filter((book) => !book.cover_path && coverSource(book.cover_url)
    && !(known.get(book.id)?.no_copy_of === book.cover_url && since(known.get(book.id)?.no_copy_at, now) <= WAIT_MS))
  return { lookUps, copies }
}

export async function run(
  books: Book[],
  lookups: Lookup[],
  { store, get, now = Date.now, newId = () => crypto.randomUUID(), progress }: {
    store: Store
    get: Get
    now?: () => number
    newId?: () => string
    progress?: (counts: Omit<Result, 'remaining'>) => Promise<void>
  },
): Promise<Result> {
  const startedAt = now()
  const due = plan(books, lookups, startedAt)
  const lookUps = due.lookUps.slice(0, MAX_LOOKUPS)
  const copies = due.copies.slice(0, MAX_COPIES)

  /** Uploads a cover, fills the book in, and takes the upload back if the book did not want it after all. */
  const save = async (book: Book, facts: Facts, cover: Cover | null) => {
    const path = cover && `${newId()}.${cover.ext}`
    if (cover && path) await store.upload(path, cover)
    // An error here may hide a write that did land, so the file is left: the clean-up knows by the books which are used.
    const filled = await store.fill(book, { ...facts, ...(path && { cover_path: path }) })
    if (path && !filled.includes('cover') && !filled.includes('copy')) await store.remove(path)
    return filled.length > 0
  }

  // An edition match depends on the existing cover, ISBN and fields needed.
  const answers = new Map<string, ReturnType<typeof lookUp>>()
  const lookUpOne = async (book: Book) => {
    const wants = missingFrom(book)
    const key = JSON.stringify([book.title, book.author, book.isbn, book.cover_url, wants])
    if (!answers.has(key)) answers.set(key, lookUp(book, get))
    const found = await answers.get(key)
    // An address with no picture behind it is no cover.
    let cover: Cover | null = null
    let coverFailed: unknown
    try {
      if (wants.cover && found?.cover) cover = await fetchCover(found.cover, get)
    } catch (error) {
      // The rest of what was found is still good.
      coverFailed = error
    }
    const facts: Facts = {
      ...(cover && { cover_url: found?.cover }),
      ...(wants.pages && found?.pages && { page_count: found.pages }),
      ...(wants.isbn && found?.isbn && { isbn: found.isbn }),
      ...(wants.description && found?.description && { description: found.description }),
    }
    const filled = Object.keys(facts).length > 0 && await save(book, facts, cover)
    if (coverFailed) throw coverFailed
    await store.remember(book, { looked_up_at: new Date(now()).toISOString() })
    return filled
  }

  const copyOne = async (book: Book) => {
    const cover = await fetchCover(book.cover_url!, get)
    if (cover) return save(book, { copy_of: book.cover_url! }, cover)
    await store.remember(book, { no_copy_of: book.cover_url, no_copy_at: new Date(now()).toISOString() })
    return false
  }

  const result: Result = { total: lookUps.length + copies.length, done: 0, filled: 0, failed: 0, remaining: 0 }
  const report = () => progress?.({ total: result.total, done: result.done, filled: result.filled, failed: result.failed })
  await report()
  for (const [queue, work, until] of [[lookUps, lookUpOne, LOOKUP_MS], [copies, copyOne, RUN_MS]] as const) {
    let inARow = 0
    for (const book of queue) {
      if (now() - startedAt > until) break
      try {
        if (await work(book)) result.filled++
        inARow = 0
      } catch (error) {
        result.failed++
        if (error instanceof Stop) break
        await store.remember(book, { failed_at: new Date(now()).toISOString() }).catch(() => {})
        if (!(error instanceof Unavailable)) console.error('books-nightly-fill: a book was not saved:', error instanceof Error ? error.message : error)
        // The other queue may still go: the pictures come from other machines than the catalogue.
        if (++inARow >= GIVE_UP_AFTER) break
      } finally {
        result.done++
        await report()
      }
    }
  }
  result.remaining = due.lookUps.length + due.copies.length - (result.done - result.failed)
  return result
}

/** Of the files in the bucket, those no book names. Never one from the last day, which a run may still be writing. */
export const unused = (files: { name: string; created_at: string | null }[], named: Set<string>, now: number) =>
  files.filter(({ name, created_at }) => !named.has(name) && since(created_at, now) > 24 * 60 * 60 * 1000 && created_at).map(({ name }) => name)
