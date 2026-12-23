/**
 * The sums the Student loan page shows beside the engine's own figures. Pure;
 * nothing here changes what `simulateStudentLoan` works out, only reads it.
 */

import { epochDay, toISODate } from './dates';
import { monthStart, parseISODate, pence, round2, type StudentLoanMonth, type StudentLoanSimResult } from './student-loan-assumptions';
import type { StudentLoanLedgerMonth } from './student-loan-ledger';
import { isBorrowing } from './student-loan-simulation';

export interface StudentLoanStep {
  /** `YYYY-MM-01`. */
  date: string;
  /** Owed after that month. At a write-off, the amount written off. */
  owed: number;
  /** Since the step before; 0 on the first. Refunds come off what was paid. */
  paid: number;
  borrowed: number;
  interest: number;
}

export interface StudentLoanSteps {
  steps: StudentLoanStep[];
  /** Everything paid after the first step's month, to the end. */
  leftToPay: number;
  /** Whole months from the first step to the last. */
  monthsLeft: number;
}

/** How much of a pound in that month is today's money, from the run's own real-terms balance. */
const deflator = (m: StudentLoanMonth): number => (m.balance > 0 ? m.balanceReal / m.balance : 1);

/**
 * What is owed at a few evenly spaced months from a date to the loan's end,
 * and what moved it between each. Interest is the balancing figure, so the
 * parts of a step add up exactly: `owed before + borrowed + interest - paid =
 * owed`, to the penny. That puts a landed income-linked top-up in it, and in
 * today's money inflation comes off it.
 */
export const studentLoanSteps = (
  result: StudentLoanSimResult,
  from: string,
  { count = 6, real = false }: { count?: number; real?: boolean } = {},
): StudentLoanSteps => {
  const { months } = result;
  const last = months.length - 1;
  if (last < 0) return { steps: [], leftToPay: 0, monthsLeft: 0 };

  const key = toISODate(monthStart(parseISODate(from)));
  // Outside the run, the nearest end of it.
  const found = months.findIndex(m => m.date >= key);
  const first = found < 0 ? last : found;
  const parts = Math.max(1, Math.min(count - 1, last - first));
  const at = Array.from({ length: last === first ? 1 : parts + 1 }, (_, j) => Math.round(first + ((last - first) * j) / parts));

  const owedAt = (i: number) =>
    i === last && result.outcome === 'written_off'
      ? (real ? result.writtenOffReal : result.writtenOff)
      : real ? months[i].balanceReal : months[i].balance;
  const paidBy = (i: number) => (real ? months[i].cumulativePaidReal : months[i].cumulativePaid);

  const steps = at.map((i, j): StudentLoanStep => {
    const owed = pence(owedAt(i));
    if (j === 0) return { date: months[i].date, owed, paid: 0, borrowed: 0, interest: 0 };
    const before = at[j - 1];
    const paid = pence(paidBy(i) - paidBy(before));
    const borrowed = pence(months.slice(before + 1, i + 1).reduce((sum, m) => sum + m.drawn * (real ? deflator(m) : 1), 0));
    return { date: months[i].date, owed, paid, borrowed, interest: pence(owed - pence(owedAt(before)) - borrowed + paid) };
  });

  return { steps, leftToPay: pence(paidBy(last) - paidBy(first)), monthsLeft: last - first };
};

/**
 * A step to the nearest £100, for years that are only estimates. Interest is
 * again what is left over, so the rounded lines still add up as they are read.
 */
export const roughStep = (before: number, step: StudentLoanStep) => {
  const near = (n: number) => Math.round(n / 100) * 100 + 0;
  const [start, borrowed, paid, owed] = [before, step.borrowed, step.paid, step.owed].map(near);
  return { start, borrowed, paid, owed, interest: owed - start - borrowed + paid + 0 };
};

/**
 * What a month did to what is owed. In the month of SLC's own balance only
 * what came after it counts, and that balance already holds the month's borrowing.
 */
export const studentLoanMonthChange = (m: Pick<StudentLoanLedgerMonth, 'anchored' | 'drawn' | 'owedChange'>): number =>
  m.anchored ? pence(m.owedChange - m.drawn) : m.owedChange;

export interface StudentLoanBorrowedYear {
  /** The academic year, August to July, by the year it starts in. */
  year: number;
  tuition: number;
  other: number;
  total: number;
}

/**
 * Recorded borrowing by academic year. A payment labelled tuition or fees is
 * tuition. Counts the same rows as `studentLoanBorrowed`, so the years add up
 * to its total.
 */
export const studentLoanBorrowedByYear = (
  draws: readonly { date: string; amount: number; label?: string; kind?: 'borrowing' | 'refund' | 'payment' }[],
): StudentLoanBorrowedYear[] => {
  const years = new Map<number, StudentLoanBorrowedYear>();
  for (const d of draws) {
    if (!isBorrowing(d) || !Number.isFinite(d.amount) || d.amount <= 0 || epochDay(d.date) === undefined) continue;
    const [y, m] = d.date.split('-').map(Number);
    const year = m >= 8 ? y : y - 1;
    const row = years.get(year) ?? { year, tuition: 0, other: 0, total: 0 };
    const part = /tuition|fee/i.test(d.label ?? '') ? 'tuition' : 'other';
    row[part] = round2(row[part] + d.amount);
    row.total = round2(row.total + d.amount);
    years.set(year, row);
  }
  return [...years.values()].sort((a, b) => a.year - b.year);
};
