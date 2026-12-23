/** Pure arithmetic behind the Income overview: no React, no clock. */

import { localCalendarDay } from '@/lib/finance/dates';
import { grossSharePercent, type Payslip, type PayslipTotals } from '@/lib/finance/payslip';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `part` as a whole-number percentage of `whole`; null when there is no whole to measure against. */
export const percentOf = (part: number, whole: number): number | null =>
  whole > 0 && Number.isFinite(part) && Number.isFinite(whole) ? Math.round((part / whole) * 100) : null;

export interface MonthBar {
  label: string;
  kind: 'actual' | 'expected' | 'none';
  /** Take-home for the month: payslip net, or the expected figure. */
  value: number;
  /** Pay the payslip names as extra to salary (a bonus, overtime), actual months only. */
  extra: number;
}

/** Pay lines that are extra to salary, named on the payslip itself. */
const EXTRA_PAY = /bonus|commission|overtime|incentive|award|back ?pay|arrears/i;
const extraPayOf = (slips: readonly Payslip[]): number =>
  slips.reduce((sum, p) => sum + (p.lines ?? []).filter(l => l.kind === 'payment' && EXTRA_PAY.test(l.label)).reduce((s, l) => s + l.amount, 0), 0);

/**
 * Which tax month a date falls in, 0 (6 April to 5 May) to 11 (6 March to
 * 5 April), or -1 outside `taxYear`. Payroll counts months from the 6th, so
 * a payslip on 3 April belongs to the year's last month, not its first.
 */
export const taxMonthIndex = (iso: string, taxYear: number): number => {
  const d = localCalendarDay(iso);
  if (!d) return -1;
  const startKey = d.day >= 6 ? d.year * 12 + (d.month - 1) : d.year * 12 + (d.month - 2);
  const i = startKey - (taxYear * 12 + 3);
  return i >= 0 && i < 12 ? i : -1;
};

/**
 * The tax year in twelve tax months, labelled by the month each starts in. A
 * month with payslips is actual; a month still to come is expected; a month
 * already over with no payslip is missing, never filled in with an expected
 * figure. `today` is a local 'YYYY-MM-DD'.
 */
export const monthlyPay = (slips: readonly Payslip[], taxYear: number, expectedMonthly: number, today: string): MonthBar[] => {
  const byMonth = new Map<number, Payslip[]>();
  for (const p of slips) {
    const i = taxMonthIndex(p.payDate, taxYear);
    if (i >= 0) byMonth.set(i, [...(byMonth.get(i) ?? []), p]);
  }
  const todayIndex = taxMonthIndex(today, taxYear);
  const todayAfter = todayIndex < 0 && today > `${taxYear}-04-05`;
  return [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3].map((month, i) => {
    const label = MONTHS[month - 1];
    const here = byMonth.get(i);
    if (here) {
      return { label, kind: 'actual', value: here.reduce((s, p) => s + p.net, 0), extra: extraPayOf(here) };
    }
    const past = todayAfter || (todayIndex >= 0 && i < todayIndex);
    return expectedMonthly > 0 && !past
      ? { label, kind: 'expected', value: expectedMonthly, extra: 0 }
      : { label, kind: 'none', value: 0, extra: 0 };
  });
};

/** Bar height as a share of the tallest bar, 0 to 100. */
export const barHeights = (bars: readonly MonthBar[], max?: number): number[] => {
  const top = max ?? Math.max(0, ...bars.map(b => b.value));
  return bars.map(b => (top > 0 ? Math.min(100, Math.round((b.value / top) * 100)) : 0));
};

/**
 * Money axis for a bar chart: 0 up to the first round step at or above the
 * tallest bar, three or four steps of 1, 2, 2.5 or 5 times a power of ten.
 * Empty when nothing is above zero.
 */
export const moneyTicks = (top: number): number[] => {
  if (!(top > 0)) return [];
  const raw = top / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw) ?? 10 * pow;
  const ticks = [0];
  while (ticks[ticks.length - 1] < top) ticks.push(Math.round((ticks.length * step) * 100) / 100);
  return ticks;
};

/** £0, £800, £2k, £2.5k: short enough for an axis. */
export const axisMoney = (n: number): string =>
  n < 0 ? `−${axisMoney(-n)}` : n >= 1000 ? `£${Math.round(n / 100) / 10}k` : `£${Math.round(n)}`;

/** Whole percent for a share row; under half a percent reads as "<1%". */
export const sharePercent = (pct: number): string =>
  pct > 0 && pct < 0.5 ? '<1%' : `${Math.round(pct)}%`;

/** Refunds can take pay above gross. Only the bar width has a ceiling. */
export function payBar(amount: number, gross: number) {
  const share = grossSharePercent(amount, gross);
  return {
    pct: Math.min(100, Math.max(0, share ?? 0)),
    label: share === null ? undefined : `${share < 0 ? '−' : ''}${sharePercent(Math.abs(share))}`,
  };
}

export interface ShareRow {
  key: 'net' | 'tax' | 'ni' | 'pension' | 'loan' | 'other';
  label: string;
  amount: number;
  /** Bar width, 0 to 100. */
  pct: number;
  /** The true share of gross, as shown. */
  share?: string;
}

/** Where a tax year's gross went, from payslip totals. Empty when nothing was earned. */
export const payShare = (t: PayslipTotals): ShareRow[] => {
  if (!(t.gross > 0)) return [];
  const rows: [ShareRow['key'], string, number][] = [
    ['net', 'Take-home', t.net],
    ['tax', 'Income tax', t.incomeTax],
    ['ni', 'National Insurance', t.nationalInsurance],
    ['pension', 'Pension', t.pensionEmployee],
    ['loan', 'Student loan', t.studentLoan],
    ['other', 'Other deductions', t.otherDeductions],
  ];
  return rows.filter(([key, , amount]) => key !== 'other' || Math.abs(amount) >= 0.005).map(([key, label, amount]) => {
    const { pct, label: share } = payBar(amount, t.gross);
    return { key, label, amount, pct, share };
  });
};

/** Up to two initials of an employer name; empty name gives a dash. */
export const employerInitials = (name?: string): string => {
  const words = (name ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.length ? words.slice(0, 2).map(w => w[0].toUpperCase()).join('') : '–';
};

/** Why a payday moved, or null when it did not. */
export const paydayMoveNote = (adjusted: boolean, reason: 'weekend' | 'bank_holiday' | null): string | null => {
  if (!adjusted) return null;
  return reason === 'bank_holiday' ? 'moved for a bank holiday' : 'moved for the weekend';
};

/** "today", "tomorrow" or "in N days". */
export const daysUntilText = (days: number): string =>
  days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
