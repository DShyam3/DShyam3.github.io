import { describe, expect, it } from 'vitest';
import { clearedYearOf, projectDebtBalance } from './debt';
import { paymentMonth, payoffPlans, type PayoffDebt } from './debt-what-if';

const today = new Date(2027, 0, 15);
const debt = (id: string, over: Partial<PayoffDebt> = {}): PayoffDebt => ({
  id, name: `Debt ${id}`, balance: 1000, interestRate: 0, minPayment: 100, floor: 0, ...over,
});
const order = (plan: { cleared: { id: string; month: number }[] }) => plan.cleared.map(c => [c.id, c.month]);

describe('payoffPlans', () => {
  it('has nothing to show for no debts', () => {
    expect(payoffPlans([], 50, today)).toEqual({
      today: { months: 0, totalInterest: 0, cleared: [], neverClears: [] },
      highestRate: null,
      smallestBalance: null,
    });
  });

  it('halves the term of one 0% debt when the payment doubles', () => {
    const r = payoffPlans([debt('a')], 100, today);
    expect(r.today.months).toBe(10);
    expect(r.highestRate).toMatchObject({ months: 5, totalInterest: 0, saving: { months: 5, interest: 0 } });
    expect(r.smallestBalance).toEqual(r.highestRate);
  });

  it('works the interest by hand', () => {
    // 1000 at 1% a month: 510, then 15.10, then 0. With 500 extra: 10, then 0.
    const r = payoffPlans([debt('a', { interestRate: 12, minPayment: 500 })], 500, today);
    expect(r.today).toMatchObject({ months: 3, totalInterest: 15.25 });
    expect(r.highestRate).toMatchObject({ months: 2, totalInterest: 10.1, saving: { months: 1, interest: 5.15 } });
  });

  it('rolls the freed payment and the month left over to the next target', () => {
    const r = payoffPlans([debt('big'), debt('small', { balance: 300 })], 50, today);
    expect(order(r.today)).toEqual([['small', 3], ['big', 10]]);
    expect(order(r.smallestBalance!)).toEqual([['small', 2], ['big', 6]]);
    expect(r.smallestBalance!.saving).toEqual({ months: 1, interest: 0 });
  });

  it('passes a clearing month left over on within the same month', () => {
    const r = payoffPlans([debt('a', { balance: 100 }), debt('b', { balance: 200 })], 100, today);
    // Pool of 300: both clear at once.
    expect(order(r.smallestBalance!)).toEqual([['a', 1], ['b', 1]]);
  });

  it('re-chooses the highest rate when a promo rate ends', () => {
    const fixed = debt('fixed', { balance: 5000, interestRate: 10 });
    const promo = debt('promo', {
      balance: 6000, interestRate: 30,
      ratePeriods: [{ effectiveFrom: '2027-01-01', rate: 0 }, { effectiveFrom: '2027-03-01', rate: 30 }],
    });
    expect(payoffPlans([fixed, promo], 200, today).highestRate!.cleared[0].id).toBe('promo');
    const stillPromo = { ...promo, ratePeriods: [{ effectiveFrom: '2027-01-01', rate: 0 }] };
    expect(payoffPlans([fixed, stillPromo], 200, today).highestRate!.cleared[0].id).toBe('fixed');
  });

  it('charges the new rate from the month its day is reached', () => {
    const r = payoffPlans(
      [debt('a', { balance: 300, ratePeriods: [{ effectiveFrom: '2027-03-15', rate: 12 }] })], 0, today,
    );
    // Months 1 and 2 are free; 1% on 100 on 15 March, then on the 1 left.
    expect(r.today).toMatchObject({ months: 4, totalInterest: 1.01 });
  });

  it('stops a PCP at its final payment and frees its payment', () => {
    const pcp = debt('pcp', { balance: 10000, floor: 4000, minPayment: 500 });
    const alone = payoffPlans([pcp], 500, today);
    expect(alone.today.months).toBe(12);
    expect(alone.highestRate!.months).toBe(6);
    const both = payoffPlans([pcp, debt('card', { balance: 9000 })], 500, today);
    expect(order(both.smallestBalance!)).toEqual([['pcp', 6], ['card', 14]]);
  });

  it('goes on charging a PCP its final payment until the deal ends', () => {
    const pcp = debt('pcp', { balance: 15000, interestRate: 8, minPayment: 300, floor: 8000 });
    const r = payoffPlans([pcp], 200, today).highestRate!;
    expect(r.saving!.interest).toBeGreaterThan(360);
    expect(r.saving!.interest).toBeLessThan(375);
  });

  it('rolls only what a PCP floor does not need to the next debt', () => {
    // 21 in month 1, then 12 a month on the 1200 floor: 88 of the PCP's 100 goes on, so the card is 1 short in month 3.
    const pcp = debt('pcp', { balance: 2100, floor: 1200, interestRate: 12, minPayment: 100 });
    const r = payoffPlans([pcp, debt('card', { balance: 2356 })], 900, today);
    const ends = r.today.cleared.find(c => c.id === 'pcp')!.month;
    expect(order(r.smallestBalance!)).toEqual([['pcp', 1], ['card', 4]]);
    expect(r.smallestBalance!.totalInterest).toBe(21 + 12 * (ends - 1));
  });

  it('has no total for a PCP whose deal has no end in today’s plan', () => {
    const pcp = debt('pcp', { balance: 10000, floor: 4000, interestRate: 24, minPayment: 50 });
    const r = payoffPlans([pcp], 1000, today).highestRate!;
    expect(r.months).toBeGreaterThan(0);
    expect(r).toMatchObject({ totalInterest: null, saving: null });
  });

  it('counts only what the extra does, not what rolling payments over does', () => {
    const debts = [debt('a', { balance: 3000, minPayment: 300 }), debt('b', { balance: 15000, interestRate: 9, minPayment: 250 })];
    const r = payoffPlans(debts, 1, today).highestRate!;
    expect(r.saving!.interest).toBeGreaterThan(0);
    expect(r.saving!.interest).toBeLessThan(100);
  });

  it('dates the last payment as the balance projection does', () => {
    const on = new Date(2027, 0, 1);
    const r = payoffPlans([debt('a', { balance: 1200 })], 0, on);
    expect(paymentMonth(r.today.months!, on)).toBe('2028-01-01');
    const points = projectDebtBalance(
      { balance: 1200, interestRate: 0, minPayment: 100 },
      { grossSalary: 0, repaymentRate: 0, threshold: 0, currentYear: 2027, today: on },
    );
    expect(clearedYearOf(points, 0, on)).toBe(2028);
  });

  it('reports a debt whose payment is under the interest as never clearing', () => {
    const d = debt('a', { balance: 10000, interestRate: 24, minPayment: 100 });
    const small = payoffPlans([d], 50, today);
    expect(small.today).toEqual({ months: null, totalInterest: null, cleared: [], neverClears: [{ id: 'a', name: 'Debt a' }] });
    expect(small.highestRate).toMatchObject({ months: null, totalInterest: null, saving: null });
    const big = payoffPlans([d], 500, today);
    expect(big.highestRate!.months).toBeGreaterThan(0);
    expect(big.highestRate!.saving).toBeNull();
  });

  it('handles a zero minimum payment', () => {
    const r = payoffPlans([debt('a', { minPayment: 0 })], 250, today);
    expect(r.today.months).toBeNull();
    expect(r.highestRate!.months).toBe(4);
  });

  it('leaves out a debt with nothing owed, and its payment', () => {
    const r = payoffPlans([debt('a'), debt('paid', { balance: 0 }), debt('credit', { balance: -20 })], 100, today);
    expect(order(r.highestRate!)).toEqual([['a', 5]]);
  });

  it.each([0, -50, Number.NaN])('has no strategy for an extra of %s', extra => {
    const r = payoffPlans([debt('a')], extra, today);
    expect(r.highestRate).toBeNull();
    expect(r.smallestBalance).toBeNull();
    expect(r.today.months).toBe(10);
  });

  it('breaks rate ties by balance and balance ties by rate, then id', () => {
    const rateTie = payoffPlans([debt('a', { balance: 2000 }), debt('b')], 100, today);
    expect(rateTie.highestRate!.cleared[0].id).toBe('b');
    const balanceTie = payoffPlans([debt('a', { interestRate: 5 }), debt('b', { interestRate: 6 })], 100, today);
    expect(balanceTie.smallestBalance!.cleared[0].id).toBe('b');
    const full = payoffPlans([debt('b'), debt('a')], 100, today);
    expect(full.highestRate!.cleared[0].id).toBe('a');
  });

  it.each([
    [[[3000, 25, 90], [800, 5, 40]], 100],
    [[[12000, 7, 250], [2500, 19, 75], [900, 0, 50]], 200],
    [[[200000, 4.5, 1100], [6000, 22, 180]], 400],
  ])('never costs more interest taking the highest rate first: %j', (rows, extra) => {
    const debts = rows.map(([balance, interestRate, minPayment], i) => debt(`d${i}`, { balance, interestRate, minPayment }));
    const r = payoffPlans(debts, extra, today);
    expect(r.highestRate!.totalInterest!).toBeLessThanOrEqual(r.smallestBalance!.totalInterest!);
  });
});
