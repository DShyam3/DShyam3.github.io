import { recordExternalClientUsage } from '@/integrations/supabase/api-usage-fetch';
import type { FormValues } from '@/collections/types';
import { toIsbn13 } from './isbn';

/** Public catalogue metadata, shared by interactive lookup and the backfill. */
export interface BookMetadataResult {
  id: string;
  source?: 'google' | 'openlibrary';
  workKey?: string;
  /** Of the edition found, as thirteen digits. */
  isbn?: string;
  saleInfo?: { buyLink?: string };
  volumeInfo: {
    title: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    description?: string;
    pageCount?: number;
    industryIdentifiers?: { type: string; identifier: string }[];
    categories?: string[];
    averageRating?: number;
    imageLinks?: { smallThumbnail: string; thumbnail: string };
    previewLink?: string;
    infoLink?: string;
    canonicalVolumeLink?: string;
  };
}

export function bookshopLinks(title: string, author: string) {
  const query = encodeURIComponent(`${title.trim()} ${author.trim()}`.trim());
  return {
    amazon: `https://www.amazon.co.uk/s?k=${query}&i=stripbooks`,
    waterstones: `https://www.waterstones.com/books/search/term/${query}`,
  };
}

let googleRetryAt = 0;

async function catalogueJson(url: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(15000);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const parsed = (() => {
    try {
      const u = new URL(url);
      const provider = u.hostname.includes('openlibrary') ? 'open_library' : 'google_books';
      const endpoint = u.pathname.replace(/^\/+|\/+$/g, '').replace(/OL\d+[AWM]/g, ':id').replace(/\d{13}/, ':isbn') || 'search';
      return { provider, endpoint };
    } catch {
      return { provider: 'open_library', endpoint: 'search' };
    }
  })();
  try {
    const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    if (parsed.provider === 'google_books' && response.status === 429) {
      // A new keystroke starts a fresh search. Let Open Library handle the rest of the burst.
      const retry = response.headers.get('Retry-After')?.trim() ?? '';
      const now = Date.now();
      const until = /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry);
      googleRetryAt = Math.max(googleRetryAt, Number.isFinite(until) && until > now ? until : now + 60_000);
    }
    recordExternalClientUsage(parsed.provider, parsed.endpoint, response.status, elapsed);
    if (!response.ok) throw new Error(`Catalogue request failed (${response.status})`);
    return response.json();
  } catch (err) {
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    if (!signal?.aborted && !(err instanceof Error && err.message.startsWith('Catalogue request failed'))) {
      recordExternalClientUsage(parsed.provider, parsed.endpoint, null, elapsed);
    }
    throw err;
  }
}

const openLibraryCover = (id?: number) => Number.isSafeInteger(id) && id! > 0
  ? `https://covers.openlibrary.org/b/id/${id}-L.jpg?default=false` : undefined;

export async function searchOpenLibrary(query: string, signal?: AbortSignal): Promise<BookMetadataResult[]> {
  const params = new URLSearchParams({ q: query, limit: '10', lang: 'en', fields: 'key,title,author_name,cover_i,first_publish_year,number_of_pages_median' });
  const data = await catalogueJson(`https://openlibrary.org/search.json?${params}`, signal);
  if (!Array.isArray(data.docs)) return [];
  return data.docs.flatMap((doc: { key?: string; title?: string; author_name?: string[]; cover_i?: number; first_publish_year?: number; number_of_pages_median?: number }) => {
    if (!doc.title || !doc.key || !/^\/works\/OL\d+W$/.test(doc.key)) return [];
    const cover = openLibraryCover(doc.cover_i);
    return [{
      id: doc.key, source: 'openlibrary' as const, workKey: doc.key,
      volumeInfo: {
        title: doc.title,
        authors: Array.isArray(doc.author_name) ? doc.author_name : [],
        publishedDate: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        pageCount: doc.number_of_pages_median,
        infoLink: `https://openlibrary.org${doc.key}`,
        imageLinks: cover ? { thumbnail: cover, smallThumbnail: cover } : undefined,
      },
    }];
  });
}

async function searchGoogle(query: string, signal?: AbortSignal): Promise<BookMetadataResult[]> {
  const params = new URLSearchParams({ q: query, maxResults: '10', printType: 'all' });
  const data = await catalogueJson(`https://www.googleapis.com/books/v1/volumes?${params}`, signal);
  const items: BookMetadataResult[] = Array.isArray(data.items) ? data.items.filter((item: BookMetadataResult) => item.id && item.volumeInfo?.title) : [];
  return items.map((item) => ({
    ...item,
    source: 'google',
    isbn: toIsbn13(item.volumeInfo.industryIdentifiers?.find(({ type }) => type === 'ISBN_13')?.identifier ?? '') ?? undefined,
  }));
}

/** The one edition an ISBN names. Open Library first: it needs no key and has no daily limit. */
async function findByIsbn(isbn: string, signal?: AbortSignal): Promise<BookMetadataResult[]> {
  // The edition has its own title, cover and pages, but names its author only by a key; the work has the name.
  const [edition, works] = await Promise.allSettled([
    catalogueJson(`https://openlibrary.org/isbn/${isbn}.json`, signal),
    searchOpenLibrary(`isbn:${isbn}`, signal),
  ]);
  signal?.throwIfAborted();
  const copy = edition.status === 'fulfilled' ? edition.value : undefined;
  const work = works.status === 'fulfilled' ? works.value[0] : undefined;
  const title = copy?.title || work?.volumeInfo.title;
  let authors = work?.volumeInfo.authors ?? [];
  const authorKey = copy?.authors?.[0]?.key;
  let authorFailure: unknown;
  if (!authors.length && /^\/authors\/OL\d+A$/.test(authorKey)) {
    const author = await catalogueJson(`https://openlibrary.org${authorKey}.json`, signal).catch((error) => { authorFailure = error; });
    signal?.throwIfAborted();
    if (typeof author?.name === 'string') authors = [author.name];
  }
  const cover = openLibraryCover(copy?.covers?.[0]) ?? work?.volumeInfo.imageLinks?.thumbnail;
  const found: BookMetadataResult[] = title ? [{
    id: isbn, isbn, source: 'openlibrary', workKey: work?.workKey ?? copy?.works?.[0]?.key,
    volumeInfo: {
      ...work?.volumeInfo,
      title,
      authors,
      pageCount: copy?.number_of_pages ?? work?.volumeInfo.pageCount,
      imageLinks: cover ? { thumbnail: cover, smallThumbnail: cover } : undefined,
    },
  }] : [];
  if (found.length && authors.length) return found;
  // "Not there" and "could not ask" are different answers, and only the first may be given as no book.
  let failure: unknown = [works, edition].flatMap((ask) => ask.status === 'rejected' && !/\(404\)/.test(String(ask.reason)) ? [ask.reason] : [])[0];
  if (Date.now() < googleRetryAt) failure ??= new Error('Google Books is resting');
  try {
    const google = Date.now() < googleRetryAt ? [] : (await searchGoogle(`isbn:${isbn}`, signal)).filter((item) => item.isbn === isbn);
    if (google.length) return google.slice(0, 1);
  } catch (error) {
    signal?.throwIfAborted();
    failure ??= error;
  }
  if (failure && (!found.length || works.status === 'rejected')) throw failure;
  // It has an author, who could not be asked for: saved like this it would be by nobody.
  if (authorFailure) throw authorFailure;
  return found;
}

export async function searchBookMetadata(query: string, signal?: AbortSignal): Promise<BookMetadataResult[]> {
  const isbn = toIsbn13(query);
  if (isbn) return findByIsbn(isbn, signal);
  if (Date.now() < googleRetryAt) return searchOpenLibrary(query, signal);
  try {
    const items = await searchGoogle(query, signal);
    if (items.length) return items;
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  return searchOpenLibrary(query, signal);
}

/** The facts of the edition to save beside its title, leaving out what the catalogue does not know. */
export function editionFacts({ isbn, volumeInfo: { pageCount } }: BookMetadataResult): { isbn?: string; page_count?: string } {
  return {
    ...(isbn && { isbn }),
    ...(isPageCount(pageCount) && { page_count: String(pageCount) }),
  };
}

export async function completeBookMetadata(result: BookMetadataResult, signal?: AbortSignal): Promise<BookMetadataResult> {
  if (result.source !== 'openlibrary' || !result.workKey || !/^\/works\/OL\d+W$/.test(result.workKey)) return result;
  const work = await catalogueJson(`https://openlibrary.org${result.workKey}.json`, signal);
  const description = typeof work.description === 'string' ? work.description : work.description?.value;
  return { ...result, volumeInfo: { ...result.volumeInfo, description: typeof description === 'string' ? description : undefined } };
}

/** The blurb to save with a result. Open Library search results carry none, so read the work. */
export async function bookDescription(result: BookMetadataResult): Promise<string> {
  try {
    // Short: the book is not saved until this settles.
    return (await completeBookMetadata(result, AbortSignal.timeout(5000))).volumeInfo.description ?? '';
  } catch {
    return ''; // A missing blurb must not stop the book being added.
  }
}

/** One book per title and author, ignoring case, accents and punctuation. */
export const bookKey = (title: string, author: string) => {
  const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return `${normalize(title)}:${normalize(author)}`;
};

/** Matches the column's own check. Catalogues give 0 for "not known". */
export const isPageCount = (pages: unknown): pages is number => Number.isInteger(pages) && Number(pages) > 0 && Number(pages) <= 30000;

export const DUPLICATE_BOOK = 'This book is already in your library.';

type Held = { title: string; author: string; isbn?: string | null };

/** Whether the library has this title and author, or this very edition. */
export const isHeld = (book: Held, books: Held[]) => {
  const key = bookKey(book.title, book.author);
  return books.some((held) => (!!book.isbn && held.isbn === book.isbn) || bookKey(held.title, held.author) === key);
};

/** The form error for a book already in the library, or null. */
export const duplicateBookError = (values: FormValues, books: Held[]) =>
  isHeld({ title: values.title ?? '', author: values.author ?? '', isbn: toIsbn13(values.isbn ?? '') }, books) ? { title: DUPLICATE_BOOK } : null;

const normalized = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Conservative automatic matching; edition choice remains available in the editor. */
export function isConfidentBookMatch(title: string, author: string, result: BookMetadataResult): boolean {
  const requested = normalized(title);
  const candidateTitle = normalized(result.volumeInfo.title);
  for (const qualifier of ['workbook', 'study guide', 'summary', 'companion', 'social sectors']) {
    if (candidateTitle.includes(qualifier) && !requested.includes(qualifier)) return false;
  }
  const baseTitle = (value: string) => normalized(value.split(':')[0].replace(/\([^)]*\)/g, '')).replace(/^the /, '');
  if (baseTitle(title) !== baseTitle(result.volumeInfo.title)) return false;
  const authorWords = normalized(author).split(' ').filter((word) => word.length > 1);
  if (!authorWords.length || ['various', 'unknown', 'ad'].includes(normalized(author))) return false;
  return (result.volumeInfo.authors ?? []).some((candidate) => {
    const words = normalized(candidate).split(' ');
    return authorWords.every((word) => words.includes(word));
  });
}
