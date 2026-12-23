/** Words and small sums the Student loan page shows. Amounts come from `src/lib/finance/`; nothing here works one out. */

import { formatGBP, formatWholeGBP } from '@/features/finance/utils/calculations';
import type { Debt } from '@/features/finance/finance-types';
import { formatDayMonth } from '@/lib/format-date';
import {
  studentLoanReadingCheck,
  type BalanceReading,
  type StudentLoanDatedAmount,
  type StudentLoanRateCheck,
  type StudentLoanReadingCheck,
  type StudentLoanReadingChecked,
  type StudentLoanSimResult,
} from '@/lib/finance';
import { studentLoanBorrowedByYear } from '@/lib/finance/student-loan-summary';

export type SimulateFrom = (anchor: BalanceReading) => StudentLoanSimResult;

/** A typed number, or the fallback while the field is empty or half typed. */
export const numberOr = (s: string, fallback = 0): number => {
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : fallback;
};

const partsOf = (date: string) => date.split('-').map(Number);

/** April 2053. */
export const monthYear = (date: string): string => {
  const [y, m] = partsOf(date);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};

/** April. */
export const monthName = (date: string): string => {
  const [y, m] = partsOf(date);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long' });
};

export const taxYearLabel = (year: number): string => `${year}/${String(year + 1).slice(2)}`;

/** 6 or 4.15: a rate without trailing noughts. */
export const percent = (rate: number): string => `${Number(rate.toFixed(2))}%`;

/** Years ahead are estimates, so they are said to the nearest £100. */
export const roughly = (amount: number): string => formatWholeGBP(Math.round(amount / 100) * 100 + 0);

/** +£201 or −£96, in whatever the amount is formatted with. An amount that reads as nothing has no sign. */
export const signed = (amount: number, format: (n: number) => string = formatGBP): string => {
  const text = format(Math.abs(amount));
  return text === format(0) ? text : `${amount < 0 ? '−' : '+'}${text}`;
};

/** How the loan ends, as a lead-in and the month to stress. */
export const verdictOf = (r: StudentLoanSimResult): [string, string] =>
  r.outcome === 'written_off' ? ['Written off', monthYear(r.endDate)]
    : r.outcome === 'cleared' ? ['Cleared', monthYear(r.endDate)]
      : ['Still owed in', monthYear(r.months[r.months.length - 1]?.date ?? r.endDate)];

/** "26 years away", or nothing once the month is here or gone. */
export const awayFrom = (today: string, date: string): string | null => {
  const [ty, tm] = partsOf(today);
  const [y, m] = partsOf(date);
  const months = (y - ty) * 12 + m - tm;
  if (months <= 0) return null;
  return months >= 24 ? `${Math.floor(months / 12)} years away` : `${months} ${months === 1 ? 'month' : 'months'} away`;
};

export interface YearRow { tuition: string; maintenance: string }

/** Recorded borrowing as the simulator's one-row-per-year form, with a gap year left as a row of nothing. */
export const yearsFromDraws = (draws: NonNullable<Debt['draws']>): { courseStart: string; years: YearRow[] } | null => {
  const years = studentLoanBorrowedByYear(draws);
  if (years.length === 0) return null;
  const first = years[0].year;
  return {
    courseStart: `${first}-09-01`,
    years: Array.from({ length: years[years.length - 1].year - first + 1 }, (_, k) => {
      const row = years.find(y => y.year === first + k);
      return { tuition: String(row?.tuition ?? 0), maintenance: String(row?.other ?? 0) };
    }),
  };
};

/** "your last payslip deduction (£120.00)" / "your last 2 payslip deductions (£240.00)". */
const lastDeductions = (w: NonNullable<StudentLoanRateCheck['withoutLatest']>) =>
  `your last ${w.count === 1 ? 'payslip deduction' : `${w.count} payslip deductions`} (${formatGBP(w.amount)})`;

/** What would explain a gap, or what the check allowed for. */
const checkReasons = (c: StudentLoanReadingChecked): string[] => [
  c.withoutLatest ? `Matches if SLC hasn't received ${lastDeductions(c.withoutLatest)}.` : '',
  c.withoutTopUp ? `Matches if ${formatGBP(c.topUpAssumed)} of income-linked interest has not landed yet.`
    : c.verdict === 'matches' && c.topUpAssumed > 0 ? `Allows for ${formatGBP(c.topUpAssumed)} of income-linked interest.` : '',
].filter(Boolean);

/** For a balance typed but not yet saved: the rate it implies, and any late money that would explain a gap. */
export const impliedRateNote = (from: BalanceReading, c: StudentLoanReadingChecked): string =>
  [
    `SLC charged ${c.impliedRate.toFixed(2)}% a year since ${formatDayMonth(from.date)}; expected ${c.expectedRate.toFixed(2)}%.`,
    ...checkReasons(c),
  ].join(' ');

export interface PairCheck {
  from: BalanceReading;
  to: BalanceReading;
  check: Extract<StudentLoanReadingCheck, { status: 'checked' | 'too_close' }>;
  /** Shown under the pair: why it does not match, or what was allowed for. */
  notes: string[];
}

/** SLC's own balances two at a time, newest first, three pairs at most: did it charge the rate it should have? */
export const checkPairs = (
  readings: readonly BalanceReading[],
  payments: readonly StudentLoanDatedAmount[],
  adjustments: readonly StudentLoanDatedAmount[],
  simulateFrom: SimulateFrom,
): PairCheck[] => {
  const pairs: PairCheck[] = [];
  for (let i = readings.length - 1; i >= Math.max(1, readings.length - 3); i--) {
    const from = readings[i - 1];
    const to = readings[i];
    const check = studentLoanReadingCheck({ from, to, payments, adjustments, months: simulateFrom(from).months });
    if (check.status === 'too_close') pairs.push({ from, to, check, notes: [] });
    if (check.status === 'checked') {
      const over = check.verdict === 'higher' ? [`SLC's balance is ${formatGBP(check.gap)} higher than expected.`]
        : check.verdict === 'lower' ? [`SLC's balance is ${formatGBP(Math.abs(check.gap))} lower than expected.`] : [];
      pairs.push({ from, to, check, notes: [...over, ...checkReasons(check)] });
    }
  }
  return pairs;
};
