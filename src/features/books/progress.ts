import { formatDayMonth } from '@/lib/format-date';
import type { BookRow } from './books';

/** How much is read, of 100, or null when a page is not known. Rounded down: 100 is the last page. */
export const readPercent = ({ current_page: page, page_count: pages }: Pick<BookRow, 'current_page' | 'page_count'>): number | null =>
  page === null || !pages ? null : Math.min(100, Math.floor((page / pages) * 100));

/** When it was read, from the dates there are: an old book has none, and says nothing. */
export function readingDates({ category, started_on, finished_on }: Pick<BookRow, 'category' | 'started_on' | 'finished_on'>): string | null {
  const day = (date: string) => formatDayMonth(date, { withYear: true });
  if (category !== 'reading' && category !== 'completed') return null;
  if (category === 'reading' || !finished_on) return started_on && `Started ${day(started_on)}`;
  return started_on ? `${day(started_on)} to ${day(finished_on)}` : `Finished ${day(finished_on)}`;
}

/** What is wrong with the page typed, or null. */
export function pageError(typed: string, pages: number | null): string | null {
  if (!/^\d{1,5}$/.test(typed.trim())) return 'Enter a page number';
  const page = Number(typed);
  if (pages && page > pages) return `This book has ${pages} pages`;
  return page > 30000 ? 'Enter a page number' : null;
}
