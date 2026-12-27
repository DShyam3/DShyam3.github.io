import { describe, expect, it } from 'vitest';
import { bookFormErrors } from './book-form';
import { pageError, readingDates, readPercent } from './progress';

describe('how much is read', () => {
  it.each([
    [0, 300, 0], [150, 300, 50], [299, 300, 99], [300, 300, 100],
    [null, 300, null], [150, null, null],
  ])('page %s of %s is %s', (current_page, page_count, percent) => expect(readPercent({ current_page, page_count })).toBe(percent));
});

describe('when it was read', () => {
  const dates = (category: string, started_on: string | null, finished_on: string | null) => readingDates({ category, started_on, finished_on });
  it('says only what is known', () => {
    expect(dates('completed', null, null)).toBeNull();
    expect(dates('completed', '2026-03-01', null)).toBe('Started 1 Mar 2026');
    expect(dates('completed', null, '2026-03-09')).toBe('Finished 9 Mar 2026');
    expect(dates('completed', '2026-03-01', '2026-03-09')).toBe('1 Mar 2026 to 9 Mar 2026');
    expect(dates('reading', '2026-03-01', '2025-01-01')).toBe('Started 1 Mar 2026');
    expect(dates('future', '2026-03-01', '2026-03-09')).toBeNull();
  });
});

describe('what may be typed', () => {
  it('takes a page inside the book', () => {
    expect(pageError('0', 300)).toBeNull();
    expect(pageError('300', 300)).toBeNull();
    expect(pageError('301', 300)).toContain('300 pages');
    expect(pageError('301', null)).toBeNull();
    for (const typed of ['', '-1', '1.5', 'ten', '99999']) expect(pageError(typed, null)).not.toBeNull();
  });
  const wrong = (values: Record<string, string>) => bookFormErrors(values, '2026-03-10');
  it('leaves empty facts and dates alone', () => {
    expect(wrong({ category: 'completed', isbn: '', page_count: '', started_on: '', finished_on: '' })).toBeNull();
    expect(wrong({ category: 'completed', page_count: '300', started_on: '2026-03-01', finished_on: '2026-03-01' })).toBeNull();
  });
  it('names the field that is wrong', () => {
    expect(wrong({ isbn: '9780306406158' })).toHaveProperty('isbn');
    for (const pages of ['0', '1.5', '300.0', '1e3', 'many']) expect(wrong({ page_count: pages })).toHaveProperty('page_count');
    expect(wrong({ category: 'reading', page_count: '300', current_page: '301' })).toHaveProperty('current_page');
    expect(wrong({ category: 'completed', page_count: '200', current_page: '212' })).toEqual({ page_count: 'You were on page 212' });
    expect(wrong({ category: 'completed', started_on: '2026-03-02', finished_on: '2026-03-01' })).toHaveProperty('finished_on');
    expect(wrong({ category: 'reading', started_on: '2026-03-11' })).toHaveProperty('started_on');
  });
  it('says what is wrong with a hidden field where it can be seen', () => {
    expect(wrong({ category: 'future', current_page: 'abc' })).toEqual({ category: 'Page now: Enter a page number' });
    expect(wrong({ category: 'reading', finished_on: '2026-03-11' })).toEqual({ category: 'Finished: That day has not come yet' });
  });
  it('takes a rating of 1 to 5 and a short takeaway, or neither', () => {
    expect(wrong({ category: 'completed', rating: 'none', takeaway: '' })).toBeNull();
    expect(wrong({ category: 'completed', rating: '5', takeaway: 'x'.repeat(500) })).toBeNull();
    for (const rating of ['0', '6', '4.5']) expect(wrong({ category: 'completed', rating })).toHaveProperty('rating');
    expect(wrong({ category: 'completed', takeaway: 'x'.repeat(501) })).toHaveProperty('takeaway');
    expect(wrong({ category: 'reading', rating: '4', takeaway: 'Kept from last time.' })).toBeNull();
    expect(wrong({ category: 'reading', takeaway: 'x'.repeat(501) })).toHaveProperty('category');
  });
  it('lets a book finished before be started again', () => {
    expect(wrong({ category: 'reading', started_on: '2026-03-02', finished_on: '2025-01-01' })).toBeNull();
  });
});
