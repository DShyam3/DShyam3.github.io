import { describe, expect, it } from 'vitest';
import { isSaving, monthsUntil, neededFor, overByYear, partsTotal, planGoals, plannedMoves, savedParts, shareOut, type PlannedGoal } from './goal-plan';
import { monthsToTarget } from './tools';

const goal = (id: string, targetAmount: number, currentAmount: number, monthlyContribution = 0, status?: PlannedGoal['status']): PlannedGoal =>
  ({ id, targetAmount, currentAmount, monthlyContribution, status });
const rainy = goal('rainy', 15000, 12000, 150);
const house = goal('house', 30000, 6000, 300);
const car = goal('car', 9000, 3500, 0);

describe('the parts', () => {
  it('counts only goals still being saved for', () => {
    expect(isSaving(rainy)).toBe(true);
    expect([goal('full', 900, 900, 50), goal('old', 900, 0, 50, 'archived'), goal('nothing', 0, 0, 50)].map(isSaving)).toEqual([false, false, false]);
    expect(savedParts([rainy, goal('full', 900, 900, 50), house])).toEqual(new Map([['rainy', 150], ['house', 300]]));
  });

  it('gives the same parts back for the same total, odd pence and all', () => {
    const parts = new Map([['a', 33.33], ['b', 66.67]]);
    expect(shareOut(parts, 100)).toEqual(parts);
  });

  it('shares a whole total in whole pounds that add up to it', () => {
    const shared = shareOut(new Map([['a', 100], ['b', 100], ['c', 100]]), 250);
    expect([...shared.values()]).toEqual([84, 83, 83]);
    expect(shareOut(savedParts([rainy, house]), 600)).toEqual(new Map([['rainy', 200], ['house', 400]]));
  });

  it('shares a total with pence in pence', () => {
    const shared = shareOut(new Map([['a', 1], ['b', 2]]), 10.01);
    expect([...shared.values()]).toEqual([3.34, 6.67]);
    expect(partsTotal(shared)).toBe(10.01);
  });

  it('shares equally when no goal gets anything yet, and takes everything away at nought', () => {
    expect(shareOut(new Map([['a', 0], ['b', 0]]), 75)).toEqual(new Map([['a', 38], ['b', 37]]));
    expect(shareOut(new Map([['a', 20], ['b', 10]]), 0)).toEqual(new Map([['a', 0], ['b', 0]]));
    expect(shareOut(new Map(), 100).size).toBe(0);
  });
});

describe('planGoals', () => {
  it('agrees with monthsToTarget for a goal on its own', () => {
    for (const [target, saved, part] of [[1000, 0, 100], [1000, 0, 300], [1000, 999.99, 5], [30000, 6000, 333.33]] as const) {
      const only = goal('only', target, saved, part);
      expect(planGoals([only], savedParts([only]), 600).doneIn.get('only')).toBe(monthsToTarget(target, saved, part));
    }
  });

  it('passes a finished goal’s money to the goal still open', () => {
    const plan = planGoals([rainy, house], savedParts([rainy, house]), 600);
    // 20 months of 150. By then the house has 12,000; the last 18,000 goes in at 450.
    expect(plan.doneIn).toEqual(new Map([['rainy', 20], ['house', 60]]));
    expect(monthsToTarget(30000, 6000, 300)).toBe(80);
    expect(plan.allDoneIn).toBe(60);
  });

  it('leaves the rest for no goal once the last is reached, from the month it is', () => {
    const plan = planGoals([goal('a', 250, 0, 100)], new Map([['a', 100]]), 5);
    expect(plan.over).toEqual([0, 0, 50, 100, 100]);
  });

  it('never gives a goal with nothing going in a date, or another goal’s money', () => {
    const plan = planGoals([goal('a', 100, 0, 100), car], new Map([['a', 100], ['car', 0]]), 24);
    expect(plan.doneIn).toEqual(new Map([['a', 1], ['car', null]]));
    expect(plan.over.slice(0, 2)).toEqual([0, 100]);
    expect(plan.allDoneIn).toBe(1);
  });

  it('has no date for a goal not reached within the months asked for, and none at nought', () => {
    expect(planGoals([house], new Map([['house', 1]]), 12)).toMatchObject({ allDoneIn: null, doneIn: new Map([['house', null]]) });
    expect(planGoals([house], new Map([['house', 0]]), 12)).toMatchObject({ allDoneIn: null, over: Array(12).fill(0) });
    expect(planGoals([], new Map(), 12).allDoneIn).toBeNull();
  });

  it('pays for a spend first, from its month', () => {
    const a = goal('a', 300, 0, 100);
    const parts = new Map([['a', 100]]);
    expect(planGoals([a], parts, 12, { amount: 150, month: 0 }).doneIn.get('a')).toBe(5);
    // Two months already in by then.
    expect(planGoals([a], parts, 12, { amount: 100, month: 3 }).doneIn.get('a')).toBe(4);
    // Reached before the spend comes.
    expect(planGoals([a], parts, 12, { amount: 100, month: 4 }).doneIn.get('a')).toBe(3);
  });

  it('never loses or makes a penny', () => {
    const goals = [goal('a', 100.01, 0, 33.33), goal('b', 77.7, 0, 21.11), goal('c', 50, 0, 10.01)];
    const parts = savedParts(goals);
    const plan = planGoals(goals, parts, 10);
    const paid = Math.round(partsTotal(parts) * 100) * 10;
    expect(paid - Math.round(plan.over.reduce((sum, amount) => sum + amount, 0) * 100)).toBe(10001 + 7770 + 5000);
  });

  it('adds what is left over into years from now', () => {
    expect(overByYear([...Array(12).fill(0), ...Array(12).fill(10), 5])).toEqual([0, 120, 5]);
  });
});

describe('neededFor', () => {
  const goals = [rainy, house];
  const parts = savedParts(goals);

  it('is the least that makes the date, with the others keeping theirs', () => {
    const by = 54;
    const amount = neededFor('house', goals, parts, by)!;
    const at = (part: number) => planGoals(goals, new Map(parts).set('house', part), 600).doneIn.get('house')!;
    expect(at(amount)).toBeLessThanOrEqual(by);
    expect(at(amount - 5)).toBeGreaterThan(by);
  });

  it('rounds up to £5 and works from nothing going in', () => {
    expect(neededFor('car', [car], new Map([['car', 0]]), 30)).toBe(185);
  });

  it('asks for more when a spend is taken first', () => {
    expect(neededFor('car', [car], new Map([['car', 0]]), 30, { amount: 800, month: 0 })).toBe(210);
  });

  it('has no answer for a date this month or gone, or a goal already full', () => {
    expect(neededFor('house', goals, parts, 0)).toBeNull();
    expect(neededFor('house', goals, parts, -3)).toBeNull();
    expect(neededFor('full', [goal('full', 10, 10)], new Map(), 5)).toBeNull();
  });
});

describe('plannedMoves', () => {
  const base = { today: '2026-12-23', bankHolidays: ['2026-12-25', '2026-12-28', '2027-01-01'], total: 600, paidIn: [] };

  it('puts money away on the working day after pay', () => {
    // 31 December is a Thursday, then a bank holiday and a weekend. 29 January is a Friday.
    expect(plannedMoves({ ...base, paydays: ['2026-12-31', '2027-01-29'] })).toEqual([
      { date: '2027-01-04', kind: 'put', amount: 600 }, { date: '2027-02-01', kind: 'put', amount: 600 },
    ]);
  });

  it('does it once a month for weekly pay, and never without pay', () => {
    expect(plannedMoves({ ...base, paydays: ['2027-01-08', '2027-01-15', '2027-01-22', '2027-02-05'] }).map(m => m.date)).toEqual(['2027-01-11', '2027-02-08']);
    expect(plannedMoves({ ...base, paydays: [] })).toEqual([]);
  });

  it('still puts away tomorrow what came with pay today, less what has gone in since', () => {
    const paid = { ...base, paydays: ['2026-11-25', '2026-12-23', '2027-01-25'] };
    expect(plannedMoves(paid)).toEqual([{ date: '2026-12-24', kind: 'put', amount: 600 }, { date: '2027-01-26', kind: 'put', amount: 600 }]);
    expect(plannedMoves({ ...paid, paidIn: [{ date: '2026-12-23', amount: 450 }, { date: '2026-12-05', amount: 600 }] })[0]).toEqual({ date: '2026-12-24', kind: 'put', amount: 150 });
    expect(plannedMoves({ ...paid, paidIn: [{ date: '2026-12-23', amount: 900 }] }).map(m => m.date)).toEqual(['2027-01-26']);
  });

  it('counts money put away in a new month for the pay it came from, not the next', () => {
    // Paid on Friday 26 February, put away on Monday 1 March. The March pay has its own.
    expect(plannedMoves({ ...base, today: '2027-03-02', bankHolidays: [], paydays: ['2027-02-26', '2027-03-26'], paidIn: [{ date: '2027-03-01', amount: 600 }] })).toEqual([{ date: '2027-03-29', kind: 'put', amount: 600 }]);
  });

  it('spends on the first of its month and puts less away until it is paid for', () => {
    expect(plannedMoves({ ...base, paydays: ['2026-12-31', '2027-01-29', '2027-02-26'], spend: { amount: 800, month: 1 } })).toEqual([
      { date: '2027-01-01', kind: 'spend', amount: 800 }, { date: '2027-02-01', kind: 'put', amount: 400 }, { date: '2027-03-01', kind: 'put', amount: 600 },
    ]);
  });

  it('spends today for this month, and crosses the year', () => {
    expect(plannedMoves({ ...base, total: 0, paydays: [], spend: { amount: 50, month: 0 } })).toEqual([{ date: '2026-12-23', kind: 'spend', amount: 50 }]);
    expect(plannedMoves({ ...base, total: 0, paydays: [], spend: { amount: 50, month: 13 } })[0]!.date).toBe('2028-01-01');
  });
});

describe('monthsUntil', () => {
  it('counts calendar months, and has nothing for no date', () => {
    expect(monthsUntil('2026-12-23', '2027-02-01')).toBe(2);
    expect(monthsUntil('2026-12-23', '2026-11-30')).toBe(-1);
    expect([monthsUntil('2026-12-23', ''), monthsUntil('2026-12-23', undefined)]).toEqual([null, null]);
  });
});
