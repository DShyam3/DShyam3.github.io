import { describe, expect, it } from 'vitest';
import { UK_STANDARD_TAX_INPUT } from '@/lib/finance/uk-tax-core';
import type { Payslip } from '@/lib/finance/payslip';
import { cellText, paidYears, rateYears, sameSalaryYears } from './tax-years-model';

const today = new Date(2026, 11, 24);
const pounds = (n: number) => `£${n.toLocaleString('en-GB')}`;
const rows = (region: 'rUK' | 'scotland' = 'rUK', loan: Parameters<typeof rateYears>[1] = 'plan2') =>
  new Map(rateYears(region, loan, today).map(y => [y.year, y]));
const texts = (year: number, ...rest: Parameters<typeof rows>) => rows(...rest).get(year)!.cells.map(c => cellText(c, pounds, n => `£${n.toFixed(2)}`));

describe('the rates by year', () => {
  it('lists them newest first and marks the one in force', () => {
    expect(rateYears('rUK', 'plan2', today).map(y => [y.year, y.when]).slice(0, 3)).toEqual([[2027, 'next'], [2026, 'now'], [2025, 'past']]);
  });
  it('reads as pay, not taxable income', () => {
    expect(texts(2020)).toEqual(['£12,500', '£50,000', '£150,000', '12%', '£26,575', '£8.72', '£175.20']);
    expect(texts(2022)).toEqual(['£12,570', '£50,270', '£150,000', '12.73%', '£27,295', '£9.50', '£185.15']);
    expect(texts(2026, 'scotland')).toEqual(['£12,570', '£43,662', '£125,140', '8%', '£29,385', '£12.71', '£241.30']);
  });
  it('marks what changed from the year before, and nothing in the first year', () => {
    const changed = (year: number) => rows().get(year)!.cells.filter(c => c.changed).map(c => c.key);
    expect(changed(2020)).toEqual([]);
    expect(changed(2024)).toEqual(['ni', 'wage', 'pension']);
    expect(changed(2023)).toEqual(['top', 'ni', 'wage', 'pension']);
  });
  it('leaves the loan out with no plan, and dashes the years a plan had not started', () => {
    expect(rows('rUK', 'none').get(2026)!.cells.some(c => c.key === 'loan')).toBe(false);
    expect(texts(2025, 'rUK', 'plan5')[4]).toBe('–');
    expect(texts(2026, 'rUK', 'plan5')[4]).toBe('£25,000');
  });
});

describe('what came off', () => {
  const slip = (payDate: string, more: Partial<Payslip> = {}): Payslip =>
    ({ id: payDate, payDate, gross: 3000, incomeTax: 400, nationalInsurance: 200, pensionEmployee: 100, pensionEmployer: 0, studentLoan: 50, otherDeductions: 0, net: 2250, ...more });
  it('adds payslips up by tax year, split at 6 April', () => {
    expect(paidYears([slip('2026-04-05'), slip('2026-04-06'), slip('2026-05-29'), slip('')])).toEqual([
      { year: 2026, slips: 2, gross: 6000, taxAndNi: 1200, pension: 200, studentLoan: 100, net: 4500 },
      { year: 2025, slips: 1, gross: 3000, taxAndNi: 600, pension: 100, studentLoan: 50, net: 2250 },
    ]);
  });
  it('puts one salary through every year, with what each year added', () => {
    const years = sameSalaryYears({ ...UK_STANDARD_TAX_INPUT, pensionShare: 0, income: 30_000 });
    expect(years.map(y => y.year)).toEqual([2027, 2026, 2025, 2024, 2023, 2022, 2021, 2020]);
    expect(years.map(y => y.gain)).toEqual([0, 0, 0, 610, 299, 149, 22, undefined]);
    expect(years[0]!.net).toBeCloseTo(30_000 - 3_486 - 1_394.4, 2);
  });
  it('carries a tax code’s difference from the usual allowance back to each year', () => {
    const years = sameSalaryYears({ ...UK_STANDARD_TAX_INPUT, pensionShare: 0, income: 30_000, personalAllowance: 11_570 });
    expect(years[years.length - 1]!.taxAndNi).toBeCloseTo((30_000 - 11_500) * 0.2 + 2_460, 2);
  });
});
