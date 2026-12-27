import { describe, expect, it } from 'vitest';
import type { PlannedEvent, PlannedForecast } from '@/lib/finance/balance-forecast';
import { planGoals, savedParts } from '@/lib/finance/goal-plan';
import type { ScenarioState } from '@/lib/finance/scenario';
import type { Goal } from '../../finance-types';
import { goalStatus, inOrder, keyRows, laterLife, longestWait, monthAt, monthsNamed, near, savedOverTime, span, spendAnswer } from './plan-model';

const TODAY = '2026-12-23';
const goal = (over: Partial<Goal> = {}): Goal => ({ id: 'g', name: 'Goal', targetAmount: 1000, currentAmount: 200, targetDate: '2027-06-30', contributions: [], ...over });

describe('words', () => {
  it('names a month from now, across the year', () => {
    expect([monthAt(TODAY, 0), monthAt(TODAY, 1), monthAt(TODAY, 20)]).toEqual(['Dec 2026', 'Jan 2027', 'Aug 2028']);
  });
  it('gives months, then years without rounding them down unsaid', () => {
    expect([1, 11, 23, 24, 30, 36].map(span)).toEqual(['1 month', '11 months', '23 months', '2 years', 'over 2 years', '3 years']);
  });
  it('rounds an estimate to what it can bear', () => {
    expect([0, 47, 1449, 12_600, 436_499].map(near)).toEqual([0, 50, 1400, 13_000, 436_000]);
  });
});

describe('monthsNamed', () => {
  it('names a run, a pair or one month', () => {
    expect(monthsNamed(['2026-11', '2026-12', '2027-01'])).toBe('Nov to Jan');
    expect(monthsNamed(['2026-09', '2026-11'])).toBe('Sept and Nov');
    expect(monthsNamed(['2026-11'])).toBe('Nov only');
  });
});

describe('goalStatus', () => {
  it('sets the month it is reached against the one it is wanted by', () => {
    expect([4, 6, 9].map(done => goalStatus(goal(), 100, done, TODAY)!.text)).toEqual(['2 months early', 'On time', '3 months late']);
  });
  it('is ready when full, archived or not, and undated with nothing going in', () => {
    expect(goalStatus(goal({ currentAmount: 1000 }), 0, null, TODAY)!.text).toBe('Ready to spend');
    expect(goalStatus(goal({ currentAmount: 1200, status: 'archived' }), 0, null, TODAY)!.text).toBe('Ready to spend');
    expect(goalStatus(goal(), 0, null, TODAY)!.text).toBe('No date yet');
    expect(goalStatus(goal(), 1, null, TODAY)!.text).toBe('Out of reach');
  });
  it('says nothing for a goal wanted by no date', () => {
    expect(goalStatus(goal({ targetDate: '' }), 100, 8, TODAY)).toBeNull();
  });
});

describe('goals in order, and how long they wait', () => {
  const goals = [
    goal({ id: 'idle' }), goal({ id: 'late', monthlyContribution: 50 }), goal({ id: 'soon', monthlyContribution: 400 }),
    goal({ id: 'full', currentAmount: 1000 }), goal({ id: 'old', status: 'archived' }),
  ];
  const saved = planGoals(goals, savedParts(goals), 600);
  it('puts what is ready first, then the soonest, then the undated, and leaves out the archived', () => {
    expect(inOrder(goals, saved).map(g => g.id)).toEqual(['full', 'soon', 'late', 'idle']);
  });
  it('finds the longest wait, none, and a goal never reached', () => {
    const parts = savedParts(goals);
    expect(longestWait(saved, saved)).toBe(0);
    expect(longestWait(saved, planGoals(goals, parts, 600, { amount: 900, month: 0 }))).toBe(2);
    expect(longestWait(saved, planGoals(goals, parts, 600, { amount: 1e9, month: 0 }))).toBeNull();
  });
});

describe('keyRows', () => {
  const event = (date: string, kind: PlannedEvent['kind'] = 'bill'): PlannedEvent => ({ date, kind, amount: 1, label: kind, after: 0 });
  const forecast = (over: Partial<PlannedForecast>): PlannedForecast => ({
    events: [event('2027-01-01'), event('2027-01-02'), event('2027-01-03'), event('2027-01-04', 'pay'), event('2027-01-05'), event('2027-01-05'), event('2027-01-06')],
    lowest: { date: '2027-01-05', balance: 1 }, firstBelowZero: null, endBalance: 1, ...over,
  });
  it('keeps the next two, pay, and the last row of the lowest day', () => {
    expect([...keyRows(forecast({}))]).toEqual([0, 1, 3, 5]);
  });
  it('keeps the first day below nought, and copes with a lowest day that has no row', () => {
    expect([...keyRows(forecast({ firstBelowZero: '2027-01-03', lowest: { date: '2026-12-23', balance: 1 } }))]).toEqual([0, 1, 2, 3]);
  });
});

describe('spendAnswer', () => {
  const stateIn = (month: number): ScenarioState => ({ freeToSpend: 500 + month * 300, daysRemainingInMonth: 30, liquidAssets: 5000, emergencyFundTarget: 1000, monthlySurplus: 0, goals: [] });
  it('says yes and offers nothing else', () => {
    expect(spendAnswer(200, 0, stateIn)).toMatchObject({ fits: true, fitsIn: null, fitsNow: null });
  });
  it('finds the first month it fits and what fits now', () => {
    // 1,000 needs 500 + 300 a month.
    expect(spendAnswer(1000, 0, stateIn)).toMatchObject({ fits: false, fitsIn: 2, fitsNow: 400, result: { verdict: 'over_budget' } });
  });
  it('has no month to offer when it never fits', () => {
    expect(spendAnswer(90_000, 3, stateIn)).toMatchObject({ fits: false, fitsIn: null, result: { verdict: 'unaffordable' } });
  });
});

describe('savedOverTime', () => {
  const paid = (date: string, amount: number) => ({ id: date, date, amount });
  it('adds payments up from the start date to today', () => {
    const points = savedOverTime(goal({ startDate: '2026-10-01', currentAmount: 300, contributions: [paid('2026-12-01', 200), paid('2026-11-01', 100)] }), TODAY);
    expect(points.map(p => p.amount)).toEqual([0, 100, 300, 300]);
    expect(points[3]!.day - points[0]!.day).toBe(83);
  });
  it('starts from money it already had', () => {
    expect(savedOverTime(goal({ currentAmount: 500, contributions: [paid('2026-12-01', 200)] }), TODAY).map(p => p.amount)).toEqual([300, 500, 500]);
    expect(savedOverTime(goal(), TODAY)).toEqual([expect.objectContaining({ amount: 200 })]);
  });
});

describe('laterLife', () => {
  const inputs = { birthYear: 1994, stopAt: 67, growth: 3, niYears: 10, pot: 20_000, yearly: 4800, over: [], thisYear: 2026 };
  it('is the pension alone when nothing is left over from goals', () => {
    const later = laterLife(inputs);
    expect(later).toMatchObject({ age: 32, years: 35, locked: 0, state: { qualifyingYears: 35 } });
    expect(later.all).toEqual(later.pension);
    expect(later.atAccess).toBe(later.pension.years[later.accessAge - 32]!.pot);
  });
  it('adds what goals leave to the total, and never to the pension or its tax-free cash', () => {
    const [plain, more] = [laterLife(inputs), laterLife({ ...inputs, over: [...Array(24).fill(0), ...Array(576).fill(100)] })];
    expect(more.pension).toEqual(plain.pension);
    expect(more.taxFree).toBe(plain.taxFree);
    // 33 years of 1,200, and what it grows by.
    expect(more.all.totalContributed - plain.all.totalContributed).toBe(39_600);
    expect(more.income).toBeGreaterThan(plain.income);
  });
  it('counts the years pensions stay locked, then the years before the State Pension', () => {
    const early = laterLife({ ...inputs, stopAt: 55 });
    expect([early.locked, early.bridge]).toEqual([early.accessAge - 55, early.stateAge - early.accessAge]);
  });
  it('lets a locked pension grow until it opens', () => {
    const early = laterLife({ ...inputs, stopAt: 55 });
    expect(early.atAccess).toBeCloseTo(early.pension.finalPot * 1.03 ** (early.accessAge - 55), 2);
    expect(early.taxFree).toBeCloseTo(early.atAccess / 4, 0);
  });
  it('does not count years that have gone by', () => {
    const at52 = laterLife({ ...inputs, birthYear: 1974, stopAt: 50 });
    expect([at52.age, at52.locked]).toEqual([52, at52.accessAge - 52]);
    expect(laterLife({ ...inputs, birthYear: 1950, stopAt: 60 })).toMatchObject({ locked: 0, bridge: 0 });
  });
  it('holds at today for someone past the age they stop', () => {
    expect(laterLife({ ...inputs, birthYear: 1950 })).toMatchObject({ years: 0, all: { finalPot: 20_000 }, atAccess: 20_000 });
  });
});
