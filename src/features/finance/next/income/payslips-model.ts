import { localCalendarDay } from '@/lib/finance/dates';
import { calendarYearOf, sumPayslips, taxYearOf, type Payslip } from '@/lib/finance/payslip';
import type { ParsedPayslip } from '@/lib/finance/payslip-parse';
import { taxMonthIndex } from './overview-model';

export type Grouping = 'tax' | 'calendar' | 'employer';

export interface Summary {
  count: number;
  gross: number;
  net: number;
  /** Gross minus take-home: everything that came off, whatever it was called. */
  deductions: number;
  /** Income tax plus National Insurance. */
  taxAndNi: number;
  pension: number;
  studentLoan: number;
}

export interface PayslipGroup {
  key: string;
  title: string;
  /** Newest first. */
  slips: Payslip[];
  summary: Summary;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function summarise(slips: readonly Payslip[]): Summary {
  const t = sumPayslips(slips);
  return {
    count: t.count,
    gross: round2(t.gross),
    net: round2(t.net),
    deductions: round2(t.gross - t.net),
    taxAndNi: round2(t.incomeTax + t.nationalInsurance),
    pension: round2(t.pensionEmployee),
    studentLoan: round2(t.studentLoan),
  };
}

export const taxYearLabel = (year: number) => `${year}/${String(year + 1).slice(2)}`;

const NO_EMPLOYER = 'No employer';

function keyOf(p: Payslip, grouping: Grouping): { key: string; title: string } {
  if (grouping === 'employer') {
    const name = p.employer?.trim() || NO_EMPLOYER;
    return { key: name.toLowerCase(), title: name };
  }
  const year = grouping === 'tax' ? taxYearOf(p.payDate) : calendarYearOf(p.payDate);
  if (Number.isNaN(year)) return { key: 'unknown', title: 'Date unknown' };
  return { key: String(year), title: grouping === 'tax' ? taxYearLabel(year) : String(year) };
}

/** Groups ordered newest first, by their latest pay date; undated payslips sink to the end. */
export function groupPayslips(slips: readonly Payslip[], grouping: Grouping): PayslipGroup[] {
  const byKey = new Map<string, { title: string; slips: Payslip[] }>();
  for (const p of slips) {
    const { key, title } = keyOf(p, grouping);
    const group = byKey.get(key);
    if (group) group.slips.push(p);
    else byKey.set(key, { title, slips: [p] });
  }
  const newest = (g: { slips: Payslip[] }) => g.slips[0].payDate;
  return [...byKey.entries()]
    .map(([key, g]) => ({ key, title: g.title, slips: g.slips.sort((a, b) => b.payDate.localeCompare(a.payDate)) }))
    .sort((a, b) => (a.key === 'unknown' ? 1 : b.key === 'unknown' ? -1 : newest(b).localeCompare(newest(a))))
    .map(g => ({ ...g, summary: summarise(g.slips) }));
}

/** What the headline tiles cover: the newest group, or everything when grouping by employer. */
export function headlineScope(
  groups: readonly PayslipGroup[],
  grouping: Grouping,
): { summary: Summary; label: string } {
  if (grouping === 'employer') return { summary: summarise(groups.flatMap(g => g.slips)), label: 'all time' };
  const g = groups[0];
  if (!g) return { summary: summarise([]), label: grouping === 'tax' ? 'this tax year' : 'this year' };
  return { summary: g.summary, label: grouping === 'tax' ? `tax year ${g.title}` : `calendar year ${g.title}` };
}

export interface ExpectedMonthlyPay {
  gross: number;
  net: number;
  taxAndNi: number;
  pension: number;
  studentLoan: number;
}

export interface YearProjection {
  remainingMonths: number;
  gross: number;
  net: number;
  taxAndNi: number;
  pension: number;
  studentLoan: number;
}

/**
 * Full-year projection for the headline group when it is the current in-progress
 * tax or calendar year. Counts unpaid months from `today` through year-end using
 * the same month rule as Overview's monthly bar chart. Null for Employer, past
 * years, completed years, or when no salary is set.
 */
export function projectHeadlineYear(
  groups: readonly PayslipGroup[],
  grouping: Grouping,
  expectedMonthly: ExpectedMonthlyPay | null,
  today: string,
): YearProjection | null {
  if (grouping === 'employer' || !expectedMonthly || !(expectedMonthly.gross > 0)) return null;
  const g = groups[0];
  if (!g || g.key === 'unknown') return null;
  const d = localCalendarDay(today);
  if (!d) return null;

  const currentYear = grouping === 'tax' ? taxYearOf(today) : calendarYearOf(today);
  if (g.key !== String(currentYear)) return null;

  let todayIdx: number;
  const paidMonths = new Set<number>();
  if (grouping === 'tax') {
    todayIdx = taxMonthIndex(today, currentYear);
    if (todayIdx < 0) return null;
    for (const p of g.slips) {
      const idx = taxMonthIndex(p.payDate, currentYear);
      if (idx >= 0) paidMonths.add(idx);
    }
  } else {
    todayIdx = d.month - 1;
    for (const p of g.slips) {
      const pd = localCalendarDay(p.payDate);
      if (pd && pd.year === currentYear) paidMonths.add(pd.month - 1);
    }
  }

  let remainingMonths = 0;
  for (let i = todayIdx; i < 12; i += 1) {
    if (!paidMonths.has(i)) remainingMonths += 1;
  }
  if (remainingMonths <= 0) return null;

  return {
    remainingMonths,
    gross: round2(g.summary.gross + remainingMonths * expectedMonthly.gross),
    net: round2(g.summary.net + remainingMonths * expectedMonthly.net),
    taxAndNi: round2(g.summary.taxAndNi + remainingMonths * expectedMonthly.taxAndNi),
    pension: round2(g.summary.pension + remainingMonths * expectedMonthly.pension),
    studentLoan: round2(g.summary.studentLoan + remainingMonths * expectedMonthly.studentLoan),
  };
}

/** Student loan taken against owed, in words. Null when owed is not known. */
export function loanVerdict(taken: number, owed: number | null, format: (n: number) => string): string | null {
  if (owed === null) return null;
  const diff = round2(taken - owed);
  if (diff === 0) return 'matches';
  return diff > 0 ? `${format(diff)} more than owed` : `${format(-diff)} less`;
}

export interface LoanByEmployer { employer: string; count: number; total: number; perSlip: number; lastPaid: string }

/**
 * Student loan repaid through payslips, all of them: the total, since when,
 * and per employer how many payslips took it and how much each took on
 * average. Employers with the latest payslip first. Payslips with no loan
 * deduction are left out of every figure.
 */
export function studentLoanRepaid(slips: readonly Payslip[]): { total: number; count: number; since: string | null; rows: LoanByEmployer[] } {
  const taking = slips.filter(p => p.studentLoan > 0);
  const byEmployer = new Map<string, Payslip[]>();
  for (const p of taking) {
    const name = p.employer?.trim() || 'No employer';
    byEmployer.set(name, [...(byEmployer.get(name) ?? []), p]);
  }
  const rows = [...byEmployer].map(([employer, list]) => {
    const total = round2(list.reduce((n, p) => n + p.studentLoan, 0));
    return { employer, count: list.length, total, perSlip: round2(total / list.length), lastPaid: list.reduce((d, p) => (p.payDate > d ? p.payDate : d), '') };
  }).sort((a, b) => b.lastPaid.localeCompare(a.lastPaid) || a.employer.localeCompare(b.employer));
  return {
    total: round2(rows.reduce((n, r) => n + r.total, 0)),
    count: taking.length,
    since: taking.reduce<string | null>((d, p) => (d === null || p.payDate < d ? p.payDate : d), null),
    rows,
  };
}

/** Pay as a share of gross, 0 to 100, for the bars. */
export const shareOf = (amount: number, gross: number) =>
  gross > 0 ? Math.min(100, Math.max(0, (amount / gross) * 100)) : 0;

/** The figures a payslip form edits, in the order a payslip states them. */
export const PAYSLIP_MONEY = [
  { key: 'gross', label: 'Gross pay' },
  { key: 'incomeTax', label: 'Income tax' },
  { key: 'nationalInsurance', label: 'National Insurance' },
  { key: 'pensionEmployee', label: 'Your pension' },
  { key: 'studentLoan', label: 'Student loan' },
  { key: 'otherDeductions', label: 'Other' },
  { key: 'net', label: 'Take-home' },
  { key: 'pensionEmployer', label: 'Employer pension' },
] as const;

export type PayslipMoneyKey = (typeof PAYSLIP_MONEY)[number]['key'];
/** Every field as typed, because a half-typed number is not a number. */
export type PayslipDraft = Record<'payDate' | 'employer' | PayslipMoneyKey, string>;
export type PayslipDraftErrors = Partial<Record<keyof PayslipDraft, string>>;

/** Blank for a new payslip; a stored one's figures, with zero left blank. */
export const draftOf = (p: Payslip | null, today: string): PayslipDraft => {
  const money = Object.fromEntries(
    PAYSLIP_MONEY.map(({ key }) => [key, p && p[key] !== 0 ? String(p[key]) : '']),
  ) as Record<PayslipMoneyKey, string>;
  return { payDate: p?.payDate ?? today, employer: p?.employer ?? '', ...money };
};

/**
 * Blank is zero; commas, a pound sign and a minus are allowed. Undefined when
 * it is not a sum of money. Decimals are kept as typed: an older form stored
 * whatever parseFloat read, and editing must not refuse its own value.
 */
export const parseMoney = (raw: string): number | undefined => {
  const v = raw.replace(/[£,\s]/g, '');
  if (v === '') return 0;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(v)) return undefined;
  return Number(v);
};

/** The database allows a refund or adjustment to run negative everywhere except these. */
const NEVER_NEGATIVE: ReadonlySet<PayslipMoneyKey> = new Set(['gross', 'pensionEmployee', 'pensionEmployer']);
/** A refund or correction can make this figure negative. */
export const canBeNegative = (key: PayslipMoneyKey): boolean => !NEVER_NEGATIVE.has(key);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The payslip a draft describes, or what stops it saving. Fields the form does
 * not show (id, archived PDF, notes, line items) come from `base`.
 */
export const payslipFromDraft = (
  d: PayslipDraft,
  base: Pick<Payslip, 'id' | 'storagePath' | 'notes' | 'lines'>,
): { payslip: Payslip; errors?: undefined } | { payslip?: undefined; errors: PayslipDraftErrors } => {
  const errors: PayslipDraftErrors = {};
  if (!ISO_DATE.test(d.payDate) || Number.isNaN(Date.parse(d.payDate))) errors.payDate = 'Pick the day you were paid';
  const money = {} as Record<PayslipMoneyKey, number>;
  for (const { key } of PAYSLIP_MONEY) {
    const n = parseMoney(d[key]);
    if (n === undefined) errors[key] = 'Type an amount, like 1,234.56';
    else if (n < 0 && NEVER_NEGATIVE.has(key)) errors[key] = 'Cannot be below zero';
    else money[key] = n;
  }
  if (!errors.gross && !errors.net && money.gross === 0 && money.net === 0) errors.gross = 'Type the gross pay or the take-home';
  if (Object.keys(errors).length > 0) return { errors };
  return {
    payslip: {
      ...base,
      payDate: d.payDate,
      employer: d.employer.trim() || undefined,
      ...money,
    },
  };
};

/** What a document read offers the form: the PDF's figures, its date and employer (or the filename's). */
export type PayslipRead = Partial<Pick<ParsedPayslip, PayslipMoneyKey | 'payDate' | 'employer'>>;

/** What a PDF read did to the draft. */
export interface DraftFill {
  draft: PayslipDraft;
  /** Fields the read filled in. */
  filled: number;
  /** Kept fields whose value the PDF gives differently, with the PDF's value. */
  differ: Partial<PayslipDraft>;
}

/**
 * The draft with what a PDF read filled in. A field the person typed is kept,
 * and on an edit so is any value already stored: a parser does not overwrite
 * a correction, but where the two disagree the PDF's value is offered. On a
 * new payslip (`blank` given) an untyped field the read did not find returns
 * to blank, so a second PDF does not keep the first one's date or figures.
 */
export function fillDraftFromRead(
  draft: PayslipDraft,
  read: PayslipRead,
  typed: ReadonlySet<keyof PayslipDraft>,
  blank: PayslipDraft | null,
): DraftFill {
  const next = { ...draft };
  const differ: Partial<PayslipDraft> = {};
  let filled = 0;
  const offer = (key: keyof PayslipDraft, value: string | undefined, same: (a: string, b: string) => boolean) => {
    if (value === undefined) {
      if (blank && !typed.has(key)) next[key] = blank[key];
    } else if (!typed.has(key) && (blank || draft[key].trim() === '')) {
      next[key] = value;
      filled += 1;
    } else if (!same(draft[key], value)) differ[key] = value;
  };
  const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const sameMoney = (a: string, b: string) => (parseMoney(a) ?? 0) === (parseMoney(b) ?? 0);
  offer('payDate', read.payDate || undefined, sameText);
  offer('employer', read.employer || undefined, sameText);
  for (const { key } of PAYSLIP_MONEY) {
    const value = read[key];
    offer(key, value === undefined ? undefined : value === 0 ? '' : String(value), sameMoney);
  }
  return { draft: next, filled, differ };
}

/** A sum taken off pay, with its sign: a negative one, such as a tax refund, adds to pay. */
export const takenOff = (n: number, format: (n: number) => string): string => (n < 0 ? `+${format(-n)}` : `−${format(n)}`);
