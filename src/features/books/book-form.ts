import type { FormValues } from '@/collections/types';
import { isPageCount } from './book-metadata';
import { toIsbn13 } from './isbn';

/** What is wrong with a book's facts as typed, by field, or null. The table refuses the same. */
export function bookFormErrors(values: FormValues): Record<string, string> | null {
  const typed = (name: string) => values[name]?.trim() ?? '';
  const errors: Record<string, string> = {};
  if (typed('isbn') && !toIsbn13(typed('isbn'))) errors.isbn = 'Enter the 10 or 13 digits of the ISBN';
  if (typed('page_count') && !isPageCount(Number(typed('page_count')))) errors.page_count = 'Enter a whole number of pages';
  return Object.keys(errors).length ? errors : null;
}
