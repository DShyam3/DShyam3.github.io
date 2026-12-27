import type { FormValues } from '@/collections/types';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';
import type { ArticleRow } from './articles';

export const STATUSES = [
  { key: 'unread', label: 'Unread' },
  { key: 'reading', label: 'Reading' },
  { key: 'finished', label: 'Finished' },
];

/** The line under a title: who wrote it, after its state while it is not yet finished. */
export function articleSubtitle({ status, author }: Pick<ArticleRow, 'status' | 'author'>): string | undefined {
  const state = status === 'finished' ? null : STATUSES.find((s) => s.key === status)?.label;
  return [state, author && `by ${author}`].filter(Boolean).join(' · ') || undefined;
}

/** "Finished 3 Dec 2026", or null: a day left behind by an article put back says nothing. */
export const finishedLabel = ({ status, finished_on }: Pick<ArticleRow, 'status' | 'finished_on'>): string | null =>
  status === 'finished' && finished_on ? `Finished ${formatDayMonth(finished_on, { withYear: true })}` : null;

export function readingFormErrors(values: FormValues, today = toISODate(new Date())): Record<string, string> | null {
  const day = values.finished_on ?? '';
  // A six-digit year, which some date boxes allow, would sort as the past.
  if (!day || (day <= today && day.length === 10)) return null;
  const wrong = 'That day has not come yet';
  // The day is hidden unless finished, but still saved, so it is said at the status.
  return values.status === 'finished' ? { finished_on: wrong } : { status: `Finished: ${wrong}` };
}
