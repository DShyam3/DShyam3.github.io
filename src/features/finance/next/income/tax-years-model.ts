/**
 * The tax years side by side: the rates of each, what really came off the pay in them, and what the
 * same salary would keep under each. The rates are `uk-tax-years`, the sums the tax engine's.
 */
import type { Payslip } from '@/lib/finance/payslip';
import { calculateUkTax } from '@/lib/finance/uk-tax-calculator';
import { UK_STATUTORY_PERSONAL_ALLOWANCE, type UkTaxInput, type UkTaxRegion } from '@/lib/finance/uk-tax-core';
import { exactTaxYearOf, UK_TAX_YEARS, ukTaxRules } from '@/lib/finance/uk-tax-years';
import { groupPayslips } from './payslips-model';
import { incomeTaxRows, loanRows, percentRate, type LoanPlan } from './tax-rates-model';

export interface RateCell { key: string; label: string; value: number; kind: 'pounds' | 'exact' | 'percent'; changed: boolean; }
export interface RateYear { year: number; when: 'past' | 'now' | 'next'; cells: RateCell[] }

/** Newest first. A cell is `changed` when it differs from the year before; the oldest year has none to differ from. */
export const rateYears = (region: UkTaxRegion, loan: LoanPlan | 'none', today: Date): RateYear[] => {
  const cellsOf = (year: number): Omit<RateCell, 'changed'>[] => {
    const rules = ukTaxRules(year);
    const tax = incomeTaxRows(region, rules);
    const above = (key: string) => tax[tax.findIndex(r => r.key === key) - 1]!.upTo!;
    const plan = loanRows(rules).find(r => r.plan === loan);
    return [
      { key: 'free', label: 'Tax-free', value: rules.personalAllowance, kind: 'pounds' },
      { key: 'higher', label: region === 'rUK' ? '40% over' : 'Higher over', value: above('higher'), kind: 'pounds' },
      { key: 'top', label: region === 'rUK' ? '45% over' : 'Top over', value: above(tax[tax.length - 1]!.key), kind: 'pounds' },
      { key: 'ni', label: 'NI', value: rules.ni.main, kind: 'percent' },
      ...(loan === 'none' ? [] : [{ key: 'loan', label: 'Loan over', value: plan?.over ?? NaN, kind: 'pounds' as const }]),
      { key: 'wage', label: 'Living wage an hour', value: rules.livingWage, kind: 'exact' },
      { key: 'pension', label: 'State Pension a week', value: rules.statePensionWeekly, kind: 'exact' },
    ];
  };
  const now = exactTaxYearOf(today);
  return [...UK_TAX_YEARS].reverse().map(year => {
    const before = UK_TAX_YEARS.includes(year - 1) ? cellsOf(year - 1) : null;
    return {
      year,
      when: year > now ? 'next' : year === now ? 'now' : 'past',
      cells: cellsOf(year).map((cell, i) => ({ ...cell, changed: before !== null && !Object.is(before[i]!.value, cell.value) })),
    };
  });
};

export const cellText = (cell: RateCell, pounds: (n: number) => string, exact: (n: number) => string): string =>
  Number.isNaN(cell.value) ? '–' : cell.kind === 'percent' ? percentRate(cell.value) : cell.kind === 'exact' ? exact(cell.value) : pounds(cell.value);

export interface TakeYear {
  year: number;
  gross: number;
  taxAndNi: number;
  pension: number;
  studentLoan: number;
  net: number;
  /** How many payslips it adds up, for the real one. */
  slips?: number;
  /** What the same salary keeps more than the year before, for the modelled one. */
  gain?: number;
}

/** What payslips say came off, a row per tax year that has any. Newest first. */
export const paidYears = (payslips: readonly Payslip[]): TakeYear[] =>
  groupPayslips(payslips, 'tax').filter(g => g.key !== 'unknown').map(({ key, summary: { count, gross, taxAndNi, pension, studentLoan, net } }) =>
    ({ year: Number(key), slips: count, gross, taxAndNi, pension, studentLoan, net }));

/** One salary and setup under every year's rules, newest first, so only the rules differ between rows. */
export const sameSalaryYears = (input: UkTaxInput): TakeYear[] => {
  // A tax code above or below the usual allowance keeps that difference in every year.
  const extra = (input.personalAllowance ?? UK_STATUTORY_PERSONAL_ALLOWANCE) - UK_STATUTORY_PERSONAL_ALLOWANCE;
  const rows = UK_TAX_YEARS.map(taxYear => {
    const r = calculateUkTax({ ...input, taxYear, personalAllowance: Math.max(0, ukTaxRules(taxYear).personalAllowance + extra) });
    return {
      year: taxYear, gross: input.income, taxAndNi: r.incomeTax + r.nationalInsurance, pension: r.pensionFromPay,
      studentLoan: r.studentLoan + r.postgradLoan, net: r.takeHome,
    };
  });
  return rows.map((row, i) => (i === 0 ? row : { ...row, gain: Math.round(row.net - rows[i - 1]!.net) })).reverse();
};
