/**
 * Debt labels and balance projection. Pure; see docs/finance/PLAN.md 7.I and 7.N.
 *
 * `projectDebtBalance` used to read `new Date()` internally, which made it
 * untestable and its output dependent on when it ran. The current year is now
 * an argument with a sensible default.
 *
 * Every stored `YYYY-MM-DD` here is a calendar day, not an instant. Its year,
 * month and day are read from the string (`calendarParts`); `new Date(iso)` would
 * make it UTC midnight, and a local getter then names the previous day anywhere
 * west of Greenwich. A `Date` handed in is read at its local day, as
 * `toISODate` does.
 */

import { calendarParts, epochDay, getDaysInMonth, isoOfEpochDay, localCalendarDay } from './dates';

export type StudentLoanPlanKey = 'plan1' | 'plan2' | 'plan4' | 'plan5' | 'postgrad';

export type DebtType = 'mortgage' | 'student' | 'auto' | 'personal' | 'credit' | 'other';

export const DEBT_TYPE_LABELS: Record<DebtType, string> = {
  mortgage: 'Mortgage',
  student: 'Student loan',
  auto: 'Car finance',
  personal: 'Personal loan',
  credit: 'Credit card',
  other: 'Other',
};

export const STUDENT_LOAN_PLAN_LABELS: Record<StudentLoanPlanKey, string> = {
  plan1: 'Plan 1',
  plan2: 'Plan 2',
  plan4: 'Plan 4 (Scotland)',
  plan5: 'Plan 5',
  postgrad: 'Postgraduate Loan',
};

/** Years until an unpaid balance is written off, by plan. */
export const STUDENT_LOAN_WRITE_OFF_YEARS: Record<StudentLoanPlanKey, number> = {
  plan1: 25,
  plan2: 30,
  plan4: 30,
  plan5: 40,
  postgrad: 30,
};

/**
 * A rate that takes effect on a date and holds until the next one.
 *
 * A single `interestRate` cannot describe a two-year fix reverting to a
 * standard variable rate, a tracker following base rate, or Plan 2's
 * income-linked scale (docs/finance/HISTORY.md 7.N). A list of these can.
 */
export interface RatePeriod {
  /** ISO date the rate takes effect. */
  effectiveFrom: string;
  /** Annual, as a percentage — 5.5 means 5.5%. */
  rate: number;
}

/**
 * A real observed balance for a debt on a known date (docs/finance/HISTORY.md 7.N).
 *
 * Each row is an anchor. Projection runs forward from the latest anchor
 * rather than from a floating, mutable `balance`.
 */
export interface DebtObservation {
  id: string;
  debtId: string;
  observedOn: string;
  balance: number;
  source: 'manual' | 'statement' | 'provider';
  /**
   * Statement date: crucial for SLC (Student Loans Company) where annual statements
   * reflect a balance as-of March/April, lagging portal checks by up to 18 months.
   * If not provided, defaults to `observedOn`.
   */
  statementDate?: string;
  note?: string;
  createdAt?: string;
}

export interface ProjectableDebt {
  balance: number;
  /** Annual, as a percentage — 5.5 means 5.5%. Used when no period applies. */
  interestRate: number;
  minPayment: number;
  repaymentType?: string;
  studentLoanPlan?: StudentLoanPlanKey;
  writeOffYears?: number;
  startDate?: string;
  originalAmount?: number;
  draws?: { id: string; date: string; amount: number; label?: string }[];
  /** Optional schedule; `interestRate` stands in wherever it does not reach. */
  ratePeriods?: RatePeriod[];
  /**
   * PCP only: the balloon, or guaranteed future value, left standing at the
   * end of the agreement. The monthly payments amortise down to this rather
   * than to zero, so the projection settles here instead of clearing.
   */
  finalPayment?: number;
  /**
   * Historical observations anchoring the balance. If present, projection
   * begins from the latest observation's date and balance.
   */
  observations?: DebtObservation[];
}

export interface DebtProjectionOptions {
  grossSalary: number;
  /** Percentage of income above the threshold, e.g. 9 for 9%. */
  repaymentRate: number;
  threshold: number;
  /** Defaults to the current year. Passed explicitly so results are stable. */
  currentYear?: number;
  /**
   * The date the projection starts from. Only consulted when the debt has
   * rate periods, since that is the only thing needing a real calendar rather
   * than a count of months. Defaults to the start of `currentYear`.
   */
  today?: Date;
  /**
   * When true, generates historical points from startYear up to currentYear to show
   * how the debt grew from its original borrowed amount to the verified current balance.
   */
  includeHistory?: boolean;
}

export interface DebtProjectionPoint {
  year: number;
  balance: number;
  paid: number;
  interest: number;
  writtenOff: number;
}

/** Calendar year of a stored `YYYY-MM-DD`; NaN if it is not a real day. */
const yearOfCalendarDay = (iso: string): number => calendarParts(iso)?.year ?? Number.NaN;

/**
 * Adds whole months to a local calendar date, clamping the day to the target
 * month's length (e.g. Jan 31 + 1 month -> Feb 28/29 instead of Mar 3).
 */
const addMonthsClamped = (year: number, monthIndex: number, day: number, months: number): Date => {
  const totalMonths = year * 12 + monthIndex + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;
  const clampedDay = Math.min(day, getDaysInMonth(targetYear, targetMonthIndex));
  return new Date(targetYear, targetMonthIndex, clampedDay);
};

/**
 * The rate in force on `on`.
 *
 * `on` is a calendar day: a `YYYY-MM-DD` string, or a `Date` or timestamp
 * string, which is read at its local day. A period takes effect at the start of
 * its `effectiveFrom` day, so it applies on that day itself and not before,
 * whatever the time of day.
 *
 * Periods need not be sorted. A period starting in the future does not apply
 * yet, so if none has begun the debt's own `interestRate` stands in — which is
 * also what happens when there are no periods at all, and when `on` names no
 * real day (an invalid `Date`, garbage text): an unknown day does not get to
 * pick the latest period.
 */
export const rateInForce = (
  periods: RatePeriod[] | undefined,
  fallback: number,
  on: Date | string,
): number => {
  if (!periods || periods.length === 0) return fallback;
  const onDay = localCalendarDay(on)?.epoch;
  if (onDay === undefined) return fallback;
  let best: RatePeriod | undefined;
  let bestDay = Number.NEGATIVE_INFINITY;
  for (const period of periods) {
    const from = epochDay(period.effectiveFrom);
    if (from === undefined || from > onDay) continue;
    if (!best || from > bestDay) {
      best = period;
      bestDay = from;
    }
  }
  return best ? best.rate : fallback;
};

type Rated = { interestRate: number; ratePeriods?: RatePeriod[] };

const nextChange = (periods: RatePeriod[] | undefined, today: string): RatePeriod | undefined =>
  periods?.filter(p => epochDay(p.effectiveFrom) !== undefined && p.effectiveFrom > today)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];

/** What a form asks of a debt's rate: what it is today, the last day of that, and the rate after. */
export const rateDeal = ({ interestRate, ratePeriods }: Rated, today: string): { rate: number; ends?: string; then?: number } => {
  const next = nextChange(ratePeriods, today);
  return {
    rate: rateInForce(ratePeriods, interestRate, today),
    ...(next && { ends: isoOfEpochDay(epochDay(next.effectiveFrom)! - 1), then: next.rate }),
  };
};

/** Puts such answers back on a debt. Rates already gone by are kept, as past interest was charged at them. */
export const withRateDeal = (debt: Rated, deal: { rate: number; ends?: string; then?: number }, today: string): Required<Rated> => {
  const periods = debt.ratePeriods ?? [];
  const before = periods.filter(p => p.effectiveFrom <= today);
  const next = nextChange(periods, today);
  const lastDay = deal.ends ? epochDay(deal.ends) : undefined;
  const change = lastDay !== undefined && deal.then !== undefined ? { effectiveFrom: isoOfEpochDay(lastDay + 1), rate: deal.then } : null;
  const later = [
    ...(change ? [change] : []),
    // One due before the deal now ends would cut it short.
    ...periods.filter(p => p.effectiveFrom > (change?.effectiveFrom ?? today) && p !== next),
  ];
  // Until a change has happened the debt's own rate is today's, and is simply corrected.
  if (before.length === 0) return { interestRate: deal.rate, ratePeriods: later };
  const changed = rateInForce(periods, debt.interestRate, today) !== deal.rate;
  return {
    interestRate: debt.interestRate,
    ratePeriods: [...(changed ? [...before.filter(p => p.effectiveFrom !== today), { effectiveFrom: today, rate: deal.rate }] : before), ...later],
  };
};

/** Stop projecting after this many months even if a balance remains. */
const MAX_MONTHS = 12 * 45;

/** A balance that never falls is only worth plotting for so long. */
const RUNAWAY_CUTOFF_MONTHS = 120;

/**
 * Projects a debt's balance forward month by month.
 *
 * - amortising: interest accrues monthly, then the fixed payment is applied.
 * - income_contingent: interest accrues monthly, repayments are a percentage
 *   of gross income above the plan threshold, and any remaining balance is
 *   written off once the plan's term elapses.
 * - pcp: amortises down to the balloon payment (`finalPayment`), rather than zero.
 *
 * When observations exist, projection begins from the latest anchor balance.
 * Returns one point per year so the chart stays readable over 40-year terms.
 */
export const projectDebtBalance = (
  debt: ProjectableDebt,
  opts: DebtProjectionOptions,
): DebtProjectionPoint[] => {
  // If the debt carries recorded observations, anchor the projection on the latest observation
  const sortedObservations = debt.observations && debt.observations.length > 0
    ? [...debt.observations].sort((a, b) =>
        (a.statementDate || a.observedOn).localeCompare(b.statementDate || b.observedOn)
      )
    : [];
  const latestObs = sortedObservations[sortedObservations.length - 1];

  const currentYear = opts.currentYear ?? (
    latestObs
      ? yearOfCalendarDay(latestObs.statementDate || latestObs.observedOn)
      : new Date().getFullYear()
  );

  // Resolved per month when the debt carries a schedule, once otherwise. The
  // calendar is only built in the scheduled case, so the common path is
  // unchanged.
  const hasSchedule = !!debt.ratePeriods && debt.ratePeriods.length > 0;
  const projectionStart = opts.today ?? new Date(currentYear, 0, 1);
  const startYearLocal = projectionStart.getFullYear();
  const startMonthLocal = projectionStart.getMonth();
  const startDayLocal = projectionStart.getDate();
  const monthlyRateAt = (month: number): number => {
    if (!hasSchedule) return debt.interestRate / 100 / 12;
    const on = addMonthsClamped(startYearLocal, startMonthLocal, startDayLocal, month);
    return rateInForce(debt.ratePeriods, debt.interestRate, on) / 100 / 12;
  };

  const startYear = debt.startDate
    ? yearOfCalendarDay(debt.startDate)
    : (debt.draws && debt.draws.length > 0 ? yearOfCalendarDay(debt.draws[0].date) : currentYear);

  const isIncomeContingent = debt.repaymentType === 'income_contingent';
  const writeOffYears =
    debt.writeOffYears ??
    (debt.studentLoanPlan ? STUDENT_LOAN_WRITE_OFF_YEARS[debt.studentLoanPlan] : undefined);
  const writeOffMonth =
    writeOffYears !== undefined
      ? Math.max(Math.round((startYear + writeOffYears - currentYear) * 12), 0)
      : undefined;

  // PCP amortises to the balloon, not to zero: the monthly payments cover
  // depreciation and interest, and the guaranteed future value is still
  // standing at the end. Every other type floors at zero.
  const floor =
    debt.repaymentType === 'pcp' ? Math.max(debt.finalPayment ?? 0, 0) : 0;

  const annualRepayment = isIncomeContingent
    ? Math.max(opts.grossSalary - opts.threshold, 0) * (opts.repaymentRate / 100)
    : 0;
  const monthlyPayment = isIncomeContingent ? annualRepayment / 12 : debt.minPayment;

  const points: DebtProjectionPoint[] = [];
  let balance = latestObs ? latestObs.balance : debt.balance;
  let paid = 0;
  let interest = 0;
  let writtenOff = 0;

  if (opts.includeHistory && startYear < currentYear) {
    const startBalance = debt.originalAmount && debt.originalAmount > 0
      ? debt.originalAmount
      : (debt.draws && debt.draws.length > 0 ? debt.draws.reduce((sum, d) => sum + d.amount, 0) : balance);

    const obsByYear = new Map<number, number>();
    for (const obs of sortedObservations) {
      const y = yearOfCalendarDay(obs.statementDate || obs.observedOn);
      if (!Number.isNaN(y)) obsByYear.set(y, obs.balance);
    }

    const totalYears = currentYear - startYear;
    for (let y = startYear; y < currentYear; y++) {
      let yBalance: number;
      if (obsByYear.has(y)) {
        yBalance = obsByYear.get(y)!;
      } else if (y === startYear) {
        yBalance = startBalance;
      } else if (startBalance > 0 && balance > 0) {
        const t = (y - startYear) / totalYears;
        yBalance = Math.round(startBalance * Math.pow(balance / startBalance, t) * 100) / 100;
      } else {
        yBalance = startBalance;
      }
      points.push({
        year: y,
        balance: yBalance,
        paid: 0,
        interest: Math.max(Math.round((yBalance - startBalance) * 100) / 100, 0),
        writtenOff: 0,
      });
    }
    interest = Math.max(Math.round((balance - startBalance) * 100) / 100, 0);
  }

  points.push({ year: currentYear, balance, paid, interest, writtenOff });

  for (let month = 1; month <= MAX_MONTHS && balance > floor; month++) {
    if (writeOffMonth !== undefined && month > writeOffMonth) {
      writtenOff = balance;
      balance = 0;
      points.push({ year: currentYear + writeOffMonth / 12, balance, paid, interest, writtenOff });
      break;
    }

    const monthInterest = balance * monthlyRateAt(month - 1);
    balance += monthInterest;
    interest += monthInterest;

    // Never pay past the floor: on a PCP the balloon is not cleared by the
    // monthly payments, so `paid` must not pretend it was.
    const payment = Math.min(monthlyPayment, balance - floor);
    balance -= payment;
    paid += payment;

    // A payment that never covers the interest means the balance grows forever;
    // stop projecting rather than looping to the cap with a runaway line.
    if (
      monthlyPayment <= monthInterest &&
      writeOffMonth === undefined &&
      month >= RUNAWAY_CUTOFF_MONTHS
    ) {
      points.push({ year: currentYear + month / 12, balance, paid, interest, writtenOff });
      break;
    }

    if (month % 12 === 0 || balance <= floor) {
      points.push({
        year: currentYear + month / 12,
        balance: Math.max(balance, floor),
        paid,
        interest,
        writtenOff,
      });
    }
  }

  return points;
};

/**
 * The calendar year a projection made on `today` reaches `floor`, or null if it
 * never does. A point's year counts months from January, so the months already
 * gone this year are added: six payments from January end this year, and six
 * from September end next year.
 */
export const clearedYearOf = (points: readonly DebtProjectionPoint[], floor: number, today: Date): number | null => {
  const last = points[points.length - 1];
  if (!last || last.balance > floor + 0.005) return null;
  const months = Math.round((last.year - points[0]!.year) * 12);
  return today.getFullYear() + Math.floor((today.getMonth() + months) / 12);
};

export interface DebtDriftParams {
  anchorBalance: number;
  anchorDate: string; // YYYY-MM-DD
  targetBalance: number;
  targetDate: string; // YYYY-MM-DD
  monthlyPayment: number;
  interestRate: number; // Annual % (e.g. 5.5 for 5.5%)
  ratePeriods?: RatePeriod[];
}

export interface DebtDriftResult {
  observedBalance: number;
  predictedBalance: number;
  drift: number;
  monthsElapsed: number;
  impliedAnnualRate: number | null;
}

/**
 * Calculates drift between a model's predicted balance and an actual observed figure.
 *
 * Given two consecutive anchors (or start date to observation), steps month by month
 * applying interest and payments to determine the expected balance on `targetDate`.
 *
 * Also calculates `impliedAnnualRate` — the effective rate that explains the observed
 * balance given the payments made.
 */
export const calculateDebtDrift = (params: DebtDriftParams): DebtDriftResult => {
  const {
    anchorBalance,
    anchorDate,
    targetBalance,
    targetDate,
    monthlyPayment,
    interestRate,
    ratePeriods,
  } = params;

  const d1 = calendarParts(anchorDate);
  const d2 = calendarParts(targetDate);

  if (!d1 || !d2 || d2.epoch <= d1.epoch) {
    return {
      observedBalance: targetBalance,
      predictedBalance: anchorBalance,
      drift: targetBalance - anchorBalance,
      monthsElapsed: 0,
      impliedAnnualRate: interestRate,
    };
  }

  const yearDiff = d2.year - d1.year;
  const monthDiff = d2.month - d1.month;
  const dayDiff = d2.day - d1.day;
  const exactMonths = Math.max(yearDiff * 12 + monthDiff + dayDiff / 30.4375, 0);
  const wholeMonths = Math.max(Math.round(exactMonths), 1);

  // Step month by month to predict expected balance
  let predicted = anchorBalance;
  for (let m = 1; m <= wholeMonths; m++) {
    // The anchor's day of month, `m` months on, clamped to the target month's length.
    const stepDate = addMonthsClamped(d1.year, d1.month - 1, d1.day, m);
    const rate = rateInForce(ratePeriods, interestRate, stepDate) / 100 / 12;
    const interest = predicted * rate;
    predicted += interest;
    const payment = Math.min(monthlyPayment, predicted);
    predicted -= payment;
    if (predicted <= 0) {
      predicted = 0;
      break;
    }
  }

  const drift = Math.round((targetBalance - predicted) * 100) / 100;

  // Compute implied rate via binary search / bisection
  let impliedRate: number | null = null;
  if (wholeMonths > 0 && anchorBalance > 0) {
    const simulateRate = (ratePct: number): number => {
      let b = anchorBalance;
      const mRate = ratePct / 100 / 12;
      for (let m = 1; m <= wholeMonths; m++) {
        b += b * mRate;
        b -= Math.min(monthlyPayment, b);
        if (b <= 0) return 0;
      }
      return b;
    };

    let low = -50;
    let high = 150;
    for (let iter = 0; iter < 35; iter++) {
      const mid = (low + high) / 2;
      const res = simulateRate(mid);
      if (res < targetBalance) {
        low = mid;
      } else {
        high = mid;
      }
    }
    impliedRate = Math.round(((low + high) / 2) * 100) / 100;
  }

  return {
    observedBalance: targetBalance,
    predictedBalance: Math.round(predicted * 100) / 100,
    drift,
    monthsElapsed: wholeMonths,
    impliedAnnualRate: impliedRate,
  };
};
