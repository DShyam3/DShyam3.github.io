import { describe, expect, it } from 'vitest';
import { simulateStudentLoan, STUDENT_LOAN_DEFAULT_ASSUMPTIONS } from '@/lib/finance';
import { awayFrom, checkPairs, percent, repayingLoans, roughly, signed, yearsFromDraws, type SimulateFrom } from './loan-model';

const draws = [
  { id: 'a', date: '2019-10-01', amount: 9250, label: 'Tuition' },
  { id: 'b', date: '2020-02-01', amount: 3000, label: 'Maintenance' },
  { id: 'c', date: '2021-10-01', amount: 9250, label: 'Tuition fee' },
];

describe('amounts and dates in words', () => {
  it('signs an amount only when it reads as something', () => {
    expect(signed(201.4)).toBe('+£201.40');
    expect(signed(-96)).toBe('−£96.00');
    expect(signed(-0)).toBe('£0.00');
    expect(signed(-20, roughly)).toBe('£0');
    expect(signed(16940, roughly)).toBe('+£16,900');
  });

  it('drops trailing noughts from a rate', () => {
    expect([percent(6), percent(4.1), percent(5.714)]).toEqual(['6%', '4.1%', '5.71%']);
  });

  it('counts months under two years, years after, and nothing once it is here', () => {
    expect(awayFrom('2026-12-23', '2053-04-01')).toBe('26 years away');
    expect(awayFrom('2026-12-23', '2028-11-01')).toBe('23 months away');
    expect(awayFrom('2026-12-23', '2027-01-01')).toBe('1 month away');
    expect(awayFrom('2026-12-23', '2026-12-01')).toBeNull();
  });
});

describe('yearsFromDraws', () => {
  it('keeps a year out as a row of nothing in the simulator', () => {
    expect(yearsFromDraws(draws)).toEqual({
      courseStart: '2019-09-01',
      years: [{ tuition: '9250', maintenance: '3000' }, { tuition: '0', maintenance: '0' }, { tuition: '9250', maintenance: '0' }],
    });
    expect(yearsFromDraws([])).toBeNull();
  });
});

describe('checkPairs', () => {
  const simulateFrom: SimulateFrom = anchor => simulateStudentLoan({
    plan: 'plan2', draws: [], courseEnd: '2022-06-30', salary: 20000, salaryFrom: '2026-12-23', salaryGrowth: 0,
    threshold: 29385, thresholdFrom: '2026-04-06', repaymentRate: 9, writeOffYears: 30,
    assumptions: STUDENT_LOAN_DEFAULT_ASSUMPTIONS, anchor, today: '2026-12-23',
  });
  const reading = (date: string, balance: number) => ({ date, balance });

  it('says so when the balances are too close, and has nothing to say about one', () => {
    expect(checkPairs([reading('2026-09-01', 50000)], [], [], simulateFrom)).toEqual([]);
    const [pair] = checkPairs([reading('2026-09-01', 50000), reading('2026-09-10', 50050)], [], [], simulateFrom);
    expect(pair).toMatchObject({ check: { status: 'too_close', days: 9 }, notes: [] });
  });

  it('puts the newest pair first, three at most, and names the gap when they do not match', () => {
    const readings = ['2026-02-01', '2026-04-01', '2026-06-01', '2026-08-01', '2026-10-01'].map((d, i) => reading(d, 50000 + i * 2000));
    const pairs = checkPairs(readings, [], [], simulateFrom);
    expect(pairs.map(p => p.to.date)).toEqual(['2026-10-01', '2026-08-01', '2026-06-01']);
    expect(pairs[0].check).toMatchObject({ status: 'checked', verdict: 'higher' });
    expect(pairs[0].notes[0]).toMatch(/^SLC's balance is £[\d,.]+ higher than expected\.$/);
  });
});

describe('repayingLoans', () => {
  it('dates each loan from its course, and ends one paid off at its first reading of nothing', () => {
    const loan = { id: 'a', balance: 20000, originalAmount: 0, draws, courseEndDate: '2022-06-30' };
    expect(repayingLoans([loan], 'plan2', '2026-12-23')).toEqual([{ id: 'a', plan: 'plan2', balance: 20000, from: '2023-04-06', until: '2053-04-01' }]);
    expect(repayingLoans([{ ...loan, balance: 0 }], 'plan2', '2026-12-23')[0]).toMatchObject({ until: '' });
    const owed = [{ id: 'o', debtId: 'a', observedOn: '2026-10-01', balance: 40, source: 'manual' as const }];
    expect(repayingLoans([{ ...loan, balance: 0, observations: owed }], 'plan2', '2026-12-23')[0]).toMatchObject({ until: '2026-10-01' });
    const paidOff = { ...loan, balance: 0, studentLoanPlan: 'plan5' as const, observations: [['2026-12-01', 0], ['2026-10-01', 40], ['2026-11-01', 0]].map(([observedOn, balance], i) => ({ id: `o${i}`, debtId: 'a', observedOn: String(observedOn), balance: Number(balance), source: 'manual' as const })) };
    expect(repayingLoans([paidOff], 'none', '2026-12-23')[0]).toMatchObject({ plan: 'plan5', balance: 21500, until: '2026-11-01' });
  });
});
