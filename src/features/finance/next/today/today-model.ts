/** Dates, signs and list rules behind the Today page: no React, no clock. */
import type { RecurringBill } from '@/features/finance/finance-types';
import type { ComingUpRow } from '@/lib/finance/coming-up';
import { epochDay } from '@/lib/finance/dates';
import { tickRecurring } from '@/lib/finance/recurring-detection';
import { formatDayMonth } from '@/lib/format-date';
import { formatGBP } from '../../utils/calculations';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (iso: string): string => DAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? '';

/** Tue 22 Dec. */
export const dayLabel = (iso: string): string => `${weekday(iso).slice(0, 3)} ${formatDayMonth(iso)}`;

/** "today", "tomorrow", a weekday within the week, or 24 Dec beyond it. */
export const untilLabel = (iso: string, today: string): string => {
  const days = (epochDay(iso) ?? 0) - (epochDay(today) ?? 0);
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : days < 7 ? weekday(iso) : formatDayMonth(iso);
};

/** −£5.00, £0.00, and +£5.00 when `plus` is asked for. */
export const signedGBP = (amount: number, plus = false): string =>
  `${amount < 0 ? '−' : plus && amount > 0 ? '+' : ''}${formatGBP(Math.abs(amount))}`;

/**
 * True when ticking this bill today would settle this very row. A tick covers
 * the period today falls in, so next month's date cannot be ticked yet, and on
 * a bill already ticked the same button would untick it.
 */
export const canTick = (bill: RecurringBill | undefined, date: string, today: string): boolean => {
  if (!bill || bill.isPaid) return false;
  if (bill.frequency === 'weekly') return date <= today;
  return tickRecurring(bill, today).paidForDueDate === date;
};

const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

/**
 * The rows to draw, late first and then by date. A row ticked on this visit
 * leaves the forecast, so it is put back, marked paid, for the tick to be
 * undone; while the forecast still lists it, the forecast is right.
 */
export const withTicked = (
  rows: readonly ComingUpRow[],
  ticked: readonly ComingUpRow[],
): (ComingUpRow & { paid: boolean })[] => {
  const listed = new Set(rows.map(row => row.key));
  return [
    ...rows.map(row => ({ ...row, paid: false })),
    ...ticked.filter(row => !listed.has(row.key)).map(row => ({ ...row, leftAfter: null, paid: true })),
  ].sort((a, b) => Number(b.late) - Number(a.late) || compare(a.date, b.date)
    // The forecast's own order within a day, so ticking a row does not move it.
    || Number(b.kind === 'pay') - Number(a.kind === 'pay') || compare(a.label, b.label));
};
