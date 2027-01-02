import { describe, expect, it } from 'vitest';
import type { BookRow } from './books';
import { buildYearInBooks, daysToRead, yearsOfBooks } from './year-in-books';

let id = 1;
const book = (fields: Partial<BookRow>): BookRow => ({
  id: String(id++), title: `Book ${id}`, author: 'Ann Example', cover_url: null, cover_path: null, description: null, link: null,
  category: 'completed', genre: null, isbn: null, page_count: null, current_page: null, started_on: null, finished_on: null,
  rating: null, takeaway: null, created_at: '2026-01-01T00:00:00Z', ...fields,
});

describe('year in books', () => {
  it('counts a book in the year it was finished, and none without a date or not finished', () => {
    const books = [
      book({ started_on: '2026-12-20', finished_on: '2027-01-02' }),
      book({ finished_on: '2026-12-31' }),
      book({}),
      book({ category: 'reading', finished_on: '2027-01-05' }),
    ];
    expect(yearsOfBooks(books)).toEqual([2027, 2026]);
    expect(buildYearInBooks(books, 2027).books).toHaveLength(1);
  });

  it('adds pages, and says how many books have none', () => {
    const year = buildYearInBooks([
      book({ finished_on: '2027-01-10', page_count: 300 }),
      book({ finished_on: '2027-01-20', page_count: 150 }),
      book({ finished_on: '2027-03-01' }),
    ], 2027);
    expect(year).toMatchObject({ pages: 450, withoutPages: 1 });
    expect(year.months[0]).toEqual({ books: 2, pages: 450 });
    expect(year.months[2]).toEqual({ books: 1, pages: 0 });
  });

  it('ranks subjects, with an unfiled book as Uncategorized', () => {
    const year = buildYearInBooks([
      book({ finished_on: '2027-01-10', genre: 'Fiction' }), book({ finished_on: '2027-02-10', genre: 'Fiction' }), book({ finished_on: '2027-02-11' }),
    ], 2027);
    expect(year.subjects).toEqual([{ name: 'Fiction', books: 2 }, { name: 'Uncategorized', books: 1 }]);
  });

  it('takes the pace from books with both dates, both days counted', () => {
    const year = buildYearInBooks([
      book({ started_on: '2027-01-01', finished_on: '2027-01-01', page_count: 50 }),
      book({ started_on: '2027-03-27', finished_on: '2027-04-05', page_count: 270 }),
      book({ started_on: '2027-05-01', finished_on: '2027-05-04' }),
      book({ finished_on: '2027-06-01', page_count: 900 }),
    ], 2027);
    // Lengths 1, 10 and 4. Pages a day: 320 over 11 days.
    expect(year).toMatchObject({ typicalDays: 4, pagesADay: 29 });
    expect(daysToRead({ started_on: '2027-02-02', finished_on: '2027-02-01' })).toBeNull();
  });

  it('has no pace without dates', () => {
    expect(buildYearInBooks([book({ finished_on: '2027-01-10', page_count: 300 })], 2027)).toMatchObject({ typicalDays: null, pagesADay: null });
  });
});
