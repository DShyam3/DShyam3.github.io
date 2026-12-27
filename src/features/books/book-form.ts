import type { FormValues } from '@/collections/types';
import { toISODate } from '@/lib/finance/dates';
import { isPageCount } from './book-metadata';
import { toIsbn13 } from './isbn';
import { pageError } from './progress';

/** What is asked for only at some statuses: a page while reading, a finish and a verdict once it is finished. */
export const READING_FIELDS = {
  current_page: { label: 'Page now', on: ['reading'] },
  started_on: { label: 'Started', on: ['reading', 'completed'] },
  finished_on: { label: 'Finished', on: ['completed'] },
  rating: { label: 'Rating', on: ['completed'] },
  takeaway: { label: 'Takeaway', on: ['completed'] },
};

export const TAKEAWAY_MAX = 500;

/** What is wrong with a book's facts as typed, by field, or null. */
export function bookFormErrors(values: FormValues, today = toISODate(new Date())): Record<string, string> | null {
  const typed = (name: string) => values[name]?.trim() ?? '';
  const status = typed('category');
  const errors: Record<string, string> = {};
  if (typed('isbn') && !toIsbn13(typed('isbn'))) errors.isbn = 'Enter the 10 or 13 digits of the ISBN';

  const pages = typed('page_count');
  if (pages && !(/^\d+$/.test(pages) && isPageCount(Number(pages)))) errors.page_count = 'Enter a whole number of pages';
  const rating = typed('rating');
  if (rating && !/^([1-5]|none)$/.test(rating)) errors.rating = 'Choose 1 to 5';
  // Counted as the database counts: by character, not by UTF-16 unit.
  if ([...typed('takeaway')].length > TAKEAWAY_MAX) errors.takeaway = `Keep it to ${TAKEAWAY_MAX} characters`;
  const page = typed('current_page');
  const wrongPage = page && !errors.page_count && pageError(page, Number(pages) || null);
  // The page is asked for only while reading. Hidden, it still has to fit.
  if (wrongPage && status !== 'reading' && !pageError(page, null)) errors.page_count = `You were on page ${page}`;
  else if (wrongPage) errors.current_page = wrongPage;

  // Not checked for a book being read: it may have been finished once before.
  if (status === 'completed' && typed('started_on') && typed('finished_on') && typed('finished_on') < typed('started_on')) {
    errors.finished_on = 'This is before the day it was started';
  }
  for (const name of ['started_on', 'finished_on']) if (typed(name) > today) errors[name] = 'That day has not come yet';

  // A field the status hides is still saved, so what is wrong with it is said at the status.
  for (const [name, { label, on }] of Object.entries(READING_FIELDS)) {
    if (!errors[name] || on.includes(status)) continue;
    errors.category = `${label}: ${errors[name]}`;
    delete errors[name];
  }
  return Object.keys(errors).length ? errors : null;
}
