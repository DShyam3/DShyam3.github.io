import { describe, expect, it } from 'vitest';
import { leftThisMonth, runSpendScenario, stateInMonth, type ScenarioState } from './scenario';

const base: ScenarioState = {
  freeToSpend: 1000,
  daysRemainingInMonth: 10,
  liquidAssets: 5000,
  emergencyFundTarget: 2000,
  monthlySurplus: 500,
  goals: [
    { id: 'g1', name: 'Emergency Fund', targetAmount: 15000, currentAmount: 12500, monthlyContribution: 500 },
    { id: 'g2', name: 'India Trip', targetAmount: 3000, currentAmount: 0, monthlyContribution: 0 },
  ],
};

describe('verdicts', () => {
  it('is comfortable when plenty is left', () => {
    expect(runSpendScenario(100, base).verdict).toBe('comfortable');
  });

  it('is tight once little of the month is left', () => {
    // 850 spent of 1000 leaves 150, under the 20% of 1000 threshold.
    expect(runSpendScenario(850, base).verdict).toBe('tight');
  });

  it('is over budget when it takes free-to-spend negative', () => {
    expect(runSpendScenario(1200, base).verdict).toBe('over_budget');
  });

  it('reports the emergency fund before the budget when both are hit', () => {
    // 3500 leaves 1500 liquid against a 2000 target, and also busts the budget.
    const r = runSpendScenario(3500, base);
    expect(r.verdict).toBe('breaks_emergency_fund');
    expect(r.emergencyShortfall).toBe(500);
  });

  it('is unaffordable when the cash is not there, above every other concern', () => {
    expect(runSpendScenario(6000, base).verdict).toBe('unaffordable');
  });

  it('treats spending exactly the liquid balance as affordable, not unaffordable', () => {
    expect(runSpendScenario(5000, base).verdict).not.toBe('unaffordable');
  });
});

describe('figures', () => {
  it('reduces free-to-spend and liquid by the amount', () => {
    const r = runSpendScenario(250, base);
    expect(r.freeToSpendAfter).toBe(750);
    expect(r.liquidAfter).toBe(4750);
  });

  it('spreads what is left across the days remaining', () => {
    expect(runSpendScenario(500, base).dailyAllowanceAfter).toBe(50);
  });

  it('never reports a negative daily allowance', () => {
    expect(runSpendScenario(2000, base).dailyAllowanceAfter).toBe(0);
  });

  it('does not divide by zero on the last day of the month', () => {
    const r = runSpendScenario(100, { ...base, daysRemainingInMonth: 0 });
    expect(Number.isFinite(r.dailyAllowanceAfter)).toBe(true);
    expect(r.dailyAllowanceAfter).toBe(900);
  });

  it('treats a negative amount as no spend rather than income', () => {
    const r = runSpendScenario(-500, base);
    expect(r.amount).toBe(0);
    expect(r.freeToSpendAfter).toBe(1000);
  });
});

describe('goal impact', () => {
  it('delays a funded goal by the months of contribution it consumes', () => {
    // 800 against a 500/month contribution is two whole months.
    expect(runSpendScenario(800, base).goalImpacts[0].monthsDelayed).toBe(2);
  });

  it('reports null rather than a delay for an unfunded goal', () => {
    expect(runSpendScenario(800, base).goalImpacts[1].monthsDelayed).toBeNull();
  });

  it('names each goal so a caller need not join back to the source', () => {
    expect(runSpendScenario(10, base).goalImpacts.map(g => g.name)).toEqual([
      'Emergency Fund',
      'India Trip',
    ]);
  });
});

describe('alternatives', () => {
  it('offers the largest spend that stays comfortable', () => {
    // 20% short of 1000 free-to-spend, and well inside the 3000 of reserve
    // headroom, so the budget is the binding constraint here.
    expect(runSpendScenario(900, base).maxComfortable).toBe(800);
  });

  it('never advises an amount that would break the emergency fund', () => {
    // 2400 liquid against a 2000 target leaves 400 of headroom, which binds
    // long before 80% of the 1000 free-to-spend does. Advising 800 here would
    // contradict the verdict shown beside it.
    const tightReserve = { ...base, liquidAssets: 2400 };
    const r = runSpendScenario(900, tightReserve);
    expect(r.maxComfortable).toBe(400);
    expect(runSpendScenario(r.maxComfortable, tightReserve).verdict).not.toBe(
      'breaks_emergency_fund',
    );
  });

  it('offers nothing when there is no headroom at all', () => {
    const noReserve = { ...base, liquidAssets: 1500, emergencyFundTarget: 2000 };
    expect(runSpendScenario(100, noReserve).maxComfortable).toBe(0);
  });

  it('needs no saving when the cash is already there', () => {
    expect(runSpendScenario(900, base).monthsToSaveInstead).toBe(0);
  });

  it('counts the months of surplus needed to cover a shortfall', () => {
    // 6000 wanted, 5000 liquid, 500 a month: two months.
    expect(runSpendScenario(6000, base).monthsToSaveInstead).toBe(2);
  });

  it('reports null, not Infinity, when there is no surplus to save from', () => {
    const r = runSpendScenario(6000, { ...base, monthlySurplus: 0 });
    expect(r.monthsToSaveInstead).toBeNull();
  });
});

describe('determinism', () => {
  it('gives the same answer twice', () => {
    expect(runSpendScenario(432.1, base)).toEqual(runSpendScenario(432.1, base));
  });

  it('does not mutate the state it is given', () => {
    const snapshot = JSON.parse(JSON.stringify(base));
    runSpendScenario(999, base);
    expect(base).toEqual(snapshot);
  });
});

describe('leftThisMonth', () => {
  const budget = { amount: 2000, total: 2050.5, spent: 1200.25 };

  it('is the budget and what came over, less what has gone and the bills to come', () => {
    expect(leftThisMonth({ budget, income: 3000, spent: 1500, bills: { left: 300, ticked: 0 } })).toBe(550.25);
  });

  it('goes below nought when the bills to come are more than is left', () => {
    expect(leftThisMonth({ budget, income: 3000, spent: 1500, bills: { left: 900, ticked: 0 } })).toBe(-49.75);
  });

  it('counts a bill ticked by hand as gone, though no payment shows it', () => {
    expect(leftThisMonth({ budget, income: 3000, spent: 1500, bills: { left: 300, ticked: 50 } })).toBe(500.25);
  });

  it('measures against pay when no budget is set', () => {
    expect(leftThisMonth({ budget: { amount: 0, total: 0, spent: 0 }, income: 3000, spent: 1500, bills: { left: 300, ticked: 0 } })).toBe(1200);
  });
});

describe('stateInMonth', () => {
  const money = { afterBudgets: 900, putAway: 600 };

  it('is the same position for this month', () => {
    expect(stateInMonth(base, { ahead: 0, days: 31 }, money)).toBe(base);
  });

  it('has that month’s put-away money and what built up by then', () => {
    expect(stateInMonth(base, { ahead: 1, days: 31 }, money)).toMatchObject({ freeToSpend: 900, liquidAssets: 5900, daysRemainingInMonth: 31 });
    expect(stateInMonth(base, { ahead: 3, days: 31 }, money)).toMatchObject({ freeToSpend: 1500, liquidAssets: 7700 });
    // 800 leaves 100 of 900, then 400 of 1,200.
    expect(runSpendScenario(800, stateInMonth(base, { ahead: 1, days: 31 }, money)).verdict).toBe('tight');
    expect(runSpendScenario(800, stateInMonth(base, { ahead: 2, days: 28 }, money)).verdict).toBe('comfortable');
  });

  it('counts other savings as cash that is spoken for', () => {
    // 200 of the 900 is saved elsewhere: the cash still grows by 900, and 100 a month is unclaimed.
    expect(stateInMonth(base, { ahead: 2, days: 28 }, { ...money, setAside: 200 })).toMatchObject({ freeToSpend: 800, liquidAssets: 6800 });
  });

  it('gets worse, not better, when more goes out than comes in', () => {
    const short = { afterBudgets: 500, putAway: 600 };
    expect(stateInMonth(base, { ahead: 2, days: 28 }, short).freeToSpend).toBe(400);
    expect(stateInMonth(base, { ahead: 12, days: 31 }, { afterBudgets: -900, putAway: 0 })).toMatchObject({ liquidAssets: 0 });
  });

  it('measures the cash alone when pay or budgets are not known', () => {
    expect(stateInMonth(base, { ahead: 6, days: 30 }, { afterBudgets: null, putAway: 600 })).toMatchObject({ freeToSpend: 5000, liquidAssets: 5000 });
  });
});
