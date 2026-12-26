/**
 * What a captured payslip tells you.
 *
 * The figures come from the payslip itself rather than from a model of it,
 * which is the point: `calculateFinance` estimates deductions from salary and
 * tax bands, and `projectDebtBalance` estimates the student loan repayment a
 * second time from the same inputs. Neither reads what was actually taken.
 * These are the real numbers, so they win wherever they exist
 * (docs/finance/HISTORY.md 7.N, 7.P).
 *
 * Pure, like the rest of this directory. No clock, no Supabase, no React.
 */

import { localCalendarDay } from './dates';
import { payslipLoanPay, pensionTypeOn, studentLoanPayslipDeduction, type PensionMethod } from './student-loan';
import { ukBenefitInKindTax, type UkPensionMethod, type UkTaxRegion } from './uk-tax-core';

export interface Payslip {
  id: string;
  payDate: string;
  employer?: string;
  gross: number;
  incomeTax: number;
  nationalInsurance: number;
  /** The employee's contribution — the only one deducted from gross. */
  pensionEmployee: number;
  /** The employer's, which is neither paid by you nor subtracted from pay. */
  pensionEmployer: number;
  studentLoan: number;
  otherDeductions: number;
  net: number;
  /** Where the archived PDF lives, if one was kept. The figures stand alone. */
  storagePath?: string;
  notes?: string;
  /**
   * The payslip's own line items, as it stated them.
   *
   * The columns above are the summary everything computes from; these are the
   * detail behind it. Without them "£150.00 of other deductions" is a number
   * with no story -- it was a gym membership and a separate arrears charge.
   */
  lines?: PayslipLine[];
}

/** A confirmed one-to-one connection between a payslip and a bank payment. */
export interface PayslipTransactionReconciliation {
  id: string;
  payslipId: string;
  transactionId: string;
  confirmedAt: string;
}

/** A person's confirmation that one payroll reimbursement paid back one card expense. */
export interface PayslipReimbursementLink {
  id: string;
  payslipId: string;
  lineIndex: number;
  lineLabel: string;
  lineAmount: number;
  transactionId: string;
  confirmedAt: string;
}

export interface PayslipLine {
  label: string;
  /** Normally positive. A negative adjustment reverses that kind of line. */
  amount: number;
  /**
   * `benefit` is a sacrifice taken from the pay column rather than listed
   * under deductions -- pension, a gym membership. It reduces pay without
   * being a deduction, which is why it needs its own name.
   * `bik` is a payrolled Benefit-in-Kind (added for tax and subtracted back
   * out before net, so it is not deducted from salary).
   */
  kind: 'payment' | 'deduction' | 'benefit' | 'bik';
}

/** Groups the lines for display, keeping the payslip's own order within each. */
export const groupPayslipLines = (items: readonly PayslipLine[] | undefined) => {
  const lines = items ?? [];
  const biks = lines.filter(l => l.kind === 'bik');
  return {
    payments: lines.filter(l => l.kind === 'payment'),
    benefits: lines.filter(l => l.kind === 'benefit'),
    deductions: lines.filter(l => l.kind === 'deduction'),
    biks,
    bikTotal: round2(biks.reduce((sum, line) => sum + line.amount, 0)),
  };
};

export interface PayslipBikTaxEstimate {
  /** Estimated income tax on this payslip's payrolled benefits, £/month. */
  tax: number;
  /** Effective marginal income tax rate applied to the benefits (0..1), e.g. 0.4 for 40%. */
  rate: number;
}

/**
 * Estimates how much of a payslip's income tax comes from its payrolled
 * Benefits-in-Kind, using the payslip's own annualised pay and pension against
 * UK tax bands. Returns null when the payslip has no positive BIK total or no
 * positive income tax.
 */
export const estimatePayslipBikTax = (
  p: Pick<Payslip, 'payDate' | 'gross' | 'pensionEmployee' | 'incomeTax' | 'lines'>,
  options: { region?: UkTaxRegion; pensionMethod?: UkPensionMethod } = {},
): PayslipBikTaxEstimate | null => {
  const { bikTotal } = groupPayslipLines(p.lines);
  if (!(bikTotal > 0) || !(p.incomeTax > 0) || !(p.gross > 0)) return null;
  const annualTax = ukBenefitInKindTax(
    {
      taxYear: taxYearOf(p.payDate),
      income: p.gross * 12,
      kind: 'employed',
      region: options.region ?? 'rUK',
      benefitsInKind: 0,
      pensionContribution: Math.max(0, p.pensionEmployee) * 12,
      pensionShare: 0,
      pensionBasis: 'salary',
      pensionMethod: options.pensionMethod ?? 'salary-sacrifice',
      undergradPlan: 'none',
      postgradLoan: false,
      children: 0,
      childcareSupport: 0,
      marriageAllowance: false,
    },
    bikTotal * 12,
  );
  const tax = Math.min(round2(p.incomeTax), round2(annualTax / 12));
  if (!(tax > 0)) return null;
  return { tax, rate: tax / bikTotal };
};

/**
 * Makes line item labels easier to read by replacing archaic payroll jargon.
 *
 * Payroll slips commonly print "Gym arrears" or "Pension arrears" when a prior
 * period deduction was collected late or backdated. "Arrears" sounds penal and
 * obscure; "(backdated)" is immediately clear in context.
 */
export const formatPayslipLineLabel = (label: string): string => {
  const trimmed = label.trim();
  if (/^\(?arrears\)?$/i.test(trimmed)) {
    return 'Backdated';
  }
  if (/\barrears\b/i.test(trimmed)) {
    return trimmed
      .replace(/[\s\-_–—]*\(?\s*arrears\s*\)?/i, ' (backdated)')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return label;
};

/**
 * Everything taken off gross.
 *
 * Deliberately excludes the employer's pension contribution. Including it is
 * the standard way to make net stop reconciling, because it never came out of
 * your pay in the first place.
 */
export const totalDeductions = (p: Payslip): number =>
  p.incomeTax + p.nationalInsurance + p.pensionEmployee + p.studentLoan + p.otherDeductions;

/**
 * Gross minus deductions, against the net the payslip states.
 *
 * A non-zero difference means something was miskeyed or a deduction is missing
 * a column — worth surfacing rather than absorbing, since every figure derived
 * from this row inherits the error.
 */
export interface PayslipCheck {
  expectedNet: number;
  statedNet: number;
  difference: number;
  /** True within a penny, so floating-point noise is not reported as a fault. */
  reconciles: boolean;
}

export const checkPayslip = (p: Payslip): PayslipCheck => {
  const expectedNet = p.gross - totalDeductions(p);
  const difference = round2(p.net - expectedNet);
  return {
    expectedNet: round2(expectedNet),
    statedNet: p.net,
    difference,
    reconciles: Math.abs(difference) < 0.01,
  };
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Refunds can make take-home exceed gross pay. Only the visual bar is capped. */
export const grossSharePercent = (amount: number, gross: number): number | null => {
  if (!(gross > 0) || !Number.isFinite(gross)) return null;
  const percent = (amount / gross) * 100;
  return Number.isFinite(percent) ? percent : null;
};

/**
 * Deductions as a share of gross.
 *
 * Zero gross returns zero rather than NaN: a payslip with no pay is a data
 * entry problem, and a NaN would propagate into every chart it touched.
 */
export const deductionRate = (p: Payslip): number =>
  p.gross <= 0 ? 0 : (totalDeductions(p) / p.gross) * 100;

/** Income tax and NI only, which is what "tax rate" usually means. */
export const effectiveTaxRate = (p: Payslip): number =>
  p.gross <= 0 ? 0 : ((p.incomeTax + p.nationalInsurance) / p.gross) * 100;

export interface PayslipTotals {
  count: number;
  gross: number;
  incomeTax: number;
  nationalInsurance: number;
  pensionEmployee: number;
  pensionEmployer: number;
  studentLoan: number;
  otherDeductions: number;
  net: number;
}

const EMPTY: PayslipTotals = {
  count: 0, gross: 0, incomeTax: 0, nationalInsurance: 0,
  pensionEmployee: 0, pensionEmployer: 0, studentLoan: 0, otherDeductions: 0, net: 0,
};

export const sumPayslips = (slips: readonly Payslip[]): PayslipTotals =>
  slips.reduce<PayslipTotals>((acc, p) => ({
    count: acc.count + 1,
    gross: acc.gross + p.gross,
    incomeTax: acc.incomeTax + p.incomeTax,
    nationalInsurance: acc.nationalInsurance + p.nationalInsurance,
    pensionEmployee: acc.pensionEmployee + p.pensionEmployee,
    pensionEmployer: acc.pensionEmployer + p.pensionEmployer,
    studentLoan: acc.studentLoan + p.studentLoan,
    otherDeductions: acc.otherDeductions + p.otherDeductions,
    net: acc.net + p.net,
  }), EMPTY);

/**
 * The UK tax year containing `date`: 6 April to 5 April.
 *
 * Returned as the starting calendar year, so 2026 means 2026/27. Everything
 * HMRC does is bounded by this, and a payslip total for "this year" that used
 * January would be answering a different question.
 *
 * A `YYYY-MM-DD` pay date is a calendar day and is read as that day's own
 * year, month and day, whatever the machine's timezone. Parsing it with
 * `new Date` would give UTC midnight, and the local getters would then put it
 * on the previous day anywhere west of Greenwich -- 6 April would fall in the
 * year before. Any other string is an instant (a full timestamp) and is read
 * on the local calendar, which is the day it is where the reader is. A day
 * that does not exist, or text that is no date, gives NaN.
 */
export const taxYearOf = (date: string): number => {
  const parts = localCalendarDay(date);
  if (!parts) return Number.NaN;
  const { year, month, day } = parts;
  const beforeApril6 = month < 4 || (month === 4 && day < 6);
  return beforeApril6 ? year - 1 : year;
};

/**
 * The calendar year a payslip falls in: January to December, the question a
 * mortgage application or a year-on-year comparison asks rather than HMRC's.
 *
 * Read the same way as `taxYearOf`: a `YYYY-MM-DD` pay date by its own year,
 * whatever the machine's timezone, and a timestamp by its local day. Text
 * that is no date gives NaN.
 */
export const calendarYearOf = (date: string): number =>
  localCalendarDay(date)?.year ?? Number.NaN;

export const inTaxYear = (slips: readonly Payslip[], taxYear: number): Payslip[] =>
  slips.filter(p => taxYearOf(p.payDate) === taxYear);

/**
 * Student loan actually repaid in a tax year.
 *
 * This is the figure 7.N needs. Note what it is *not*: the amount the SLC
 * knows about. HMRC passes deductions on annually, after the year closes, so
 * the official balance lags this by up to about eighteen months. That gap is
 * the reason to hold these figures locally at all.
 */
export const studentLoanPaidInTaxYear = (slips: readonly Payslip[], taxYear: number): number =>
  inTaxYear(slips, taxYear).reduce((sum, p) => sum + p.studentLoan, 0);

/**
 * Student loan a tax year's payslips should have shown, each worked out on its
 * own pay rather than today's salary times the payslip count: a lower-paid job
 * earlier in the year owes less, and a month paid by two employers is two
 * payslips each judged against a month's threshold. Salary sacrifice comes off
 * first. Assumes monthly pay. Undefined when a payslip's figures are not
 * numbers -- a total that quietly skipped one would read as a real gap.
 */
export const studentLoanExpectedInTaxYear = (
  slips: readonly Payslip[],
  taxYear: number,
  rules: { annualThreshold: number; ratePercent: number } & PensionMethod,
): number | undefined => {
  let total = 0;
  for (const p of inTaxYear(slips, taxYear)) {
    const due = studentLoanPayslipDeduction(payslipLoanPay(p, pensionTypeOn(rules, p.payDate)), rules.annualThreshold, rules.ratePercent);
    if (!Number.isFinite(due)) return undefined;
    total += due;
  }
  return total;
};

/**
 * A captured figure against the modelled one.
 *
 * Positive `difference` means the payslip took more than the model expected.
 * `null` modelled means nothing to compare against, which is different from a
 * comparison that came out at zero.
 */
export interface ModelComparison {
  actual: number;
  modelled: number | null;
  difference: number | null;
  /** Share of the modelled figure, for judging whether a gap is worth chasing. */
  percentOff: number | null;
}

export const compareToModel = (actual: number, modelled: number | null): ModelComparison => {
  if (modelled === null) return { actual, modelled: null, difference: null, percentOff: null };
  const difference = round2(actual - modelled);
  return {
    actual,
    modelled,
    difference,
    percentOff: modelled === 0 ? null : round2((difference / modelled) * 100),
  };
};

const normalizeEmployer = (employer?: string): string =>
  (employer ?? '').trim().toLowerCase();

/**
 * Finds an existing payslip for the same pay date and employer.
 *
 * Matches the database's `(profile_id, employer, pay_date)` natural key
 * case-insensitively after trimming so a duplicate PDF is caught before
 * uploading to storage or hitting the unique constraint.
 */
export const findDuplicatePayslip = (
  slips: readonly Payslip[],
  candidate: { payDate?: string; employer?: string; gross?: number; net?: number; excludeId?: string; monthFallback?: boolean },
): Payslip | undefined => {
  const payDate = candidate.payDate?.trim();
  if (!payDate) return undefined;
  const employer = normalizeEmployer(candidate.employer);
  const exact = slips.find(
    p => p.id !== candidate.excludeId
      && p.payDate === payDate
      && normalizeEmployer(p.employer) === employer,
  );
  if (exact) return exact;
  if (candidate.gross && candidate.net && candidate.gross > 0 && candidate.net > 0) {
    const byFigures = slips.find(
      p => p.id !== candidate.excludeId
        && p.payDate === payDate
        && Math.abs(p.gross - candidate.gross!) < 0.01
        && Math.abs(p.net - candidate.net!) < 0.01,
    );
    if (byFigures) return byFigures;
  }
  if (!candidate.monthFallback) return undefined;
  const monthPrefix = payDate.slice(0, 7);
  const byMonthEmployer = slips.find(
    p => p.id !== candidate.excludeId
      && p.payDate.startsWith(monthPrefix)
      && normalizeEmployer(p.employer) === employer,
  );
  if (byMonthEmployer) return byMonthEmployer;
  if (candidate.gross && candidate.net && candidate.gross > 0 && candidate.net > 0) {
    return slips.find(
      p => p.id !== candidate.excludeId
        && p.payDate.startsWith(monthPrefix)
        && Math.abs(p.gross - candidate.gross!) < 0.01
        && Math.abs(p.net - candidate.net!) < 0.01,
    );
  }
  return undefined;
};

/**
 * Returns `YYYY-MM` months that have no payslip between the earliest and
 * latest payslip dates in the combined set.
 */
export const findMissingPayslipMonths = (dates: readonly string[]): string[] => {
  const months = new Set(
    dates
      .map(d => d.trim().slice(0, 7))
      .filter(m => /^\d{4}-\d{2}$/.test(m)),
  );
  if (months.size < 2) return [];
  const sorted = [...months].sort();
  const [startYear, startMonth] = sorted[0].split('-').map(Number);
  const [endYear, endMonth] = sorted[sorted.length - 1].split('-').map(Number);
  const missing: string[] = [];
  let y = startYear;
  let m = startMonth;
  while (y < endYear || (y === endYear && m <= endMonth)) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (!months.has(key)) missing.push(key);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return missing;
};
