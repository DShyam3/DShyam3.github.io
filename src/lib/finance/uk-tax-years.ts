/**
 * The UK's pay rules for each tax year from 2020/21, and which year is in force.
 *
 * One row a year, so a new year is one row and the app moves to it by itself on 6 April. Add the next
 * one each December, once the Budget (gov.uk, "Annex A: rates and allowances") and the Scottish Budget
 * are out. Past the last row the last row carries on, and says which year it is.
 *
 * Sources, all read on 2026-12-24: gov.uk "Rates and thresholds for employers" for each year to 2026/27,
 * Budget 2026 Annex A, the student loan threshold notices of 10 August and 12 November 2026, the Low Pay
 * Commission's 2027 rates, DWP's benefit and pension rates, and the Scottish Budget 2027 to 2028.
 *
 * Pure but for one clock read, `UK_TAX_YEAR`, made when the app loads.
 */

export type UkTaxRegion = 'rUK' | 'scotland';
export type UkUndergradPlan = 'none' | 'plan1' | 'plan2' | 'plan4' | 'plan5';

/** The income tax bands of either region: rUK has basic, higher and additional; Scotland the other four as well. */
export type UkIncomeTaxBandName =
  | 'starter'
  | 'basic'
  | 'intermediate'
  | 'higher'
  | 'advanced'
  | 'top'
  | 'additional';

export interface UkTaxBand {
  name: UkIncomeTaxBandName;
  /** Cumulative upper limit on taxable income. */
  limit: number;
  rate: number;
}

/** What differs between years. Amounts are £/yr unless they say otherwise. */
interface YearRow {
  personalAllowance: number;
  /** On taxable income, lowest first; the last limit is Infinity. */
  bands: Record<UkTaxRegion, UkTaxBand[]>;
  /** Employee National Insurance. HMRC's whole-year average where it changed during the year. */
  ni: { from: number; upperFrom: number; main: number; upper: number };
  /** Self-employed National Insurance, over the same thresholds. */
  class4: { main: number; upper: number };
  /** Plan 5 repays from April 2026. */
  loanFrom: Record<Exclude<UkUndergradPlan, 'none'>, number>;
  /** Plans whose `loanFrom` only stands in for a figure still to come, so projections do not hold it. */
  notAnnounced?: readonly Exclude<UkUndergradPlan, 'none'>[];
  /** £ a week for the first child and each other one. */
  childBenefit: { first: number; further: number };
  /** Mondays in the tax year. */
  childBenefitWeeks: number;
  /** The High Income Child Benefit Charge. */
  charge: { from: number; to: number };
  marriageAllowance: number;
  autoEnrolmentTo: number;
  /** What to earn in the year for it to count toward the State Pension. */
  lowerEarningsLimit: number;
  /** £ a week, the full new State Pension. */
  statePensionWeekly: number;
  /** £ an hour, the National Living Wage from 1 April. */
  livingWage: number;
  /** What a table of whole-year figures cannot show. */
  note?: string;
}

export interface UkTaxRules extends YearRow {
  /** The year these rules are for, as the year it starts in. */
  taxYear: number;
}

const england = (basicTo: number, higherTo: number): UkTaxBand[] => [
  { name: 'basic', limit: basicTo, rate: 0.2 },
  { name: 'higher', limit: higherTo, rate: 0.4 },
  { name: 'additional', limit: Infinity, rate: 0.45 },
];

const scotland = (starterTo: number, basicTo: number, intermediateTo: number, rest: UkTaxBand[]): UkTaxBand[] => [
  { name: 'starter', limit: starterTo, rate: 0.19 },
  { name: 'basic', limit: basicTo, rate: 0.2 },
  { name: 'intermediate', limit: intermediateTo, rate: 0.21 },
  ...rest,
];
const higherAndTop = (higherTo: number, higher: number, top: number): UkTaxBand[] => [
  { name: 'higher', limit: higherTo, rate: higher },
  { name: 'top', limit: Infinity, rate: top },
];
/** From 2024/25. */
const WITH_ADVANCED: UkTaxBand[] = [
  { name: 'higher', limit: 62_430, rate: 0.42 },
  { name: 'advanced', limit: 125_140, rate: 0.45 },
  { name: 'top', limit: Infinity, rate: 0.48 },
];

const YEARS: Record<number, YearRow> = {
  2020: {
    personalAllowance: 12_500,
    bands: { rUK: england(37_500, 150_000), scotland: scotland(2_085, 12_658, 30_930, higherAndTop(150_000, 0.41, 0.46)) },
    ni: { from: 9_500, upperFrom: 50_000, main: 0.12, upper: 0.02 },
    class4: { main: 0.09, upper: 0.02 },
    // Scottish loans repaid as Plan 1 until Plan 4 began in April 2021.
    loanFrom: { plan1: 19_390, plan2: 26_575, plan4: 19_390, plan5: Infinity },
    childBenefit: { first: 21.05, further: 13.95 }, childBenefitWeeks: 53, charge: { from: 50_000, to: 60_000 },
    marriageAllowance: 1_250, autoEnrolmentTo: 50_000, lowerEarningsLimit: 6_240, statePensionWeekly: 175.2, livingWage: 8.72,
  },
  2021: {
    personalAllowance: 12_570,
    bands: { rUK: england(37_700, 150_000), scotland: scotland(2_097, 12_726, 31_092, higherAndTop(150_000, 0.41, 0.46)) },
    ni: { from: 9_568, upperFrom: 50_270, main: 0.12, upper: 0.02 },
    class4: { main: 0.09, upper: 0.02 },
    loanFrom: { plan1: 19_895, plan2: 27_295, plan4: 25_000, plan5: Infinity },
    childBenefit: { first: 21.15, further: 14 }, childBenefitWeeks: 52, charge: { from: 50_000, to: 60_000 },
    marriageAllowance: 1_260, autoEnrolmentTo: 50_270, lowerEarningsLimit: 6_240, statePensionWeekly: 179.6, livingWage: 8.91,
  },
  2022: {
    personalAllowance: 12_570,
    bands: { rUK: england(37_700, 150_000), scotland: scotland(2_162, 13_118, 31_092, higherAndTop(150_000, 0.41, 0.46)) },
    ni: { from: 11_908, upperFrom: 50_270, main: 0.1273, upper: 0.0273 },
    class4: { main: 0.0973, upper: 0.0273 },
    loanFrom: { plan1: 20_195, plan2: 27_295, plan4: 25_375, plan5: Infinity },
    childBenefit: { first: 21.8, further: 14.45 }, childBenefitWeeks: 52, charge: { from: 50_000, to: 60_000 },
    marriageAllowance: 1_260, autoEnrolmentTo: 50_270, lowerEarningsLimit: 6_396, statePensionWeekly: 185.15, livingWage: 9.5,
    note: 'National Insurance was 13.25% until 5 November, then 12%, and began at £9,880 until 5 July, then £12,570. These are HMRC’s averages for the year.',
  },
  2023: {
    personalAllowance: 12_570,
    bands: { rUK: england(37_700, 125_140), scotland: scotland(2_162, 13_118, 31_092, higherAndTop(125_140, 0.42, 0.47)) },
    ni: { from: 12_570, upperFrom: 50_270, main: 0.115, upper: 0.02 },
    class4: { main: 0.09, upper: 0.02 },
    loanFrom: { plan1: 22_015, plan2: 27_295, plan4: 27_660, plan5: Infinity },
    childBenefit: { first: 24, further: 15.9 }, childBenefitWeeks: 52, charge: { from: 50_000, to: 60_000 },
    marriageAllowance: 1_260, autoEnrolmentTo: 50_270, lowerEarningsLimit: 6_396, statePensionWeekly: 203.85, livingWage: 10.42,
    note: 'National Insurance was 12% until 5 January, then 10%. 11.5% is HMRC’s average for the year.',
  },
  2024: {
    personalAllowance: 12_570,
    bands: { rUK: england(37_700, 125_140), scotland: scotland(2_306, 13_991, 31_092, WITH_ADVANCED) },
    ni: { from: 12_570, upperFrom: 50_270, main: 0.08, upper: 0.02 },
    class4: { main: 0.06, upper: 0.02 },
    loanFrom: { plan1: 24_990, plan2: 27_295, plan4: 31_395, plan5: Infinity },
    childBenefit: { first: 25.6, further: 16.95 }, childBenefitWeeks: 52, charge: { from: 60_000, to: 80_000 },
    marriageAllowance: 1_260, autoEnrolmentTo: 50_270, lowerEarningsLimit: 6_396, statePensionWeekly: 221.2, livingWage: 11.44,
  },
  2025: {
    personalAllowance: 12_570,
    bands: { rUK: england(37_700, 125_140), scotland: scotland(2_827, 14_921, 31_092, WITH_ADVANCED) },
    ni: { from: 12_570, upperFrom: 50_270, main: 0.08, upper: 0.02 },
    class4: { main: 0.06, upper: 0.02 },
    loanFrom: { plan1: 26_065, plan2: 28_470, plan4: 32_745, plan5: Infinity },
    childBenefit: { first: 26.05, further: 17.25 }, childBenefitWeeks: 52, charge: { from: 60_000, to: 80_000 },
    marriageAllowance: 1_260, autoEnrolmentTo: 50_270, lowerEarningsLimit: 6_500, statePensionWeekly: 230.25, livingWage: 12.21,
  },
  2026: {
    personalAllowance: 12_570,
    bands: { rUK: england(37_700, 125_140), scotland: scotland(3_967, 16_956, 31_092, WITH_ADVANCED) },
    ni: { from: 12_570, upperFrom: 50_270, main: 0.08, upper: 0.02 },
    class4: { main: 0.06, upper: 0.02 },
    loanFrom: { plan1: 26_900, plan2: 29_385, plan4: 33_795, plan5: 25_000 },
    childBenefit: { first: 27.05, further: 17.9 }, childBenefitWeeks: 53, charge: { from: 60_000, to: 80_000 },
    marriageAllowance: 1_260, autoEnrolmentTo: 50_270, lowerEarningsLimit: 6_708, statePensionWeekly: 241.3, livingWage: 12.71,
  },
  2027: {
    personalAllowance: 12_570,
    // Scotland's bands still need the Scottish Parliament's vote, as every year's do.
    bands: { rUK: england(37_700, 125_140), scotland: scotland(4_106, 17_547, 31_092, WITH_ADVANCED) },
    ni: { from: 12_570, upperFrom: 50_270, main: 0.08, upper: 0.02 },
    class4: { main: 0.06, upper: 0.02 },
    // shortcut: Plan 4 is not announced, so it stays at 2026/27's; put the real one in when it is.
    loanFrom: { plan1: 28_005, plan2: 29_385, plan4: 33_795, plan5: 26_025 },
    notAnnounced: ['plan4'],
    childBenefit: { first: 28, further: 18.55 }, childBenefitWeeks: 52, charge: { from: 60_000, to: 80_000 },
    marriageAllowance: 1_260, autoEnrolmentTo: 50_270, lowerEarningsLimit: 6_916, statePensionWeekly: 250.7, livingWage: 13.21,
    note: 'The Plan 4 loan threshold is not announced, so 2026/27’s stands in for it, and Scotland’s bands still need its Parliament’s vote. Tax on savings interest is to be 24%, 44% and 49%, up from 20%, 40% and 45%. The app does not work that tax out.',
  },
};

/** The years with rules, oldest first. */
export const UK_TAX_YEARS: readonly number[] = Object.keys(YEARS).map(Number).sort((a, b) => a - b);

/** The rules for the tax year starting in `year`. Outside the years held, the nearest one's, and for no year at all the one in force; `taxYear` says which. */
export const ukTaxRules = (year: number): UkTaxRules => {
  const first = UK_TAX_YEARS[0]!;
  const last = UK_TAX_YEARS[UK_TAX_YEARS.length - 1]!;
  const taxYear = Math.min(last, Math.max(first, Math.floor(Number.isFinite(year) ? year : exactTaxYearOf(new Date()))));
  return { ...YEARS[taxYear]!, taxYear };
};

/**
 * Exact UK tax year of a date: on or after 6 April of year Y is tax year Y, before it is Y-1.
 * The student loan simulator buckets by calendar month instead (`taxYearOf` there, from 1 April).
 */
export const exactTaxYearOf = (date: Date): number =>
  (date >= new Date(date.getFullYear(), 3, 6) ? date.getFullYear() : date.getFullYear() - 1);

/** 2026 as "2026/27". */
export const ukTaxYearLabel = (year: number): string => `${year}/${String(year + 1).slice(2)}`;

/** The rules in force. Read once, when the app loads: a tab left open over 5 April moves on at its next load. */
export const UK_RULES_NOW: UkTaxRules = ukTaxRules(exactTaxYearOf(new Date()));
