/**
 * The 2026/27 rates the tax engine calculates with, as rows to read: income
 * tax bands for the region, employee National Insurance and student loans.
 * Read from the engine's own rules so the table cannot drift from the figures.
 */
import {
  UK_ALLOWANCE_TAPER_START,
  UK_EMPLOYEE_NI,
  UK_STATUTORY_PERSONAL_ALLOWANCE,
  ukIncomeTaxBands,
  ukStudentLoanRules,
  type UkIncomeTaxBandName,
  type UkTaxRegion,
} from '@/lib/finance/uk-tax-core';

export interface RateRow { key: string; label: string; upTo: number | null; rate: number }

export const BAND_LABEL: Record<UkIncomeTaxBandName, string> = {
  starter: 'Starter', basic: 'Basic', intermediate: 'Intermediate', higher: 'Higher',
  advanced: 'Advanced', additional: 'Additional', top: 'Top',
};

/**
 * Income tax rows on gross pay with the standard allowance: a band's limit is
 * on taxable income, so the allowance is added back below the taper, where the
 * allowance still exists, and not above it.
 */
export const incomeTaxRows = (region: UkTaxRegion): RateRow[] => {
  const pa = UK_STATUTORY_PERSONAL_ALLOWANCE;
  return [
    { key: 'allowance', label: 'Allowance', upTo: pa, rate: 0 },
    ...ukIncomeTaxBands(region).map(b => ({
      key: b.name,
      label: BAND_LABEL[b.name],
      upTo: Number.isFinite(b.limit) ? (b.limit + pa < UK_ALLOWANCE_TAPER_START ? b.limit + pa : b.limit) : null,
      rate: b.rate,
    })),
  ];
};

export const niRows = (): RateRow[] => [
  { key: 'none', label: 'Nothing', upTo: UK_EMPLOYEE_NI.lowerThreshold, rate: 0 },
  { key: 'main', label: 'Main', upTo: UK_EMPLOYEE_NI.upperThreshold, rate: UK_EMPLOYEE_NI.mainRate },
  { key: 'upper', label: 'Upper', upTo: null, rate: UK_EMPLOYEE_NI.upperRate },
];

export type LoanPlan = 'plan1' | 'plan2' | 'plan4' | 'plan5' | 'postgrad';
export interface LoanRow { plan: LoanPlan; over: number; rate: number }

export const loanRows = (): LoanRow[] => {
  const r = ukStudentLoanRules();
  return [
    ...(['plan1', 'plan2', 'plan4', 'plan5'] as const).map(plan => ({ plan, over: r.undergradThreshold[plan], rate: r.undergradRate })),
    { plan: 'postgrad' as const, over: r.postgradThreshold, rate: r.postgradRate },
  ];
};
