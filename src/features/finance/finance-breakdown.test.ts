import { describe, expect, it } from 'vitest';
import { calculateFinance } from './finance-calcs';
import type { FinanceSettings } from './finance-types';

const sampleSettings: FinanceSettings = {
  grossSalary: 55000,
  pensionType: 'salary_sacrifice',
  personalPensionPercent: 5,
  employerPensionPercent: 5,
  studentLoanPlan: 'plan2',
  taxCode: '1257L',
  personalAllowance: 12570,
  weekends: 104,
  bankHolidays: 8,
  workHolidays: 26,
  workingHoursPerDay: 8,
  taxYear: 2026,
  ukRegion: 'england-and-wales',
};

describe('calculateFinance breakdown modes', () => {
  it('computes correct working days for all 3 modes', () => {
    const results = calculateFinance(sampleSettings);

    // Standard: (365 / 7) * 5 = 260.71428... (52.1429 weeks)
    expect(results.workingDaysStandard).toBeCloseTo((365 / 7) * 5, 4);

    // Including leave: 260 days (bank holidays and paid leave included)
    expect(results.workingDaysIncludingLeave).toBe(260);

    // Excluding leave: 260 - 8 bank holidays - 26 paid holidays = 226
    expect(results.workingDaysExcludingLeave).toBe(226);
  });

  it('computes expected rates for £55,000 gross salary across all 3 modes', () => {
    const results = calculateFinance(sampleSettings);
    const actualWeeks = 365 / 7;

    // Standard / Normal: based on 52.1429 weeks (365 / 7)
    expect(results.breakdown.standard.preTax.weekly).toBeCloseTo(55000 / actualWeeks, 4);
    expect(results.breakdown.standard.preTax.daily).toBeCloseTo(55000 / (actualWeeks * 5), 4);
    expect(results.breakdown.standard.preTax.hourly).toBeCloseTo(55000 / (actualWeeks * 5) / 8, 4);

    // Including leave: based on 52 weeks and 260 paid days (£211.54 / £26.44)
    expect(results.breakdown.includingLeave.preTax.weekly).toBeCloseTo(55000 / 52, 4);
    expect(results.breakdown.includingLeave.preTax.daily).toBeCloseTo(55000 / 260, 4);
    expect(results.breakdown.includingLeave.preTax.hourly).toBeCloseTo(55000 / 260 / 8, 4);

    // Excluding leave: based on 52 weeks and 226 working days (£243.36 / £30.42)
    expect(results.breakdown.excludingLeave.preTax.weekly).toBeCloseTo(55000 / 52, 4);
    expect(results.breakdown.excludingLeave.preTax.daily).toBeCloseTo(55000 / 226, 4);
    expect(results.breakdown.excludingLeave.preTax.hourly).toBeCloseTo(55000 / 226 / 8, 4);
  });

  it('provides all breakdown categories in standard mode', () => {
    const results = calculateFinance(sampleSettings);
    const standard = results.breakdown.standard;

    expect(standard.totalPackage.annual).toBeGreaterThan(standard.preTax.annual);
    expect(standard.postTax.annual).toBe(results.netTakeHome);
    expect(standard.tax.annual).toBe(results.incomeTax);
    expect(standard.ni.annual).toBe(results.nationalInsurance);
    expect(standard.deductions.annual).toBe(results.totalDeductions);

    // Verify daily is weekly / 5
    expect(standard.postTax.daily).toBeCloseTo(standard.postTax.weekly / 5, 4);
    expect(standard.postTax.hourly).toBeCloseTo(standard.postTax.daily / 8, 4);
  });
});

describe('calculateFinance figures for the £55,000 fixture', () => {
  // £55,000, 5% salary sacrifice (£2,750), plan 2, 1257L, England. Pay for tax,
  // NI and the loan is £52,250.
  const results = calculateFinance(sampleSettings);

  it('takes income tax from the engine bands: 37,700 at 20% and the rest at 40%', () => {
    expect(results.incomeTax).toBeCloseTo(37700 * 0.2 + (52250 - 12570 - 37700) * 0.4, 3);
    expect(results.incomeTax).toBeCloseTo(8332, 3);
  });

  it('takes NI from the engine: 37,700 at 8% and 1,980 at 2%', () => {
    expect(results.nationalInsurance).toBeCloseTo(3055.6, 3);
  });

  it('takes the plan 2 loan from the engine threshold of £29,385, not the stored row (old: £2,245.95)', () => {
    expect(results.studentLoan).toBeCloseTo((52250 - 29385) * 0.09, 3);
    expect(results.studentLoan).toBeCloseTo(2057.85, 3);
  });

  it('keeps gross less deductions equal to take-home (old: £38,616.45; now £38,804.55)', () => {
    expect(results.personalPensionRate).toBe(2750);
    expect(results.totalDeductions).toBeCloseTo(8332 + 3055.6 + 2057.85 + 2750, 3);
    expect(results.netTakeHome).toBeCloseTo(38804.55, 3);
    expect(55000 - results.totalDeductions).toBeCloseTo(results.netTakeHome, 6);
  });
});

describe('tax on a benefit in kind', () => {
  const tax = (taxCode: string, personalAllowance: number) => calculateFinance({
    ...sampleSettings, taxCode, personalAllowance, packageBenefits: [{ id: 'b', name: 'Medical', amount: 1000, type: 'monetary' }],
  }).breakdown.standard.benefitTax.annual;
  it('is still owed on an N code, whose allowance is lower for another reason', () => {
    expect(tax('1131N', 11310)).toBeGreaterThan(0);
    expect(tax('1257L', 12570)).toBeGreaterThan(0);
  });
  it('is not counted twice when the code already collects it', () => {
    expect(tax('1031N', 10310)).toBe(0);
    expect(tax('1157L', 11570)).toBe(0);
  });
});
