import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookDescription, bookshopLinks, completeBookMetadata, duplicateBookError, editionFacts, isConfidentBookMatch, searchBookMetadata, type BookMetadataResult } from './book-metadata';

const book = (title: string, author: string): BookMetadataResult => ({ id: 'example', volumeInfo: { title, authors: [author] } });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('safe automatic book matching', () => {
  it('accepts punctuation, accents and subtitles but rejects a different title or author', () => {
    expect(isConfidentBookMatch('The Prince', 'Niccolò Machiavelli', book('Prince: A new translation', 'Niccolo Machiavelli'))).toBe(true);
    expect(isConfidentBookMatch('The Prince', 'Niccolò Machiavelli', book('The Little Prince', 'Antoine de Saint-Exupéry'))).toBe(false);
    expect(isConfidentBookMatch('The Prince', 'Niccolò Machiavelli', book('The Prince', 'Someone Else'))).toBe(false);
  });
  it('does not choose a catalogue edition for unspecified authors', () => {
    expect(isConfidentBookMatch('Akbar and Birbal', 'Various', book('Akbar and Birbal', 'Various'))).toBe(false);
  });
  it('rejects a companion even when its title starts with the requested book', () => {
    expect(isConfidentBookMatch('Good to Great', 'Jim Collins', book('Good to Great: The Social Sectors', 'Jim Collins'))).toBe(false);
  });
  it('encodes user text in shop search links', () => {
    const links = bookshopLinks('Books & More?', 'A/B');
    expect(new URL(links.amazon).searchParams.get('k')).toBe('Books & More? A/B');
    expect(links.waterstones).toContain('Books%20%26%20More%3F%20A%2FB');
  });
});

describe('catalogue fallback', () => {
  it('uses Open Library after Google rate limiting and uses only reported cover IDs', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const { searchBookMetadata } = await import('./book-metadata');
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('', { status: 429 })).mockResolvedValueOnce(Response.json({ docs: [{ key: '/works/OL123W', title: 'The Prince', author_name: ['Machiavelli'], cover_i: 123 }] }));
    vi.stubGlobal('fetch', fetcher);
    const [result] = await searchBookMetadata('The Prince');
    expect(result.source).toBe('openlibrary');
    expect(result.volumeInfo.imageLinks?.thumbnail).toBe('https://covers.openlibrary.org/b/id/123-L.jpg?default=false');
    expect(fetcher.mock.calls[1][0]).toMatch(/^https:\/\/openlibrary.org\/search.json\?/);
    expect(new URL(fetcher.mock.calls[0][0]).searchParams.get('printType')).toBe('all');
    fetcher.mockResolvedValueOnce(Response.json({ docs: [] }));
    await searchBookMetadata('The Prince and');
    expect(fetcher.mock.calls[2][0]).toContain('openlibrary.org');
    vi.advanceTimersByTime(60_000);
    fetcher.mockResolvedValueOnce(Response.json({ items: [book('The Prince', 'Machiavelli')] }));
    expect((await searchBookMetadata('The Prince'))[0].source).toBe('google');
  });
  it.each(['120', 'Wed, 01 Jan 2020 00:02:00 GMT'])('respects Retry-After %s before trying Google again', async (retry) => {
    vi.useFakeTimers();
    vi.resetModules();
    const { searchBookMetadata } = await import('./book-metadata');
    vi.setSystemTime(new Date('2020-01-01'));
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': retry } }))
      .mockResolvedValueOnce(Response.json({ docs: [] }))
      .mockResolvedValueOnce(Response.json({ docs: [] }))
      .mockResolvedValueOnce(Response.json({ items: [book('The Prince', 'Machiavelli')] }));
    vi.stubGlobal('fetch', fetcher);
    await searchBookMetadata('The');
    vi.advanceTimersByTime(119_999);
    await searchBookMetadata('The Pr');
    vi.advanceTimersByTime(1);
    expect((await searchBookMetadata('The Prince'))[0].source).toBe('google');
    expect(fetcher.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
      'www.googleapis.com', 'openlibrary.org', 'openlibrary.org', 'www.googleapis.com',
    ]);
  });
  it('times out a stalled interactive search and falls back without cancelling the caller', async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((milliseconds) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), milliseconds);
      return controller.signal;
    });
    const controller = new AbortController();
    const fetcher = vi.fn()
      .mockImplementationOnce((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
      }))
      .mockResolvedValueOnce(Response.json({ docs: [{ key: '/works/OL123W', title: 'The Prince' }] }));
    vi.stubGlobal('fetch', fetcher);
    const search = searchBookMetadata('The Prince', controller.signal);
    await vi.advanceTimersByTimeAsync(14999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await search)[0].source).toBe('openlibrary');
    expect(controller.signal.aborted).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('does not start a fallback for an aborted search', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetcher = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    vi.stubGlobal('fetch', fetcher);
    await expect(searchBookMetadata('The Prince', controller.signal)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('fetches work descriptions only from a validated Open Library work ID', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ description: { value: 'A work description.' } }));
    vi.stubGlobal('fetch', fetcher);
    const result = { ...book('Title', 'Author'), source: 'openlibrary' as const, workKey: '/works/OL123W' };
    expect((await completeBookMetadata(result)).volumeInfo.description).toBe('A work description.');
    await completeBookMetadata({ ...result, workKey: '//evil.example/work' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('the blurb saved by quick add', () => {
  const result = { ...book('Title', 'Author'), source: 'openlibrary' as const, workKey: '/works/OL123W' };
  it('reads it from the Open Library work', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ description: 'A work description.' })));
    expect(await bookDescription(result)).toBe('A work description.');
  });
  it('is empty, without failing the add, when the work cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    expect(await bookDescription(result)).toBe('');
  });
});

describe('adding a book twice', () => {
  const books = [{ title: 'The Prince', author: 'Niccolò Machiavelli' }];
  it('names the reason, ignoring case, accents and punctuation', () => {
    expect(duplicateBookError({ title: ' the prince ', author: 'Niccolo Machiavelli!' }, books)).toEqual({ title: 'This book is already in your library.' });
  });
  it('allows the same title by someone else', () => {
    expect(duplicateBookError({ title: 'The Prince', author: 'Someone Else' }, books)).toBeNull();
  });
});

describe('a book by its ISBN', () => {
  const ISBN = '9780306406157';
  /** Answers each catalogue by host and path; anything not named fails. */
  const catalogues = (answers: Record<string, () => Response>) => {
    const fetcher = vi.fn(async (url: string) => {
      const { hostname, pathname } = new URL(url);
      const answer = answers[hostname === 'www.googleapis.com' ? 'google' : pathname.startsWith('/isbn/') ? 'edition' : pathname.startsWith('/authors/') ? 'author' : 'search'];
      if (!answer) throw new TypeError('offline');
      return answer();
    });
    vi.stubGlobal('fetch', fetcher);
    return fetcher;
  };
  const missing = () => new Response('', { status: 404 });
  const none = () => Response.json({ docs: [] });

  it('joins the edition to its author, and never asks Google', async () => {
    const fetcher = catalogues({
      edition: () => Response.json({ title: 'An Invented Book', covers: [55], number_of_pages: 212, works: [{ key: '/works/OL1W' }] }),
      search: () => Response.json({ docs: [{ key: '/works/OL1W', title: 'Invented', author_name: ['Ann Example'], cover_i: 9, number_of_pages_median: 300 }] }),
    });
    const [found, ...rest] = await searchBookMetadata('978-0-306-40615-7');
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ isbn: ISBN, workKey: '/works/OL1W', volumeInfo: { title: 'An Invented Book', authors: ['Ann Example'], pageCount: 212 } });
    expect(found.volumeInfo.imageLinks?.thumbnail).toContain('/55-L.jpg');
    expect(editionFacts(found)).toEqual({ isbn: ISBN, page_count: '212' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('asks Google when Open Library has no author, and takes only that very ISBN', async () => {
    const volume = (identifier: string) => ({ ...book('An Invented Book', 'Ann Example'), volumeInfo: { ...book('An Invented Book', 'Ann Example').volumeInfo, industryIdentifiers: [{ type: 'ISBN_13', identifier }] } });
    catalogues({ edition: missing, search: none, google: () => Response.json({ items: [volume('9780804429573'), volume(ISBN)] }) });
    expect((await searchBookMetadata(ISBN)).map((item) => [item.source, item.isbn])).toEqual([['google', ISBN]]);
  });
  it('tells "not in any catalogue" from "could not ask"', async () => {
    catalogues({ edition: missing, search: none, google: () => Response.json({}) });
    expect(await searchBookMetadata(ISBN)).toEqual([]);
    for (const answers of [{}, { edition: missing, search: none }, { search: none, google: () => Response.json({}) }]) {
      catalogues(answers);
      await expect(searchBookMetadata(ISBN)).rejects.toThrow('offline');
    }
  });
  it('never offers a book without its author because a source was down', async () => {
    const edition = () => Response.json({ title: 'An Invented Book', authors: [{ key: '/authors/OL2A' }] });
    catalogues({ edition, author: () => Response.json({ name: 'Ann Example' }) });
    expect((await searchBookMetadata(ISBN))[0].volumeInfo.authors).toEqual(['Ann Example']);
    catalogues({ edition });
    await expect(searchBookMetadata(ISBN)).rejects.toThrow('offline');
    catalogues({ edition, search: () => Response.json({ docs: [] }), google: () => Response.json({ items: [] }) });
    await expect(searchBookMetadata(ISBN)).rejects.toThrow('offline');
  });
  it('leaves out a page count the catalogue does not know', () => {
    expect(editionFacts({ ...book('A', 'B'), volumeInfo: { title: 'A', pageCount: 0 } })).toEqual({});
  });
  it('knows an edition already held under another spelling of its title', () => {
    const held = [{ title: 'Invented', author: 'A. Example', isbn: ISBN }];
    expect(duplicateBookError({ title: 'An Invented Book', author: 'Ann Example', isbn: '0-306-40615-2' }, held)).toHaveProperty('title');
    expect(duplicateBookError({ title: 'Another', author: 'Ann Example', isbn: '' }, [{ ...held[0], isbn: null }])).toBeNull();
  });
});
