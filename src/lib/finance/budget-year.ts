/** Costs that come round every few weeks, such as a haircut, and a budget seen over its whole year. */

import { categoryName, countsUnder, type Budgets } from './budget-carry';
import { epochDay, isoOfEpochDay } from './dates';

const pence = (n: number): number => Math.round(n * 100);

/** A year counts as 52 weeks, so every 52 weeks is once a year and every 13 is four times. No `everyWeeks` is every month. */
export const costAMonth = (each: number, everyWeeks?: number): number => (everyWeeks ? (each * 52) / everyWeeks / 12 : each);
/** Back from what is stored, the cost a month, to what it costs each time. */
export const costEachTime = (aMonth: number, everyWeeks?: number): number => (everyWeeks ? pence((aMonth * 12 * everyWeeks) / 52) / 100 : aMonth);
export const costAYear = (aMonth: number): number => pence(aMonth * 12) / 100;

export interface YearOfBudget {
  /** Every month's budget. A month before the first budget counts at that one, as it does month by month. */
  amount: number;
  spent: number;
  left: number;
  months: { month: string; limit: number; spent: number }[];
}

export function budgetYear(budgets: Pick<Budgets, 'of' | 'spent'>, id: string, year: string): YearOfBudget {
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    return { month, limit: budgets.of(id, month).amount, spent: budgets.spent(id, month) };
  });
  const [amount, spent] = [months.reduce((sum, m) => sum + pence(m.limit), 0), months.reduce((sum, m) => sum + pence(m.spent), 0)];
  return { amount: amount / 100, spent: spent / 100, left: (amount - spent) / 100, months };
}

export interface SoFar {
  /** Payments filed under the name this year, and what they came to. */
  times: number;
  spent: number;
  /** About when it is due again, going by the last one in any year. Null when there is none. */
  next: string | null;
}

/** What has been paid towards a line, by the name its payments are filed under. */
export function lineSoFar(
  name: string,
  everyWeeks: number | undefined,
  ledger: readonly { date: string; amount: number; category?: string | null }[],
  today: string,
): SoFar {
  let [times, spent, last] = [0, 0, ''];
  for (const tx of ledger) {
    const day = tx.date.slice(0, 10);
    if (tx.amount <= 0 || day > today || categoryName(countsUnder(tx.category)) !== categoryName(name)) continue;
    if (day > last) last = day;
    if (day.slice(0, 4) === today.slice(0, 4)) { times += 1; spent += pence(tx.amount); }
  }
  const from = epochDay(last);
  return { times, spent: spent / 100, next: everyWeeks && from !== undefined ? isoOfEpochDay(from + everyWeeks * 7) : null };
}
