/**
 * What an emergency fund covers, in months of what the needs categories have
 * cost lately. A month's spend is passed in from `buildBudgets`, so it is the
 * figure the Budgets page shows.
 */

import { addMonths } from './dates';

/** The finished months the cost is taken from. */
const MONTHS_BACK = 3;

/** Records that begin after this day of a month miss its rent, so that month would look cheap. */
const BEGINS_BY = 7;

export interface NeedsCost {
  /** Pounds a month, to the penny. */
  amount: number;
  /** YYYY-MM, oldest first: the months the mean is of. */
  months: string[];
}

/**
 * The mean needs spend of the finished months before `today` that have a payment
 * of any kind in them. A month with none is not known to have cost nothing, so it
 * is left out, and so is the month the records begin in, unless they begin in its
 * first week. Null with no needs category, no such month, or nothing spent.
 */
export function monthlyNeedsCost(
  categories: readonly { id: string; group?: string }[],
  spent: (id: string, month: string) => number,
  payments: readonly { date: string }[],
  today: string,
): NeedsCost | null {
  const needs = categories.filter(category => category.group === 'needs');
  const first = payments.reduce((least, { date }) => (date < least ? date : least), today);
  const covered = new Set(payments.map(payment => payment.date.slice(0, 7)));
  if (Number(first.slice(8, 10)) > BEGINS_BY) covered.delete(first.slice(0, 7));
  const months = Array.from({ length: MONTHS_BACK }, (_, i) => addMonths(today, i - MONTHS_BACK)).filter(month => covered.has(month));
  if (needs.length === 0 || months.length === 0) return null;
  let pence = 0;
  for (const month of months) for (const { id } of needs) pence += Math.round(spent(id, month) * 100);
  const mean = Math.round(pence / months.length);
  return mean > 0 ? { amount: mean / 100, months } : null;
}

const tenths = (amount: number, cost: number): number => (Math.round(amount * 100) * 10) / Math.round(cost * 100);

/** Months the money lasts, down to one decimal, so never more than is there. `cost` is above nought. */
export const monthsCovered = (saved: number, cost: number): number => Math.floor(tenths(Math.max(0, saved), cost)) / 10;

/** Months a target comes to, to the nearest one decimal. `cost` is above nought. */
export const targetMonths = (target: number, cost: number): number => Math.round(tenths(Math.max(0, target), cost)) / 10;

/** The target that lasts `months` months, up to the next £10. */
export const targetFor = (months: number, cost: number): number => Math.ceil((months * Math.round(cost * 100)) / 1000) * 10;
