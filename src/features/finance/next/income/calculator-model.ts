/**
 * Calculator arithmetic that the tax engine does not hand over ready-made:
 * pence that add up to 100, salary slices, a £1,000 raise, try-a-change
 * deltas and the "watch" note. Every tax figure still comes from the engine.
 */
import {
  calculateUkTax,
  ukIncomeAtAdjustedNet,
  ukMarginalRates,
  ukNextPound,
  ukTaxCliffs,
  type UkIncomeTaxBandName,
  type UkMarginalRates,
  type UkTaxBreakdown,
  type UkTaxCliff,
  type UkTaxInput,
  UK_ALLOWANCE_TAPER_START,
  UK_AUTO_ENROLMENT,
  UK_CHILD_BENEFIT_CHARGE_START,
  UK_CHILD_BENEFIT_CHARGE_STEP,
} from '@/lib/finance/uk-tax-calculator';
import { ukMarginalBands } from '@/lib/finance/uk-tax-curves';

/** Relief at source pays 80% of the gross; the provider claims the other 20%. */
const RAS_NET_SHARE = 0.8;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const finite = (n: number) => (Number.isFinite(n) ? n : 0);

/** Whole pence of the next £1; always sums to 100, rounding settled on `yours`. */
export interface Pence {
  yours: number;
  pension: number;
  lost: number;
}

export const penceOfPound = (lostRate: number, pensionRate: number): Pence => {
  const lost = clamp(Math.round(finite(lostRate) * 100), 0, 100);
  const pension = clamp(Math.round(finite(pensionRate) * 100), 0, 100 - lost);
  return { yours: 100 - lost - pension, pension, lost };
};

/** Split `total` whole units across weights by largest remainder; all to the first when no weight. */
const allocate = (total: number, weights: number[]): number[] => {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || sum <= 0) return weights.map((_, i) => (i === 0 ? Math.max(total, 0) : 0));
  const exact = weights.map(w => (w / sum) * total);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac)
    .forEach(({ i }) => {
      if (left > 0) {
        out[i] += 1;
        left -= 1;
      }
    });
  return out;
};

export interface PoundSplit extends Pence {
  /** Income tax, with the child benefit charge, which is tax by another name. */
  tax: number;
  ni: number;
  /** Undergraduate and postgraduate together. */
  loan: number;
}

/** Where the next £1 goes at this input's income, in whole pence summing to 100. */
export const poundSplit = (input: UkTaxInput): PoundSplit => {
  const rates: UkMarginalRates = ukMarginalRates(input);
  const base = penceOfPound(rates.total, ukNextPound(input).pension);
  const [tax, ni, loan] = allocate(base.lost, [
    Math.max(rates.incomeTax + rates.childBenefitCharge, 0),
    Math.max(rates.nationalInsurance, 0),
    Math.max(rates.studentLoan + rates.postgradLoan, 0),
  ]);
  return { ...base, tax, ni, loan };
};

/** One run of salary over which the split of the next £1 does not change. */
export interface SliceRow extends PoundSplit {
  from: number;
  to: number;
  /** Pounds of this salary that fall in the run. */
  amount: number;
}

const sameSplit = (a: PoundSplit, b: PoundSplit) =>
  a.yours === b.yours && a.tax === b.tax && a.ni === b.ni && a.loan === b.loan && a.pension === b.pension;

/**
 * The input's salary cut into runs where each extra £1 splits the same way,
 * lowest first; runs under £1 wide (the edge of a cliff) fold into the next.
 * Empty when there is no salary.
 */
export const sliceRows = (input: UkTaxInput): SliceRow[] => {
  const income = finite(input.income);
  if (income <= 0) return [];
  const rows: SliceRow[] = [];
  let from = 0;
  for (const band of ukMarginalBands(input, { maxIncome: income })) {
    const to = Math.min(band.to, income);
    if (to - from < 1 && to < income) continue;
    const split = poundSplit({ ...input, income: (from + to) / 2 });
    const last = rows[rows.length - 1];
    if (last && sameSplit(last, split)) {
      last.to = to;
      last.amount = to - last.from;
    } else rows.push({ from, to, amount: to - from, ...split });
    from = to;
    if (to >= income) break;
  }
  // Whole-pound edges, so the runs shown add up to the salary shown.
  return rows
    .map(r => ({ ...r, from: Math.round(r.from), to: Math.round(r.to), amount: Math.round(r.to) - Math.round(r.from) }))
    .filter(r => r.amount > 0);
};

/** Gross paid into the pension, counting the relief the provider adds under relief at source. */
const grossPension = (b: UkTaxBreakdown, input: UkTaxInput): number =>
  input.kind === 'employed' && input.pensionMethod !== 'relief-at-source'
    ? b.pensionFromPay
    : b.pensionFromPay / RAS_NET_SHARE;

const loansOf = (b: UkTaxBreakdown) => b.studentLoan + b.postgradLoan;

export interface GoesRow {
  key: 'takeHome' | 'tax' | 'ni' | 'loan' | 'pension';
  label: string;
  /** £ per period. */
  value: number;
  /** Share of income, 0 to 1. */
  share: number;
}

/** What a year's pay turns into, per month or per year; zero rows other than take-home are left out. */
export const whereItGoes = (b: UkTaxBreakdown, income: number, period: 'month' | 'year'): GoesRow[] => {
  const div = period === 'month' ? 12 : 1;
  const row = (key: GoesRow['key'], label: string, annual: number): GoesRow => ({
    key,
    label,
    value: annual / div,
    share: income > 0 ? clamp(annual / income, 0, 1) : 0,
  });
  return [
    row('takeHome', 'You take home', b.takeHome),
    row('tax', 'Income tax', b.incomeTax + b.childBenefitCharge),
    row('ni', 'National Insurance', b.nationalInsurance),
    row('loan', 'Student loan', loansOf(b)),
    row('pension', 'Your pension', b.pensionFromPay),
  ].filter(r => r.key === 'takeHome' || r.value > 0);
};

export interface Raise {
  kept: number;
  /** Gross into the pension. */
  pension: number;
  /** The part of `pension` the provider adds back; 0 unless relief at source. */
  relief: number;
  tax: number;
  ni: number;
  loan: number;
}

/** What `amount` more salary does, a year, from the engine's two answers. */
export const raiseOf = (input: UkTaxInput, amount = 1000): Raise => {
  const a = calculateUkTax(input);
  const next = { ...input, income: input.income + amount };
  const b = calculateUkTax(next);
  const pension = grossPension(b, next) - grossPension(a, input);
  return {
    kept: b.takeHome - a.takeHome,
    pension,
    relief: pension - (b.pensionFromPay - a.pensionFromPay),
    tax: b.incomeTax + b.childBenefitCharge - a.incomeTax - a.childBenefitCharge,
    ni: b.nationalInsurance - a.nationalInsurance,
    loan: loansOf(b) - loansOf(a),
  };
};

export type ChangeKey = 'pension10' | 'sacrifice' | 'noLoan';

export const CHANGE_PENSION_SHARE = 0.1;

/** The changes worth trying for this input: not ones it already has. */
export const availableChanges = (input: UkTaxInput): ChangeKey[] => {
  const out: ChangeKey[] = [];
  if ((input.pensionShare ?? 0) < CHANGE_PENSION_SHARE) out.push('pension10');
  if (input.kind === 'employed' && input.pensionMethod !== 'salary-sacrifice') out.push('sacrifice');
  if (input.undergradPlan !== 'none' || input.postgradLoan) out.push('noLoan');
  return out;
};

export const applyChange = (input: UkTaxInput, change: ChangeKey | null): UkTaxInput => {
  if (change === 'pension10') return { ...input, pensionShare: CHANGE_PENSION_SHARE, pensionBasis: 'salary' };
  if (change === 'sacrifice') return { ...input, pensionMethod: 'salary-sacrifice' };
  if (change === 'noLoan') return { ...input, undergradPlan: 'none', postgradLoan: false };
  return input;
};

/** Take-home a month the change adds (negative when it costs) against the same input without it. */
export const changeDelta = (input: UkTaxInput, change: ChangeKey): number =>
  (calculateUkTax(applyChange(input, change)).takeHome - calculateUkTax(input).takeHome) / 12;

export type Watch =
  | { kind: 'taper'; lostAllowance: number; extraPension: number; ras: boolean }
  | { kind: 'taper-ahead'; away: number }
  | { kind: 'clawback'; charge: number; childBenefit: number; full: boolean; extraPension: number; ras: boolean }
  | { kind: 'clawback-ahead'; away: number }
  | { kind: 'cliff'; cliff: UkTaxCliff; away: number };

/** How near a threshold has to be, in salary, to be worth a note. */
const REACH = 10_000;

/** Salary still to go before `adjustedNetIncome` is reached, if within REACH. */
const awayFrom = (input: UkTaxInput, adjustedNetIncome: number): number | null => {
  const away = ukIncomeAtAdjustedNet(input, adjustedNetIncome) - input.income;
  return away > 0 && away <= REACH ? away : null;
};

/** What to look out for at this salary, from the engine's own allowance, child benefit charge and cliffs. */
export const watchNotes = (input: UkTaxInput): Watch[] => {
  const b = calculateUkTax(input);
  // Relief at source: the person pays 80% of a contribution and the provider adds the rest.
  const ras = input.kind === 'self-employed' || input.pensionMethod === 'relief-at-source';
  const out: Watch[] = [];
  if (b.aboveTaperStart > 0 && b.personalAllowance > 0) {
    const whole = calculateUkTax({ ...input, income: 0 }).personalAllowance;
    out.push({ kind: 'taper', lostAllowance: Math.max(whole - b.personalAllowance, 0), extraPension: b.aboveTaperStart, ras });
  } else if (b.aboveTaperStart <= 0) {
    const away = awayFrom(input, UK_ALLOWANCE_TAPER_START);
    if (away !== null) out.push({ kind: 'taper-ahead', away });
  }
  if (b.childBenefit > 0 && b.childBenefitCharge > 0) {
    // The charge is taken per complete £200, so it is cleared just below the first step.
    out.push({
      kind: 'clawback', charge: b.childBenefitCharge, childBenefit: b.childBenefit,
      full: b.childBenefitCharge >= b.childBenefit - 0.005,
      extraPension: b.aboveChildBenefitStart - UK_CHILD_BENEFIT_CHARGE_STEP + 1, ras,
    });
  } else if (b.childBenefit > 0) {
    const away = awayFrom(input, UK_CHILD_BENEFIT_CHARGE_START + UK_CHILD_BENEFIT_CHARGE_STEP);
    if (away !== null) out.push({ kind: 'clawback-ahead', away });
  }
  for (const cliff of ukTaxCliffs(input)) {
    if (cliff.atIncome >= input.income && cliff.atIncome - input.income <= REACH) out.push({ kind: 'cliff', cliff, away: cliff.atIncome - input.income });
  }
  return out;
};

/** Everything the engine takes off a salary; take-home and pension both count as kept. */
const lostOf = (b: UkTaxBreakdown) => b.incomeTax + b.childBenefitCharge + b.nationalInsurance + b.studentLoan + b.postgradLoan;

const salaryOf = (input: UkTaxInput) => (Number.isFinite(input.income) && input.income > 0 ? input.income : 0);

/** Where the rest of each extra £1 goes: whole pence that add up to 100 with the pence kept. */
export interface KeptParts {
  /** Cash paid from pay into the pension: still yours, but not take-home. */
  pension: number;
  tax: number;
  ni: number;
  /** Undergraduate and postgraduate together. */
  loan: number;
  /** High Income Child Benefit Charge. */
  charge: number;
}

export const KEPT_PARTS = ['pension', 'tax', 'ni', 'loan', 'charge'] as const;
export type KeptPart = (typeof KEPT_PARTS)[number];

/** Shares of one pound, as the engine reports them. */
type PoundRates = Record<KeptPart | 'lost', number>;

/** Take-home pence and the parts, rounded the way `poundSplit` rounds them so the whole page agrees. */
const settle = (r: PoundRates): { pence: number; parts: KeptParts } => {
  const base = penceOfPound(r.lost, r.pension);
  const [tax, ni, loan, charge] = allocate(base.lost, [r.tax, r.ni, r.loan, r.charge].map(v => Math.max(0, finite(v))));
  return { pence: base.yours, parts: { pension: base.pension, tax, ni, loan, charge } };
};

const sameParts = (a: KeptParts, b: KeptParts) => KEPT_PARTS.every(k => a[k] === b[k]);

export interface KeptStep {
  from: number;
  to: number;
  /** £ a year of the step that reaches take-home */
  kept: number;
  /** whole pence of each £1 in the step that reaches take-home, 0..100 */
  pence: number;
  /** true when from <= salary < to */
  mine: boolean;
  parts: KeptParts;
}

const MAX_STEP_ROWS = 40;

/** Salary in equal steps around this one: how much of each step's pay reaches take-home, and where the rest goes. */
export const keptSteps = (input: UkTaxInput, opts: { step?: number; rows?: number } = {}): KeptStep[] => {
  const { step = 10_000, rows = 14 } = opts;
  if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(rows) || rows <= 0) return [];
  const salary = salaryOf(input);
  const start = Math.max(step, Math.floor(salary / step) * step - 4 * step);
  const at = (income: number) => calculateUkTax({ ...input, income });
  return Array.from({ length: Math.min(Math.floor(rows), MAX_STEP_ROWS) }, (_, i) => {
    const from = start + i * step;
    const to = from + step;
    const lo = at(from);
    const hi = at(to);
    const share = (f: (b: UkTaxBreakdown) => number) => (f(hi) - f(lo)) / step;
    const { pence, parts } = settle({
      lost: share(lostOf),
      pension: share(b => b.pensionFromPay),
      tax: share(b => b.incomeTax),
      ni: share(b => b.nationalInsurance),
      loan: share(b => b.studentLoan + b.postgradLoan),
      charge: share(b => b.childBenefitCharge),
    });
    // Like the raise card: the change in take-home.
    return { from, to, kept: Math.round(hi.takeHome - lo.takeHome), pence, mine: from <= salary && salary < to, parts };
  });
};

export interface KeptBand {
  from: number;
  to: number;
  /** whole pence of each extra £1 here that reaches take-home, 0..100 */
  pence: number;
  parts: KeptParts;
  /** The income tax band the next pound falls in; null while it pays no income tax. */
  taxBand: UkIncomeTaxBandName | null;
  /** True while the £100,000 taper is withdrawing the allowance. */
  tapering: boolean;
  mark: 'sweet' | 'trap' | null;
}

export interface KeptCurve {
  maxIncome: number;
  bands: KeptBand[];
  /** share of the whole salary that is take-home, at every £2,000 from £2,000 to maxIncome */
  average: { income: number; pence: number }[];
}

const NARROW_BAND = 250;
const MARK_FLOOR = 20_000;

/** The curve of what reaches take-home of each extra £1, with the best and worst stretches marked. */
export const keptCurve = (input: UkTaxInput): KeptCurve => {
  const salary = salaryOf(input);
  const maxIncome = Math.min(500_000, Math.max(160_000, Math.ceil((salary + 40_000) / 10_000) * 10_000));

  // The engine merges away pension edges where no tax rate moves, so cut there too: the
  // qualifying-earnings limits, and a fixed contribution's size. Cuts that change nothing merge back.
  const cuts = [UK_AUTO_ENROLMENT.lowerQualifyingEarnings, UK_AUTO_ENROLMENT.upperQualifyingEarnings, input.pensionContribution]
    .filter(c => Number.isFinite(c) && c > 0 && c < maxIncome);
  const pieces = ukMarginalBands({ ...input }, { maxIncome }).flatMap(band => {
    const edges = [band.from, ...cuts.filter(c => c > band.from && c < band.to).sort((a, b) => a - b), band.to];
    return edges.slice(1).map((to, i) => ({ band, from: edges[i], to }));
  });

  // Cliff edges (under £250) fold into the next band, or the previous when last.
  const folded: Omit<KeptBand, 'mark'>[] = [];
  let carry: number | null = null;
  for (const { band, from, to } of pieces) {
    const readAt = to - from >= 2 ? (from + to) / 2 : from;
    const next = {
      from: carry ?? from,
      to,
      ...settle({
        lost: band.total,
        pension: ukNextPound({ ...input, income: readAt }).pension,
        tax: band.incomeTax,
        ni: band.nationalInsurance,
        loan: band.studentLoan + band.postgradLoan,
        charge: band.childBenefitCharge,
      }),
      taxBand: band.incomeTaxBand,
      tapering: band.allowanceTapering,
    };
    const last = to >= maxIncome;
    const prev = folded[folded.length - 1];
    if (to - from < NARROW_BAND) {
      if (!last) carry = next.from;
      else if (prev) prev.to = to;
      else folded.push(next);
      continue;
    }
    folded.push(next);
    carry = null;
  }
  // Neighbours that split each £1 the same way are one stretch on the chart.
  const merged: KeptBand[] = [];
  for (const b of folded) {
    const last = merged[merged.length - 1];
    if (last && last.pence === b.pence && sameParts(last.parts, b.parts)) last.to = b.to;
    else merged.push({ ...b, mark: null });
  }
  if (merged.length) {
    merged[0].from = 0;
    merged[merged.length - 1].to = maxIncome;
  }

  const width = (b: KeptBand) => b.to - b.from;
  const trap = merged
    .filter(b => b.from >= MARK_FLOOR && width(b) >= 1000)
    .sort((a, b) => a.pence - b.pence || width(b) - width(a) || a.from - b.from)[0];
  merged.forEach((b, i) => {
    if (b === trap) b.mark = 'trap';
    else if (i > 0 && i < merged.length - 1 && width(b) >= 500 && b.from >= MARK_FLOOR && b.pence > merged[i - 1].pence && b.pence > merged[i + 1].pence)
      b.mark = 'sweet';
  });

  const average = Array.from({ length: Math.floor(maxIncome / 2000) }, (_, i) => {
    const income = (i + 1) * 2000;
    return { income, pence: clamp(Math.round((calculateUkTax({ ...input, income }).takeHome / income) * 100), 0, 100) };
  });
  return { maxIncome, bands: merged, average };
};

export interface KeptChange {
  /** £/yr where the change happens. */
  at: number;
  /** Pence kept of each extra £1 just before, and from here. */
  was: number;
  pence: number;
  /** The parts that move here, each from and to whole pence. */
  parts: { part: KeptPart; from: number; to: number }[];
  /** Set where the £100,000 taper starts or stops withdrawing the allowance. */
  taper: 'starts' | 'ends' | null;
  /** The income tax band from here; null while the next pound pays no income tax. */
  taxBand: UkIncomeTaxBandName | null;
}

/** Each place the split of the next £1 changes, and what moves there: the reason behind every step. */
export const keptChanges = (bands: readonly KeptBand[]): KeptChange[] =>
  bands.slice(1).map((b, i) => {
    const prev = bands[i];
    return {
      at: b.from,
      was: prev.pence,
      pence: b.pence,
      parts: KEPT_PARTS.filter(k => prev.parts[k] !== b.parts[k]).map(part => ({ part, from: prev.parts[part], to: b.parts[part] })),
      taper: b.tapering === prev.tapering ? null : b.tapering ? 'starts' : 'ends',
      taxBand: b.taxBand,
    };
  });
