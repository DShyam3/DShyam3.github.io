import type { FormValues } from '@/collections/types';
import { toISODate } from '@/lib/finance/dates';
import { isPageCount } from './book-metadata';
import { toIsbn13 } from './isbn';
import { pageError } from './progress';

/** What is wrong with a book's facts as typed, by field, or null. */
export function bookFormErrors(values: FormValues, today = toISODate(new Date())): Record<string, string> | null {
  const typed = (name: string) => values[name]?.trim() ?? '';
  const status = typed('category');
  const errors: Record<string, string> = {};
  if (typed('isbn') && !toIsbn13(typed('isbn'))) errors.isbn = 'Enter the 10 or 13 digits of the ISBN';

  const pages = typed('page_count');
  if (pages && !isPageCount(Number(pages))) errors.page_count = 'Enter a whole number of pages';
  const page = typed('current_page');
  const wrongPage = page && !errors.page_count && pageError(page, Number(pages) || null);
  // The page is asked for only while reading. Hidden, it still has to fit.
  if (wrongPage && status === 'reading') errors.current_page = wrongPage;
  else if (wrongPage) errors.page_count = `You were on page ${page}`;

  // Not checked for a book being read: it may have been finished once before.
  if (status === 'completed' && typed('started_on') && typed('finished_on') && typed('finished_on') < typed('started_on')) {
    errors.finished_on = 'This is before the day it was started';
  }
  for (const name of ['started_on', 'finished_on']) if (typed(name) > today) errors[name] = 'That day has not come yet';
  return Object.keys(errors).length ? errors : null;
}
