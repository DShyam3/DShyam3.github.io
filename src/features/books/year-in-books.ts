import { median } from '@/lib/median';
import type { BookRow } from './books';

/** The year in finished books. Only a book with a finish date can belong to a year. */

const DAY = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;

type Finished = BookRow & { finished_on: string };
const finished = (books: readonly BookRow[]) =>
  books.filter((book): book is Finished => book.category === 'completed' && !!book.finished_on);

/** Latest first. */
export const yearsOfBooks = (books: readonly BookRow[]): number[] =>
  [...new Set(finished(books).map((book) => Number(book.finished_on.slice(0, 4))))].sort((a, b) => b - a);

/** First day to last, both counted, or null where either is missing. */
export function daysToRead({ started_on: from, finished_on: to }: Pick<BookRow, 'started_on' | 'finished_on'>): number | null {
  return from && to && from <= to ? dayNumber(to) - dayNumber(from) + 1 : null;
}

export interface YearInBooks {
  /** Latest first. */
  books: BookRow[];
  pages: number;
  withoutPages: number;
  /** Books finished in each month, January first. */
  months: { books: number; pages: number }[];
  /** Most first. */
  subjects: { name: string; books: number }[];
  /** Middle number of days from start to finish. Null: no book has both dates. */
  typicalDays: number | null;
  /** Of the books with both dates and a page count. */
  pagesADay: number | null;
}

export function buildYearInBooks(all: readonly BookRow[], year: number): YearInBooks {
  const books = finished(all)
    .filter((book) => book.finished_on.startsWith(`${year}-`))
    .sort((a, b) => b.finished_on.localeCompare(a.finished_on) || a.title.localeCompare(b.title));
  const months = Array.from({ length: 12 }, () => ({ books: 0, pages: 0 }));
  const subjects = new Map<string, number>();
  const lengths: number[] = [];
  const timed = { pages: 0, days: 0 };
  for (const book of books) {
    const month = months[Number(book.finished_on.slice(5, 7)) - 1];
    month.books += 1;
    month.pages += book.page_count ?? 0;
    const subject = book.genre || 'Uncategorized';
    subjects.set(subject, (subjects.get(subject) ?? 0) + 1);
    const days = daysToRead(book);
    if (days === null) continue;
    lengths.push(days);
    if (!book.page_count) continue;
    timed.pages += book.page_count;
    timed.days += days;
  }
  return {
    books,
    pages: months.reduce((sum, month) => sum + month.pages, 0),
    withoutPages: books.filter((book) => !book.page_count).length,
    months,
    subjects: [...subjects].map(([name, count]) => ({ name, books: count })).sort((a, b) => b.books - a.books || a.name.localeCompare(b.name)),
    typicalDays: median(lengths),
    pagesADay: timed.days > 0 ? Math.round(timed.pages / timed.days) : null,
  };
}
