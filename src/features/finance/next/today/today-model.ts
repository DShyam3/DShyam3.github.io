/** Dates, signs and list rules behind the Today page: no React, no clock. */
import type { RecurringBill } from '@/features/finance/finance-types';
import type { MonthBudget } from '@/lib/finance/budget-carry';
import { addPounds } from '@/lib/finance/budget-plan';
import type { cardLimits } from '@/lib/finance/credit-health';
import type { BalanceForecast } from '@/lib/finance/balance-forecast';
import { epochDay, isoOfEpochDay } from '@/lib/finance/dates';
import { tickRecurring } from '@/lib/finance/recurring-detection';
import { formatDayMonth } from '@/lib/format-date';
import { formatGBP } from '../../utils/calculations';
import { moneyTicks } from '../income/overview-model';
import { glance } from '../spending/budgets-model';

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

/**
 * What is left of the month's budget and of the cards' limits, as Budgets and
 * Your credit word it. One with nothing to measure against is left out.
 */
export function limitRows(budget: (MonthBudget & { spent: number }) | null, { use, missing }: ReturnType<typeof cardLimits>) {
  const row = (key: 'budget' | 'cards', used: number, of: number, note: string) => {
    const left = addPounds(of, -used);
    // Last month's overspending can use up the whole budget, and "of £0" would not say what went.
    return { key, used, of, over: left < 0, left: `${glance(left)} ${left < 0 ? 'over' : 'left'}`, detail: of > 0 ? `of ${glance(of)}` : `${glance(used)} spent`, note };
  };
  return [
    ...(budget && budget.amount > 0 ? [row('budget', budget.spent, budget.total, '')] : []),
    ...(use ? [row('cards', use.owed, use.limit, missing.length > 0 ? `on ${use.cards.length} of ${use.cards.length + missing.length} cards` : '')] : []),
  ];
}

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

export interface ComingBill { billId: string; name: string; amount: number; date: string; late: boolean }

/** The next pay, and the bills late or due within `days`, today counted, whichever account pays them. Oldest first. */
export function comingMoney(forecast: BalanceForecast, today: string, days = 7): { pay: { date: string; amount: number } | null; bills: ComingBill[] } {
  const last = isoOfEpochDay(epochDay(today)! + days - 1);
  const pay = forecast.events.find(event => event.kind === 'pay');
  const due = [
    ...forecast.events.flatMap(event => (event.kind === 'bill' && event.billId ? [{ billId: event.billId, name: event.label, amount: event.amount, date: event.date }] : [])),
    ...forecast.excluded.flatMap(bill => (bill.date >= today ? [{ billId: bill.billId, name: bill.name, amount: bill.amount, date: bill.date }] : [])),
  ].filter(bill => bill.date <= last);
  return {
    pay: pay ? { date: pay.date, amount: pay.amount } : null,
    bills: [
      ...forecast.overdue.map(({ billId, name, amount, date }) => ({ billId, name, amount, date, late: true })),
      ...due.map(bill => ({ ...bill, late: false })),
    ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name))),
  };
}
