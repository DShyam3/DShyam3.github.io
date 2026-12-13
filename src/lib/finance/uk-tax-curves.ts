/**
 * Marginal bands: the ranges of income across which every marginal rate is constant.
 *
 * Pure; see REHAUL_PLAN.md 7.I. Re-exported from `./uk-tax-calculator`.
 */

import {
  _ukTaxInternals,
  type _UkTaxBand,
  type _UkTaxMarginalReading,
  type _UkTaxResolved,
  type UkIncomeTaxBandName,
  type UkMarginalRates,
  type UkTaxInput,
  type UkTaxRegion,
} from './uk-tax-core';

/** A range of `income` over which every marginal rate is constant. */
export interface UkMarginalBand extends UkMarginalRates {
  /** £/yr where this band starts. */
  from: number;
  /** £/yr where the next band starts; `maxIncome` for the last one. */
  to: number;
  /** The income tax band the next pound of taxable income falls in here; null when that pound pays no income tax (inside the allowance, or while marriage allowance relief still absorbs it). */
  incomeTaxBand: UkIncomeTaxBandName | null;
  /** True while the £100,000 taper is withdrawing personal allowance here, so the band rate is stretched by 1 + taper rate (before any pension share's effect). */
  allowanceTapering: boolean;
}

/** Taxable income at which `taxOnBands(taxable, bands)` reaches `targetTax`. */
const taxableAtTax = (targetTax: number, bands: _UkTaxBand[]): number => {
  if (targetTax <= 0) return 0;
  let remaining = targetTax;
  let lower = 0;
  for (const band of bands) {
    const width = band.limit - lower;
    const maxTax = width * band.rate;
    if (remaining <= maxTax) {
      return band.rate > 0 ? lower + remaining / band.rate : lower;
    }
    remaining -= maxTax;
    lower = band.limit;
  }
  return lower;
};

/**
 * Total-income (`pay + bik`) points where marginal income tax changes, given a
 * fixed `allowance` and fixed `rasGross`.
 */
const totalIncomeTaxThresholds = (
  allowance: number,
  rasGross: number,
  region: UkTaxRegion,
  marriageAllowanceEligible: boolean,
): number[] => {
  const bands = _ukTaxInternals.bandsFor(region, rasGross);
  const taperStartTotal = _ukTaxInternals.RULES.taperStart + rasGross;
  const taperEndTotal = taperStartTotal + allowance / _ukTaxInternals.RULES.taperRate;
  const thresholds: number[] = [];

  if (allowance > 0) {
    thresholds.push(taperStartTotal, taperEndTotal);
  }

  const taxableTargets: number[] = [];
  if (allowance > 0) {
    taxableTargets.push(0);
  }
  if (marriageAllowanceEligible) {
    taxableTargets.push(taxableAtTax(_ukTaxInternals.RULES.marriageAllowanceReduction, bands));
  }
  for (const band of bands) {
    if (Number.isFinite(band.limit)) {
      taxableTargets.push(band.limit);
    }
  }

  for (const target of taxableTargets) {
    const preTaper = allowance + target;
    if (preTaper <= taperStartTotal) {
      thresholds.push(preTaper);
    }
    if (allowance > 0) {
      const inTaper = (target + allowance + _ukTaxInternals.RULES.taperRate * taperStartTotal) / (1 + _ukTaxInternals.RULES.taperRate);
      if (inTaper > taperStartTotal && inTaper < taperEndTotal) {
        thresholds.push(inTaper);
      }
    }
    if (target >= taperEndTotal) {
      thresholds.push(target);
    }
  }

  return thresholds;
};

/** NI and active student-loan thresholds on `contributionBase`. */
const niAndLoanThresholds = (r: _UkTaxResolved): number[] => {
  const out: number[] = [_ukTaxInternals.RULES.niLower, _ukTaxInternals.RULES.niUpper];
  if (r.plan !== 'none') {
    out.push(_ukTaxInternals.RULES.undergradThreshold[r.plan]);
  }
  if (r.postgrad) {
    out.push(_ukTaxInternals.RULES.postgradThreshold);
  }
  return out;
};

/** Two candidate breakpoints closer than this (£) are the same breakpoint, as is one this close to either end. */
const BREAKPOINT_TOLERANCE = 1e-6;

const sameMarginalRates = (a: UkMarginalRates, b: UkMarginalRates): boolean =>
  Math.abs(a.incomeTax - b.incomeTax) <= _ukTaxInternals.RATE_TOLERANCE &&
  Math.abs(a.nationalInsurance - b.nationalInsurance) <= _ukTaxInternals.RATE_TOLERANCE &&
  Math.abs(a.studentLoan - b.studentLoan) <= _ukTaxInternals.RATE_TOLERANCE &&
  Math.abs(a.postgradLoan - b.postgradLoan) <= _ukTaxInternals.RATE_TOLERANCE &&
  Math.abs(a.childBenefitCharge - b.childBenefitCharge) <= _ukTaxInternals.RATE_TOLERANCE;

/** Whether a reading is the one the band before it already describes: the same rates, band and taper state. */
const sameReading = (band: UkMarginalBand, reading: _UkTaxMarginalReading): boolean =>
  sameMarginalRates(band, reading.rates) &&
  band.incomeTaxBand === reading.incomeTaxBand &&
  band.allowanceTapering === reading.allowanceTapering;

/**
 * The ranges of `income`, from 0 up to `maxIncome`, across which every marginal
 * rate of `ukMarginalRates` is constant: the steps of the marginal rate as
 * `income` rises, said once instead of read back off sampled points. Only
 * `income` varies, and a pension share with it; everything else is held as
 * entered, as `calculateUkTax` takes it.
 * Bands are contiguous, the first starts at 0 and the last ends at
 * `maxIncome`; adjacent bands never match in all five component rates, income
 * tax band and taper state together.
 *
 * Each band also says which income tax band it sits in (`incomeTaxBand`, null
 * where the next pound pays no income tax) and whether the £100,000 allowance
 * taper is running (`allowanceTapering`). Both are read at the very point the
 * rates are, by the same `readMarginal`, so a band cannot show a rate its flags
 * do not explain: with no pension share, a tapering band's income tax rate is
 * its band's rate times `1 + UK_ALLOWANCE_TAPER_RATE`. A share under salary
 * sacrifice or net pay lowers every rate it reaches by the part of the pound
 * it takes, and under relief at source moves that part of a higher-rate pound
 * into the basic band. Both are part of what makes two adjacent
 * intervals one band.
 *
 * The breakpoints are found analytically, in income space, and the rates are
 * then read from `ukMarginalRates` itself at the middle of each interval
 * between them, so the bands cannot disagree with `ukMarginalRates`.
 * Intervals whose rates match are merged, which is what makes generating too
 * many breakpoints harmless and generating too few the bug to avoid. A
 * breakpoint is a threshold on income itself or on income less the pension
 * (which `incomeLeaving` moves back onto income, a fixed sum by adding it and
 * a share by undoing the share), so each is shifted from the quantity it is a
 * threshold on back to `income`:
 *
 * - Income tax thresholds are on total income (pay plus benefits in kind), and
 *   pay is `income` less the pension under salary sacrifice and net pay, so
 *   each is on income less the pension once the benefits in kind are taken
 *   off. Under relief at source the contribution does not come off pay but
 *   stretches the bands and moves the taper start by exactly as much, which
 *   `totalIncomeTaxThresholds` takes as its gross argument for a fixed sum, so
 *   the same holds less that stretch. The exceptions are the thresholds below
 *   the first stretched band (the allowance, marriage allowance's reach and
 *   Scotland's starter band), which relief at source leaves on income itself;
 *   with a share they are added again, unshifted before the taper and, for a
 *   stated allowance large enough to reach them inside it, solved there with
 *   the allowance falling as the pension lowers adjusted net income. Marriage
 *   allowance eligibility is pinned
 *   per income and can be either, so both sets are used.
 * - National Insurance and student loan thresholds are on pay for contributions,
 *   which only salary sacrifice reduces: on income less the pension under
 *   sacrifice, and on income itself otherwise.
 * - The child benefit charge thresholds are on adjusted net income, which is
 *   income less the pension plus the benefits in kind under every method.
 * - A pension share on qualifying earnings changes how much of each pound it
 *   takes at the lower and upper limits, so both are breakpoints too.
 * - Below the fixed sum it is capped at `income`, so the pension is not the
 *   one the thresholds above assume (the whole of it already made) and a second
 *   set is added: where the pension is first paid in full, the tax thresholds with nothing
 *   shifted but the benefits in kind, and the NI and loan thresholds on income
 *   as it stands. The rate is continuous across the contribution, so these
 *   mostly repeat a threshold already found and the merge discards them. The
 *   exception is relief at source: there adjusted net income is the benefits in
 *   kind alone, so the allowance in force is the one tapered at that figure and
 *   not the stated one, and the unstretched Scottish starter band is crossed at
 *   the income that adds up to it. That only differs when benefits in kind
 *   taper the allowance, and the crossing is only above zero for a stated
 *   allowance of about £96,000 or more, but there the totals-based thresholds
 *   miss it.
 *
 * Each rate is a one-pound difference, so one read within £1 below a breakpoint
 * straddles it and is a blend of two bands. An interval narrower than £2 is
 * therefore read as far right in it as lets the pound end at its edge, rather
 * than at its middle. One narrower than £1 (two breakpoints a few pence apart,
 * say) has no such place and is read at its start, where its rate is the blend
 * `ukMarginalRates` itself reports there, not the pure slope.
 *
 * Empty for a non-finite or non-positive `maxIncome`. The number of bands is
 * capped at 200 so a pathological input cannot lock the page. Never NaN.
 */
export const ukMarginalBands = (input: UkTaxInput, opts: { maxIncome: number }): UkMarginalBand[] => {
  const { maxIncome } = opts;
  if (!Number.isFinite(maxIncome) || maxIncome <= 0) return [];

  const r = _ukTaxInternals.resolve(input);
  const fixed = r.pensionFixed;
  const ras = r.method === 'relief-at-source';
  const rasFixed = ras ? fixed : 0;

  const taxThresholds = (gross: number): number[] =>
    [true, false].flatMap(eligible => totalIncomeTaxThresholds(r.allowance, gross, r.region, eligible));

  // Once the whole contribution is being made. The tax thresholds come back
  // on total income for the fixed sum alone, which under relief at source
  // stretches the bands and the taper start by it; less that stretch, each
  // is on income less the pension.
  const tax = taxThresholds(rasFixed).map(total => total - rasFixed - r.bik);
  const candidates: number[] = [
    ...tax.map(net => _ukTaxInternals.incomeLeaving(net, r)),
    ...niAndLoanThresholds(r).map(threshold => (r.method === 'salary-sacrifice' ? _ukTaxInternals.incomeLeaving(threshold, r) : threshold)),
  ];
  if (r.children > 0) {
    for (const adjustedNetIncome of [_ukTaxInternals.RULES.hicbcStart, _ukTaxInternals.RULES.hicbcFullAt]) {
      candidates.push(_ukTaxInternals.incomeLeaving(adjustedNetIncome - r.bik, r));
    }
  }
  if (r.pensionShare > 0) {
    // Where the share's basis bends, the share of each pound changes.
    candidates.push(..._ukTaxInternals.PENSION_BASIS_PIECES[r.pensionBasis].map(piece => piece.from));
    // Under relief at source the allowance, marriage allowance's reach and
    // Scotland's unstretched starter band are on income itself, which a share
    // separates from income less the pension. Before the taper each is the
    // allowance plus its target, less the benefits in kind. Inside it the
    // allowance falls by the taper rate of adjusted net income, which the
    // pension lowers, so income less that rate's share of the pension, over
    // one plus the rate, is what reaches the target: `incomeLeaving` with the
    // pension scaled by rate / (1 + rate).
    if (ras) {
      const targets = [
        0,
        taxableAtTax(_ukTaxInternals.RULES.marriageAllowanceReduction, _ukTaxInternals.bandsFor(r.region, 0)),
        ..._ukTaxInternals.RULES.bands[r.region].slice(0, _ukTaxInternals.RULES.firstExtendedBand[r.region]).map(band => band.limit),
      ];
      const k = _ukTaxInternals.RULES.taperRate / (1 + _ukTaxInternals.RULES.taperRate);
      const scaled: _UkTaxResolved = { ...r, pensionFixed: r.pensionFixed * k, pensionShare: r.pensionShare * k };
      candidates.push(...targets.map(target => r.allowance + target - r.bik));
      candidates.push(
        ...targets.map(target =>
          _ukTaxInternals.incomeLeaving((target + r.allowance + _ukTaxInternals.RULES.taperRate * _ukTaxInternals.RULES.taperStart) / (1 + _ukTaxInternals.RULES.taperRate) - r.bik, scaled),
        ),
      );
    }
  }

  // While it is still being made, and where it is complete.
  if (fixed > 0) {
    candidates.push(_ukTaxInternals.incomeLeaving(0, r));
    candidates.push(...taxThresholds(0).map(total => total - r.bik));
    candidates.push(...niAndLoanThresholds(r));
    if (r.method === 'relief-at-source') {
      const allowance = _ukTaxInternals.compute({ ...r, income: 0, contribution: 0 }, { smooth: true }).breakdown.personalAllowance;
      const targets = [
        0,
        taxableAtTax(_ukTaxInternals.RULES.marriageAllowanceReduction, _ukTaxInternals.bandsFor(r.region, 0)),
        ..._ukTaxInternals.RULES.bands[r.region].map(band => band.limit).filter(Number.isFinite),
      ];
      candidates.push(...targets.map(target => allowance + target - r.bik));
    }
  }

  const cuts = candidates
    .filter(t => Number.isFinite(t) && t > BREAKPOINT_TOLERANCE && t < maxIncome - BREAKPOINT_TOLERANCE)
    .sort((a, b) => a - b);
  const points: number[] = [0];
  for (const t of cuts) {
    if (t - points[points.length - 1] > BREAKPOINT_TOLERANCE) points.push(t);
  }
  points.length = Math.min(points.length, _ukTaxInternals.RULES.maxMarginalBands);
  points.push(maxIncome);

  const bands: UkMarginalBand[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const width = to - from;
    const reading = _ukTaxInternals.readMarginal({ ...input, income: from + Math.max(0, Math.min(width / 2, width - 1)) });
    const last = bands[bands.length - 1];
    if (last !== undefined && sameReading(last, reading)) {
      last.to = to;
    } else {
      bands.push({
        from,
        to,
        ...reading.rates,
        incomeTaxBand: reading.incomeTaxBand,
        allowanceTapering: reading.allowanceTapering,
      });
    }
  }
  return bands;
};
