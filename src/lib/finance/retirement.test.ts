import { describe, expect, it } from 'vitest';
import {
  annualPensionContribution,
  projectPension,
  qualifyingNiYearsFromPayslips,
  SAFE_WITHDRAWAL_PERCENT,
  UK_NI_LOWER_EARNINGS_LIMIT,
  UK_PENSION_LUMP_SUM_ALLOWANCE,
  UK_STATE_PENSION_ANNUAL,
  UK_STATE_PENSION_WEEKLY,
  ukPrivatePensionAccessAge,
  ukStatePensionAge,
  ukStatePensionEstimate,
  ukTaxFreeLumpSum,
} from './retirement';

describe('projectPension', () => {
  it('returns just today when there are no years to project', () => {
    const p = projectPension({ currentPot: 1000, annualContribution: 500, years: 0, realGrowthPercent: 5 });
    expect(p.years).toEqual([{ year: 0, pot: 1000, contributed: 0, growth: 0 }]);
    expect(p.finalPot).toBe(1000);
  });

  it('grows the opening balance and then adds the year’s contribution', () => {
    // 1,000 grows 10% to 1,100, then 500 goes in.
    const p = projectPension({ currentPot: 1000, annualContribution: 500, years: 1, realGrowthPercent: 10 });
    expect(p.finalPot).toBe(1600);
  });

  it('does not credit a full year of growth to money paid in that year', () => {
    // The conservative convention: 1,600 rather than 1,650.
    const p = projectPension({ currentPot: 1000, annualContribution: 500, years: 1, realGrowthPercent: 10 });
    expect(p.finalPot).toBeLessThan((1000 + 500) * 1.1);
  });

  it('adds what else is paid in to its own year, and nothing when there is none', () => {
    const inputs = { currentPot: 1000, annualContribution: 100, years: 3, realGrowthPercent: 10 };
    // 1,200, then 1,420 and 500 more, then 2,212.
    expect(projectPension({ ...inputs, extraByYear: [0, 500] }).years.map(y => y.pot)).toEqual([1000, 1200, 1920, 2212]);
    expect(projectPension({ ...inputs, extraByYear: [0, 500] }).totalContributed).toBe(800);
    expect(projectPension({ ...inputs, extraByYear: [] })).toEqual(projectPension(inputs));
  });

  it('compounds across years', () => {
    const p = projectPension({ currentPot: 0, annualContribution: 1000, years: 3, realGrowthPercent: 10 });
    // 1000 -> 2100 -> 3310
    expect(p.years.map(y => y.pot)).toEqual([0, 1000, 2100, 3310]);
  });

  it('separates what was paid in from what growth added', () => {
    const p = projectPension({ currentPot: 0, annualContribution: 1000, years: 3, realGrowthPercent: 10 });
    expect(p.totalContributed).toBe(3000);
    expect(p.totalGrowth).toBe(310);
    expect(p.totalContributed + p.totalGrowth).toBe(p.finalPot);
  });

  it('still works with no growth at all', () => {
    const p = projectPension({ currentPot: 100, annualContribution: 100, years: 5, realGrowthPercent: 0 });
    expect(p.finalPot).toBe(600);
    expect(p.totalGrowth).toBe(0);
  });

  it('escalates contributions when asked', () => {
    const flat = projectPension({ currentPot: 0, annualContribution: 1000, years: 5, realGrowthPercent: 0 });
    const rising = projectPension({
      currentPot: 0, annualContribution: 1000, years: 5, realGrowthPercent: 0,
      contributionGrowthPercent: 10,
    });
    expect(rising.finalPot).toBeGreaterThan(flat.finalPot);
  });

  it('treats a negative pot or contribution as zero rather than draining it', () => {
    const p = projectPension({ currentPot: -500, annualContribution: -100, years: 3, realGrowthPercent: 5 });
    expect(p.finalPot).toBe(0);
    expect(p.totalGrowth).toBe(0);
    expect(p.years.every(y => y.growth === 0)).toBe(true);
  });

  it('rounds a fractional term down rather than part-projecting a year', () => {
    const a = projectPension({ currentPot: 0, annualContribution: 100, years: 2.9, realGrowthPercent: 0 });
    const b = projectPension({ currentPot: 0, annualContribution: 100, years: 2, realGrowthPercent: 0 });
    expect(a.finalPot).toBe(b.finalPot);
  });

  it('derives income from the pot at the stated withdrawal rate', () => {
    const p = projectPension({ currentPot: 500000, annualContribution: 0, years: 0, realGrowthPercent: 0 });
    expect(p.sustainableAnnualIncome).toBe(500000 * (SAFE_WITHDRAWAL_PERCENT / 100));
  });

  it('gives the same answer twice', () => {
    const i = { currentPot: 1234, annualContribution: 567, years: 20, realGrowthPercent: 4.5 };
    expect(projectPension(i)).toEqual(projectPension(i));
  });
});

describe('annualPensionContribution', () => {
  it('adds employee and employer shares', () => {
    expect(annualPensionContribution(50000, 5, 4)).toBe(4500);
  });

  it('is zero when nothing is contributed', () => {
    expect(annualPensionContribution(50000, 0, 0)).toBe(0);
  });
});

describe('UK State Pension & private pension rules', () => {
  it('derives State Pension age and private access age from birth year', () => {
    expect(ukStatePensionAge(1958)).toBe(66);
    expect(ukStatePensionAge(1970)).toBe(67);
    expect(ukStatePensionAge(1998)).toBe(68);
    expect(ukStatePensionAge(null)).toBe(68);
    expect(ukPrivatePensionAccessAge(1970)).toBe(55);
    expect(ukPrivatePensionAccessAge(1971)).toBe(55);
    expect(ukPrivatePensionAccessAge(1972)).toBe(57);
    expect(ukPrivatePensionAccessAge(null)).toBe(57);
  });

  it('calculates new State Pension pro-rata between 10 and 35 NI years', () => {
    expect(ukStatePensionEstimate(9)).toMatchObject({ eligible: false, annual: 0, weekly: 0 });
    expect(ukStatePensionEstimate(35)).toMatchObject({
      eligible: true,
      full: true,
      weekly: UK_STATE_PENSION_WEEKLY,
      annual: UK_STATE_PENSION_ANNUAL,
    });
    expect(ukStatePensionEstimate(40).qualifyingYears).toBe(35);
    const half = ukStatePensionEstimate(17.9);
    expect(half.qualifyingYears).toBe(17);
    expect(half.eligible).toBe(true);
    expect(half.full).toBe(false);
    expect(half.annual).toBeCloseTo((17 / 35) * UK_STATE_PENSION_ANNUAL, 2);
  });

  it('caps the 25% tax-free lump sum at the UK Lump Sum Allowance', () => {
    expect(ukTaxFreeLumpSum(400_000)).toBe(100_000);
    expect(ukTaxFreeLumpSum(2_000_000)).toBe(UK_PENSION_LUMP_SUM_ALLOWANCE);
    expect(ukTaxFreeLumpSum(-100)).toBe(0);
  });

  it('counts distinct UK tax years in payslips meeting the NI Lower Earnings Limit', () => {
    const slips = [
      // 2025/26: two slips summing above LEL -> counts as 1 year
      { payDate: '2025-11-30', gross: 4000 },
      { payDate: '2026-03-31', gross: 3000 },
      // 2026/27: single slip above LEL -> counts as 1 year
      { payDate: '2026-06-30', gross: UK_NI_LOWER_EARNINGS_LIMIT },
      // 2024/25: below LEL -> does not count
      { payDate: '2024-08-31', gross: 1200 },
      // 2027/28: enough for 2026/27, but under its own limit -> does not count
      { payDate: '2027-06-30', gross: UK_NI_LOWER_EARNINGS_LIMIT },
      // Malformed date -> ignored
      { payDate: '', gross: 10000 },
    ];
    expect(qualifyingNiYearsFromPayslips(slips)).toBe(2);
    expect(qualifyingNiYearsFromPayslips([])).toBe(0);
  });
});
