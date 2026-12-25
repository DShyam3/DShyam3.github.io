import { taxYearOf, type Payslip } from './payslip';
import { UK_RULES_NOW, ukTaxRules } from './uk-tax-years';

/**
 * What the pension is on course to be worth.
 *
 * Deliberately projected in **today's money**: the growth rate taken here is
 * real, meaning net of inflation, so £500,000 in forty years means £500,000 of
 * today's spending power rather than a nominal figure that sounds impressive
 * and buys a fraction of it. Nominal projections are the single most misleading
 * number in consumer pension tooling.
 *
 * Pure, like everything here — no clock, no rates fetched, every assumption an
 * argument the caller has to state and the UI can show.
 */

export interface PensionInputs {
  /** What the pot holds today. */
  currentPot: number;
  /** Everything going in each year: employee, employer and any salary sacrifice. */
  annualContribution: number;
  /** Years until the pot is drawn. */
  years: number;
  /**
   * Annual growth **after inflation**, as a percentage. 5 means 5% real.
   * A long-run global equity assumption is around 4-5% real; anything above
   * that is optimism rather than planning.
   */
  realGrowthPercent: number;
  /** Yearly increase in contributions, as a percentage. 0 keeps them flat. */
  contributionGrowthPercent?: number;
  /** Anything else paid in, by year from now: [0] is the first. Nothing when left out. */
  extraByYear?: readonly number[];
}

export interface PensionYear {
  /** Years from now: 0 is today. */
  year: number;
  /** Pot at the end of that year, in today's money. */
  pot: number;
  /** Everything paid in up to and including that year. */
  contributed: number;
  /** Pot less contributions: what growth added. */
  growth: number;
}

export interface PensionProjection {
  years: PensionYear[];
  finalPot: number;
  totalContributed: number;
  totalGrowth: number;
  /**
   * A common rule of thumb for what a pot sustains annually without running
   * out. Stated as an assumption, not a promise.
   */
  sustainableAnnualIncome: number;
}

/** The withdrawal rate the income figure uses, as a percentage. */
export const SAFE_WITHDRAWAL_PERCENT = 4;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Projects the pot year by year.
 *
 * Contributions are added at the end of each year and growth applied to the
 * opening balance, which is the conservative convention: assuming a full year
 * of growth on money paid in monthly would overstate the result.
 */
export const projectPension = (inputs: PensionInputs): PensionProjection => {
  const years = Math.max(0, Math.floor(inputs.years));
  const growth = inputs.realGrowthPercent / 100;
  const contributionGrowth = (inputs.contributionGrowthPercent ?? 0) / 100;

  const points: PensionYear[] = [];
  const startingPot = Math.max(0, inputs.currentPot);
  let pot = startingPot;
  let contributed = 0;
  let yearlyContribution = Math.max(0, inputs.annualContribution);

  points.push({ year: 0, pot: round2(pot), contributed: 0, growth: 0 });

  for (let y = 1; y <= years; y++) {
    const paidIn = yearlyContribution + Math.max(0, inputs.extraByYear?.[y - 1] ?? 0);
    pot = pot * (1 + growth) + paidIn;
    contributed += paidIn;
    points.push({
      year: y,
      pot: round2(pot),
      contributed: round2(contributed),
      growth: round2(pot - startingPot - contributed),
    });
    yearlyContribution *= 1 + contributionGrowth;
  }

  const finalPot = points[points.length - 1].pot;
  return {
    years: points,
    finalPot,
    totalContributed: round2(contributed),
    totalGrowth: round2(finalPot - startingPot - contributed),
    sustainableAnnualIncome: round2((finalPot * SAFE_WITHDRAWAL_PERCENT) / 100),
  };
};

/** Employee plus employer contributions for a salary, as an annual figure. */
export const annualPensionContribution = (
  grossSalary: number,
  personalPercent: number,
  employerPercent: number,
): number => round2(grossSalary * ((personalPercent + employerPercent) / 100));

/** Full UK new State Pension weekly rate (£/week), this tax year. */
export const UK_STATE_PENSION_WEEKLY = UK_RULES_NOW.statePensionWeekly;
/** Full UK new State Pension annual rate (52 weeks, in today's money). */
export const UK_STATE_PENSION_ANNUAL = round2(UK_STATE_PENSION_WEEKLY * 52);
/** Minimum National Insurance qualifying years to receive any new State Pension. */
export const UK_STATE_PENSION_MIN_YEARS = 10;
/** Qualifying years needed for the full new State Pension. */
export const UK_STATE_PENSION_FULL_YEARS = 35;
/** UK NI Lower Earnings Limit (£/year) to earn a qualifying year, this tax year. */
export const UK_NI_LOWER_EARNINGS_LIMIT = UK_RULES_NOW.lowerEarningsLimit;
/** UK Lump Sum Allowance: maximum 25% tax-free cash across private pensions. */
export const UK_PENSION_LUMP_SUM_ALLOWANCE = 268_275;
/** Pot size at which 25% reaches the £268,275 Lump Sum Allowance (£1,073,100). */
export const UK_PENSION_LSA_POT_EQUIVALENT = UK_PENSION_LUMP_SUM_ALLOWANCE * 4;
/** Standard UK pension Annual Allowance (£/tax year, employee + employer + tax relief). */
export const UK_PENSION_ANNUAL_ALLOWANCE = 60_000;
/** Money Purchase Annual Allowance once taxable DC pension is flexibly accessed. */
export const UK_PENSION_MPAA = 10_000;

export interface StatePensionEstimate {
  qualifyingYears: number;
  weekly: number;
  annual: number;
  monthly: number;
  eligible: boolean;
  full: boolean;
}

/**
 * Planning-level UK State Pension age from birth year.
 * Current legislation puts pre-1960 at 66, 1960–1976 at 67, and 1977+ at 68.
 */
export const ukStatePensionAge = (birthYear: number | null): number => {
  if (birthYear === null || !Number.isFinite(birthYear)) return 68;
  if (birthYear < 1960) return 66;
  if (birthYear <= 1976) return 67;
  return 68;
};

/**
 * UK Normal Minimum Pension Age for private/workplace pensions.
 * Rises from 55 to 57 on 6 April 2028 (affecting anyone born after 1971).
 */
export const ukPrivatePensionAccessAge = (birthYear: number | null): number => {
  if (birthYear !== null && Number.isFinite(birthYear) && birthYear <= 1971) return 55;
  return 57;
};

/** Pro-rata UK new State Pension estimate from NI qualifying years (0–35). */
export const ukStatePensionEstimate = (qualifyingYears: number): StatePensionEstimate => {
  const clamped = Number.isFinite(qualifyingYears)
    ? Math.max(0, Math.min(UK_STATE_PENSION_FULL_YEARS, Math.floor(qualifyingYears)))
    : 0;
  if (clamped < UK_STATE_PENSION_MIN_YEARS) {
    return { qualifyingYears: clamped, weekly: 0, annual: 0, monthly: 0, eligible: false, full: false };
  }
  const ratio = clamped / UK_STATE_PENSION_FULL_YEARS;
  const weekly = round2(UK_STATE_PENSION_WEEKLY * ratio);
  const annual = round2(UK_STATE_PENSION_ANNUAL * ratio);
  return {
    qualifyingYears: clamped,
    weekly,
    annual,
    monthly: round2(annual / 12),
    eligible: true,
    full: clamped >= UK_STATE_PENSION_FULL_YEARS,
  };
};

/** Maximum 25% tax-free lump sum from a private pension pot, capped at the UK Lump Sum Allowance. */
export const ukTaxFreeLumpSum = (pot: number): number =>
  round2(Math.min(Math.max(0, pot) * 0.25, UK_PENSION_LUMP_SUM_ALLOWANCE));

/**
 * Counts distinct UK tax years in `payslips` whose combined gross pay meets the
 * year's NI Lower Earnings Limit. Only sees years with stored payslips —
 * earlier jobs and NI credits are not visible here.
 */
export const qualifyingNiYearsFromPayslips = (
  payslips: readonly Pick<Payslip, 'payDate' | 'gross'>[],
): number => {
  const grossByTaxYear = new Map<number, number>();
  for (const p of payslips) {
    const ty = taxYearOf(p.payDate);
    if (Number.isNaN(ty)) continue;
    grossByTaxYear.set(ty, (grossByTaxYear.get(ty) ?? 0) + Math.max(0, p.gross));
  }
  let qualifying = 0;
  for (const [year, totalGross] of grossByTaxYear) {
    if (totalGross >= ukTaxRules(year).lowerEarningsLimit) qualifying += 1;
  }
  return qualifying;
};
