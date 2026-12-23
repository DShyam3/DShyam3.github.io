/** Dates, signs and list rules behind the Today page: no React, no clock. */
import type { RecurringBill } from '@/features/finance/finance-types';
import { epochDay } from '@/lib/finance/dates';
import { tickRecurring } from '@/lib/finance/recurring-detection';
import { formatDayMonth } from '@/lib/format-date';
import { formatGBP } from '../../utils/calculations';
import { moneyTicks } from '../income/overview-model';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (iso: string): string => DAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? '';

/** Tue 22 Dec. Given today, a day in another year says which. */
export const dayLabel = (iso: string, today = iso): string =>
  `${weekday(iso).slice(0, 3)} ${formatDayMonth(iso, { withYear: iso.slice(0, 4) !== today.slice(0, 4) })}`;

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

/** Round steps covering every value and zero, lowest first; below zero where a month overspent. */
export const keptTicks = (values: readonly number[]): number[] => {
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const step = moneyTicks(Math.max(high, -low))[1];
  if (!step) return [];
  const ticks: number[] = [];
  for (let i = Math.floor(low / step); i <= Math.ceil(high / step); i++) ticks.push(Math.round(i * step * 100) / 100);
  return ticks;
};
