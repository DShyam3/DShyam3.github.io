/**
 * The rates the tax engine calculates with, as rows to read: income tax bands
 * for the region, employee National Insurance and student loans. This year's,
 * or another year's rules when they are passed.
 * Read from the engine's own rules so the table cannot drift from the figures.
 */
import {
  UK_ALLOWANCE_TAPER_START,
  ukIncomeTaxBands,
  ukStudentLoanRules,
  type UkIncomeTaxBandName,
  type UkTaxRegion,
} from '@/lib/finance/uk-tax-core';
import { UK_RULES_NOW } from '@/lib/finance/uk-tax-years';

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
export const incomeTaxRows = (region: UkTaxRegion, rules = UK_RULES_NOW): RateRow[] => {
  const pa = rules.personalAllowance;
  return [
    { key: 'allowance', label: 'Allowance', upTo: pa, rate: 0 },
    ...ukIncomeTaxBands(region, rules).map(b => ({
      key: b.name,
      label: BAND_LABEL[b.name],
      upTo: Number.isFinite(b.limit) ? (b.limit + pa < UK_ALLOWANCE_TAPER_START ? b.limit + pa : b.limit) : null,
      rate: b.rate,
    })),
  ];
};

export const niRows = ({ ni } = UK_RULES_NOW): RateRow[] => [
  { key: 'none', label: 'Nothing', upTo: ni.from, rate: 0 },
  { key: 'main', label: 'Main', upTo: ni.upperFrom, rate: ni.main },
  { key: 'upper', label: 'Upper', upTo: null, rate: ni.upper },
];

export type LoanPlan = 'plan1' | 'plan2' | 'plan4' | 'plan5' | 'postgrad';
export interface LoanRow { plan: LoanPlan; over: number; rate: number }

/** The plans that repay that year: Plan 5 starts in 2026/27. */
export const loanRows = (rules = UK_RULES_NOW): LoanRow[] => {
  const r = ukStudentLoanRules(rules);
  return [
    ...(['plan1', 'plan2', 'plan4', 'plan5'] as const).map(plan => ({ plan, over: r.undergradThreshold[plan], rate: r.undergradRate })).filter(row => Number.isFinite(row.over)),
    { plan: 'postgrad' as const, over: r.postgradThreshold, rate: r.postgradRate },
  ];
};

/** 0.1273 as "12.73%". */
export const percentRate = (rate: number): string => `${Math.round(rate * 10_000) / 100}%`;
