/**
 * What an extra amount a month saves across debts (docs/finance/PLAN.md FIN-F5).
 * Pure. Steps a month at a time in `projectDebtBalance`'s order: interest at the
 * rate then in force, then payments. Student loans are the caller's to leave out.
 * A PCP's floor is clear of the plan, but is charged interest until its deal ends.
 */

import { getDaysInMonth, toISODate } from './dates';
import { rateInForce, type RatePeriod } from './debt';

export interface PayoffDebt {
  id: string;
  name: string;
  balance: number;
  /** Annual, as a percentage. Used when no period applies. */
  interestRate: number;
  ratePeriods?: RatePeriod[];
  minPayment: number;
  /** Where payments stop: 0, or a PCP's final payment. */
  floor: number;
}

export interface PayoffPlan {
  /** Months until every debt is clear; null if not within 45 years. */
  months: number | null;
  /** Null when `months` is, or a PCP's deal has no known end to charge its floor to. */
  totalInterest: number | null;
  /** In the order they clear (a PCP: reaches its floor). `month` counts from 1, the first payment. */
  cleared: { id: string; name: string; month: number }[];
  neverClears: { id: string; name: string }[];
}

export interface StrategyPlan extends PayoffPlan {
  /** Against the same order with no extra; null when either total is unknown. */
  saving: { months: number; interest: number } | null;
}

export interface PayoffPlans {
  today: PayoffPlan;
  /** Null when there is no extra to put in, or nothing owed. */
  highestRate: StrategyPlan | null;
  smallestBalance: StrategyPlan | null;
}

const MAX_MONTHS = 12 * 45;
const HALF_PENNY = 0.005;
const pence = (n: number): number => Math.round(n * 100) / 100;

/** The month payment `month` falls in: the first is a month from today, as in `projectDebtBalance`. */
export const paymentMonth = (month: number, today: Date): string =>
  toISODate(new Date(today.getFullYear(), today.getMonth() + month, 1));

type Live = { debt: PayoffDebt; balance: number; min: number; rate: number };
type Order = (a: Live, b: Live) => number;

const left = (d: Live): number => d.balance - d.debt.floor;
const byRate: Order = (a, b) => b.rate - a.rate;
const byLeft: Order = (a, b) => left(a) - left(b);
const byId: Order = (a, b) => a.debt.id.localeCompare(b.debt.id);
const highestRateFirst: Order = (a, b) => byRate(a, b) || byLeft(a, b) || byId(a, b);
const smallestFirst: Order = (a, b) => byLeft(a, b) || byRate(a, b) || byId(a, b);

/**
 * Without `order` every debt gets only its own minimum, and nothing rolls over.
 * `dealEnds` is the month each PCP's deal ends: until then its floor is charged.
 */
const run = (debts: PayoffDebt[], today: Date, extra: number, order?: Order, dealEnds = new Map<string, number>()) => {
  const live: Live[] = debts.map(debt => ({ debt, balance: debt.balance, min: Math.max(debt.minPayment, 0), rate: 0 }));
  const cleared: PayoffPlan['cleared'] = [];
  let open = live;
  let interest = 0;

  const lastEnd = Math.max(0, ...dealEnds.values());

  for (let month = 1; month <= MAX_MONTHS && (open.length > 0 || month <= lastEnd); month++) {
    // The day of month `today` names, `month - 1` months on, clamped to that month's length.
    const first = new Date(today.getFullYear(), today.getMonth() + month - 1, 1);
    const on = new Date(first.getFullYear(), first.getMonth(), Math.min(today.getDate(), getDaysInMonth(first.getFullYear(), first.getMonth())));

    // Minimums of every debt, cleared ones too: what is not needed goes to the target.
    let pool = extra + live.reduce((sum, d) => sum + d.min, 0);
    for (const d of open) d.rate = rateInForce(d.debt.ratePeriods, d.debt.interestRate, on);
    // At its floor early, a PCP's own payment still meets the interest on it.
    for (const d of live) {
      if (open.includes(d) || month > (dealEnds.get(d.debt.id) ?? 0)) continue;
      const charged = (d.debt.floor * rateInForce(d.debt.ratePeriods, d.debt.interestRate, on)) / 1200;
      interest += charged;
      pool -= Math.min(charged, d.min);
    }
    // Chosen on the balances as the month opens, which are the ones a person can see.
    const targets = order ? [...open].sort(order) : [];
    for (const d of open) {
      const charged = (d.balance * d.rate) / 1200;
      const paid = Math.min(d.min, left(d) + charged);
      d.balance += charged - paid;
      interest += charged;
      pool -= paid;
    }
    for (const d of targets) {
      const paid = Math.max(Math.min(pool, left(d)), 0);
      d.balance -= paid;
      pool -= paid;
    }
    for (const d of open) {
      if (left(d) < HALF_PENNY) cleared.push({ id: d.debt.id, name: d.debt.name, month });
    }
    open = open.filter(d => left(d) >= HALF_PENNY);
  }

  const done = open.length === 0;
  return {
    months: done ? (cleared[cleared.length - 1]?.month ?? 0) : null,
    interest: done ? interest : null,
    cleared,
    neverClears: open.map(d => ({ id: d.debt.id, name: d.debt.name })),
  };
};

const toPlan = ({ interest, ...plan }: ReturnType<typeof run>): PayoffPlan => ({
  ...plan,
  totalInterest: interest === null ? null : pence(interest),
});

/**
 * `today` pays each debt its own minimum. The two strategies add the extra, and
 * the payments freed by cleared debts, to one target at a time, re-chosen each
 * month. A debt already at its floor, or with a non-finite figure, is left out.
 */
export const payoffPlans = (debts: PayoffDebt[], extraPerMonth: number, today: Date): PayoffPlans => {
  const owed = debts.filter(
    d => [d.balance, d.interestRate, d.minPayment, d.floor].every(Number.isFinite) && d.balance - d.floor >= HALF_PENNY,
  );
  const base = run(owed, today, 0);
  // Today's plan reaching the floor is taken as the end of the deal.
  const pcps = owed.filter(d => d.floor > 0);
  const dealEnds = new Map(base.cleared.filter(c => pcps.some(d => d.id === c.id)).map(c => [c.id, c.month]));
  const endUnknown = pcps.some(
    d => !dealEnds.has(d.id) && [d.interestRate, ...(d.ratePeriods ?? []).map(p => p.rate)].some(rate => rate > 0),
  );

  const strategy = (order: Order): StrategyPlan | null => {
    if (!(extraPerMonth > 0) || !Number.isFinite(extraPerMonth) || owed.length === 0) return null;
    const without = run(owed, today, 0, order, dealEnds);
    const result = run(owed, today, extraPerMonth, order, dealEnds);
    return {
      ...toPlan(endUnknown ? { ...result, interest: null } : result),
      saving:
        endUnknown || without.months === null || result.months === null
          ? null
          : { months: without.months - result.months, interest: pence(without.interest! - result.interest!) },
    };
  };

  return { today: toPlan(base), highestRate: strategy(highestRateFirst), smallestBalance: strategy(smallestFirst) };
};
