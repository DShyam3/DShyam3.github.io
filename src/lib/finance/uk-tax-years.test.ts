import { describe, expect, it } from 'vitest';
import { calculateUkTax, ukMarginalBands, UK_STANDARD_TAX_INPUT } from './uk-tax-calculator';
import { exactTaxYearOf, UK_TAX_YEARS, ukTaxRules, ukTaxYearLabel } from './uk-tax-years';

const plain = { ...UK_STANDARD_TAX_INPUT, pensionShare: 0 };
const at = (taxYear: number, income: number, more = {}) => calculateUkTax({ ...plain, income, taxYear, ...more });

describe('which year is in force', () => {
  it('moves on by itself on 6 April', () => {
    expect(ukTaxRules(exactTaxYearOf(new Date(2027, 3, 5))).loanFrom.plan1).toBe(26_900);
    expect(ukTaxRules(exactTaxYearOf(new Date(2027, 3, 6))).loanFrom.plan1).toBe(28_005);
    expect(ukTaxYearLabel(exactTaxYearOf(new Date(2027, 3, 6)))).toBe('2027/28');
    expect(ukTaxYearLabel(2099)).toBe('2099/00');
  });
  it('keeps the last year it knows, and says so, once that year is over', () => {
    const last = UK_TAX_YEARS[UK_TAX_YEARS.length - 1]!;
    expect(ukTaxRules(last + 3)).toEqual(ukTaxRules(last));
    expect(ukTaxRules(last + 3).taxYear).toBe(last);
    expect(ukTaxRules(2015).taxYear).toBe(2020);
    expect(ukTaxRules(NaN).taxYear).toBe(exactTaxYearOf(new Date()));
  });
});

describe('every year held', () => {
  it('has no gap, bands in order and a last band without a limit', () => {
    expect(UK_TAX_YEARS).toEqual(UK_TAX_YEARS.map((_, i) => 2020 + i));
    for (const year of UK_TAX_YEARS) {
      const { bands, ni, charge } = ukTaxRules(year);
      for (const list of Object.values(bands)) {
        expect(list.every((b, i) => i === 0 || (b.limit > list[i - 1]!.limit && b.rate > list[i - 1]!.rate))).toBe(true);
        expect(list[list.length - 1]!.limit).toBe(Infinity);
      }
      expect(ni.from).toBeLessThan(ni.upperFrom);
      expect(charge.to).toBeGreaterThan(charge.from);
    }
  });
  it('gives a year 53 benefit weeks only when it holds 53 Mondays', () => {
    for (const year of UK_TAX_YEARS) {
      let mondays = 0;
      for (const d = new Date(year, 3, 6); d < new Date(year + 1, 3, 6); d.setDate(d.getDate() + 1)) if (d.getDay() === 1) mondays += 1;
      expect([year, ukTaxRules(year).childBenefitWeeks]).toEqual([year, mondays]);
    }
  });
});

describe('a £30,000 salary under each year', () => {
  // Income tax is 20% above the allowance; National Insurance the year's rate above its own start.
  it.each([
    [2020, 3_500, 2_460],
    [2021, 3_486, 2_451.84],
    [2022, 3_486, 2_303.11],
    [2023, 3_486, 2_004.45],
    [2024, 3_486, 1_394.4],
    [2027, 3_486, 1_394.4],
  ])('%i takes £%d tax and £%d National Insurance', (year, tax, ni) => {
    const r = at(year, 30_000);
    expect(r.incomeTax).toBeCloseTo(tax, 2);
    expect(r.nationalInsurance).toBeCloseTo(ni, 2);
  });
});

describe('rules that moved', () => {
  it('starts the 45% rate at £150,000 until April 2023', () => {
    expect(at(2023, 150_000).incomeTax - at(2022, 150_000).incomeTax).toBeCloseTo((150_000 - 125_140) * 0.05, 2);
  });
  it('charges child benefit from £50,000 at 1% a £100 until April 2024, then from £60,000 at 1% a £200', () => {
    expect(at(2023, 55_000, { children: 1 }).childBenefitCharge).toBeCloseTo(24 * 52 * 0.5, 2);
    expect(at(2024, 55_000, { children: 1 }).childBenefitCharge).toBe(0);
    expect(at(2024, 70_000, { children: 1 }).childBenefitCharge).toBeCloseTo(25.6 * 52 * 0.5, 2);
  });
  it('repays each loan plan over that year’s threshold, and Plan 5 only from 2026', () => {
    expect(at(2025, 40_000, { undergradPlan: 'plan2' }).studentLoan).toBeCloseTo((40_000 - 28_470) * 0.09, 2);
    expect(at(2027, 40_000, { undergradPlan: 'plan5' }).studentLoan).toBeCloseTo((40_000 - 26_025) * 0.09, 2);
    expect(at(2025, 40_000, { undergradPlan: 'plan5' }).studentLoan).toBe(0);
  });
  it('puts marginal bands where that year’s thresholds are', () => {
    const starts = ukMarginalBands({ ...plain, taxYear: 2022, undergradPlan: 'plan2' }, { maxIncome: 200_000 }).map(b => Math.round(b.from));
    expect(starts).toEqual([0, 11_908, 12_570, 27_295, 50_270, 100_000, 125_140, 150_000]);
  });
});
