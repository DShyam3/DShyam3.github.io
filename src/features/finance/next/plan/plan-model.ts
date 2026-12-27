/** What the Plan page says about its goals, its next 60 days and later life. Pure, and every amount comes from the tested sums it is given. */

import type { PlannedForecast } from '@/lib/finance/balance-forecast';
import { addPounds } from '@/lib/finance/budget-plan';
import { addMonths, epochDay } from '@/lib/finance/dates';
import { isSaving, monthsUntil, overByYear, type GoalPlan } from '@/lib/finance/goal-plan';
import {
  projectPension, ukPrivatePensionAccessAge, ukStatePensionAge, ukStatePensionEstimate, ukTaxFreeLumpSum, UK_STATE_PENSION_FULL_YEARS,
  type PensionProjection, type StatePensionEstimate,
} from '@/lib/finance/retirement';
import { runSpendScenario, type ScenarioResult, type ScenarioState } from '@/lib/finance/scenario';
import { formatMonthYear } from '@/lib/format-date';
import type { Goal } from '../../finance-types';

/** How far ahead goals are followed. One not reached by then has no date worth giving. */
export const HORIZON = 600;
/** The furthest month a spend can be tried in. */
export const LATEST = 24;

export type Tone = 'good' | 'warn' | 'bad';

/** Aug 2028, for a number of months from today. */
export const monthAt = (today: string, ahead: number): string => formatMonthYear(`${addMonths(today.slice(0, 7), ahead)}-01`);

/** The months a figure was taken from, oldest first: Sept to Nov, Oct and Nov, or Nov only. */
export function monthsNamed(months: readonly string[]): string {
  const names = months.map(month => formatMonthYear(`${month}-01`).split(' ')[0]!);
  return names.length > 2 ? `${names[0]} to ${names[names.length - 1]}` : names.length === 2 ? names.join(' and ') : `${names[0] ?? ''} only`;
}

/** 11 months, then years: 2 years, or over 2 years. */
export const span = (months: number): string =>
  months < 24 ? `${months} ${months === 1 ? 'month' : 'months'}` : `${months % 12 === 0 ? '' : 'over '}${Math.floor(months / 12)} years`;

/** To the nearest £1,000, or closer for less: an estimate given to the pound would look exact. */
export const near = (amount: number): number => {
  const step = amount >= 10_000 ? 1000 : amount >= 1000 ? 100 : 10;
  return Math.round(amount / step) * step;
};

/** How a goal stands against the date it is wanted by. Nothing to say when it has none. */
export function goalStatus(goal: Goal, part: number, doneIn: number | null, today: string): { text: string; tone: Tone } | null {
  if (goal.targetAmount > 0 && !isSaving({ ...goal, status: 'active' })) return { text: 'Ready to spend', tone: 'good' };
  if (part <= 0) return { text: 'No date yet', tone: 'warn' };
  if (doneIn === null) return { text: 'Out of reach', tone: 'bad' };
  const want = monthsUntil(today, goal.targetDate);
  if (want === null) return null;
  const late = doneIn - want;
  return late > 0 ? { text: `${span(late)} late`, tone: 'bad' } : late < 0 ? { text: `${span(-late)} early`, tone: 'good' } : { text: 'On time', tone: 'good' };
}

/** Ready first, then soonest, then those with no date. By what is saved, so a row holds still while an amount is tried. */
export function inOrder(goals: readonly Goal[], saved: GoalPlan): Goal[] {
  const at = (goal: Goal) => (isSaving(goal) ? saved.doneIn.get(goal.id) ?? HORIZON + 1 : 0);
  return goals.filter(goal => goal.status !== 'archived').sort((a, b) => at(a) - at(b));
}

/** The longest any goal waits because of a spend, in months. Null when one is no longer reached at all. */
export function longestWait(before: GoalPlan, after: GoalPlan): number | null {
  let wait = 0;
  for (const [id, was] of before.doneIn) {
    const now = after.doneIn.get(id) ?? null;
    if (was === null) continue;
    if (now === null) return null;
    wait = Math.max(wait, now - was);
  }
  return wait;
}

/** The rows worth showing at once: the next two, all but bills, and the days the balance is lowest or first below nought. */
export function keyRows({ events, lowest, firstBelowZero }: PlannedForecast): Set<number> {
  const dates = events.map(event => event.date);
  const marked = [lowest.date, ...(firstBelowZero ? [firstBelowZero] : [])].map(date => dates.lastIndexOf(date));
  return new Set(events.flatMap((event, i) => (i < 2 || event.kind !== 'bill' || marked.includes(i) ? [i] : [])));
}

const FITS: ReadonlySet<ScenarioResult['verdict']> = new Set(['comfortable', 'tight']);

export interface SpendAnswer {
  result: ScenarioResult;
  fits: boolean;
  /** The first later month it fits in, in months from now. */
  fitsIn: number | null;
  /** The most that would fit in the month asked about, in round tens. */
  fitsNow: number | null;
}

/** What one spend does in a month, and what would fit instead. `stateIn` is the position in a month from now. */
export function spendAnswer(amount: number, month: number, stateIn: (month: number) => ScenarioState): SpendAnswer {
  const result = runSpendScenario(amount, stateIn(month));
  if (FITS.has(result.verdict)) return { result, fits: true, fitsIn: null, fitsNow: null };
  let fitsIn: number | null = null;
  for (let m = month + 1; m <= LATEST && fitsIn === null; m += 1) if (FITS.has(runSpendScenario(amount, stateIn(m)).verdict)) fitsIn = m;
  const most = Math.floor(result.maxComfortable / 10) * 10;
  return { result, fits: false, fitsIn, fitsNow: most > 0 && most < amount ? most : null };
}

/** What a goal has held from its first day to today. Money it had before its first payment in is there from the start. */
export function savedOverTime(goal: Goal, today: string): { day: number; amount: number }[] {
  const rows = goal.contributions.filter(c => epochDay(c.date) !== undefined && c.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const before = Math.max(0, addPounds(goal.currentAmount, ...rows.map(c => -c.amount)));
  const first = rows[0]?.date ?? today;
  const start = goal.startDate && epochDay(goal.startDate) !== undefined && goal.startDate < first ? goal.startDate : first;
  const points = [{ day: epochDay(start)!, amount: before }];
  for (const c of rows) points.push({ day: epochDay(c.date)!, amount: addPounds(points[points.length - 1]!.amount, c.amount) });
  const last = points[points.length - 1]!;
  // It ends on what the goal holds: that can be typed over, whatever was paid in.
  if (last.day < epochDay(today)!) points.push({ day: epochDay(today)!, amount: goal.currentAmount }); else last.amount = goal.currentAmount;
  return points;
}

export interface LaterLife {
  age: number;
  stopAt: number;
  /** Whole years until then. */
  years: number;
  /** The pension alone, and with the money no goal needs any more. */
  pension: PensionProjection;
  all: PensionProjection;
  accessAge: number;
  stateAge: number;
  /** In the pension on the day it can first be opened. */
  atAccess: number;
  /** Years without work and pensions still locked, then years before the State Pension. Those gone by are not counted. */
  locked: number;
  bridge: number;
  state: StatePensionEstimate;
  /** Of the pension only: other savings are not taxed on the way out. */
  taxFree: number;
  /** A year, before tax, with the State Pension in it. */
  income: number;
}

/** An estimate, in today's money. Money left once goals are met is counted as saved for later. */
export function laterLife({ birthYear, stopAt, growth, niYears, pot, yearly, over, thisYear }: {
  birthYear: number;
  stopAt: number;
  /** Above inflation, percent a year. */
  growth: number;
  niYears: number;
  pot: number;
  /** Paid in from pay a year. */
  yearly: number;
  /** Pounds left for no goal, by month from next month. */
  over: readonly number[];
  thisYear: number;
}): LaterLife {
  const age = thisYear - birthYear;
  const from = Math.max(stopAt, age);
  const years = from - age;
  const inputs = { currentPot: pot, annualContribution: yearly, years, realGrowthPercent: growth };
  const pension = projectPension(inputs);
  const all = projectPension({ ...inputs, extraByYear: overByYear(over) });
  const [accessAge, stateAge] = [ukPrivatePensionAccessAge(birthYear), ukStatePensionAge(birthYear)];
  // A pension still locked once work stops grows on until it opens.
  const grown = (1 + growth / 100) ** Math.max(0, accessAge - from);
  const state = ukStatePensionEstimate(Math.min(UK_STATE_PENSION_FULL_YEARS, niYears + years));
  return {
    age, stopAt, years, pension, all, accessAge, stateAge, state,
    atAccess: pension.years[Math.min(years, Math.max(0, accessAge - age))]!.pot * grown,
    locked: Math.max(0, accessAge - from),
    bridge: Math.max(0, stateAge - Math.max(from, accessAge)),
    taxFree: ukTaxFreeLumpSum(pension.finalPot * grown),
    income: addPounds(all.sustainableAnnualIncome, state.annual),
  };
}
