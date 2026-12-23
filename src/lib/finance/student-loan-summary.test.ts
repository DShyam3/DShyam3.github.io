import { describe, expect, it } from 'vitest';
import { simulateStudentLoan, STUDENT_LOAN_DEFAULT_ASSUMPTIONS, studentLoanBorrowed, studentLoanLedger, type StudentLoanSimInput } from './student-loan';
import { roughStep, studentLoanBorrowedByYear, studentLoanMonthChange, studentLoanSteps, type StudentLoanSteps } from './student-loan-summary';

const loan = (over: Partial<StudentLoanSimInput> = {}): StudentLoanSimInput => ({
  plan: 'plan2',
  draws: [{ date: '2019-10-01', amount: 16000 }, { date: '2020-10-01', amount: 16000 }, { date: '2021-10-01', amount: 16000 }],
  courseEnd: '2022-06-30',
  salary: 41000,
  salaryFrom: '2026-12-23',
  salaryGrowth: 3,
  threshold: 29385,
  thresholdFrom: '2026-04-06',
  repaymentRate: 9,
  writeOffYears: 30,
  assumptions: STUDENT_LOAN_DEFAULT_ASSUMPTIONS,
  today: '2026-12-23',
  ...over,
});
const added = (s: StudentLoanSteps, pick: 'paid' | 'borrowed' | 'interest') => s.steps.reduce((sum, x) => sum + x[pick], 0);
const expectToAddUp = (s: StudentLoanSteps) => {
  s.steps.slice(1).forEach((x, i) => expect(s.steps[i].owed + x.borrowed + x.interest - x.paid).toBeCloseTo(x.owed, 2));
  expect(added(s, 'paid')).toBeCloseTo(s.leftToPay, 1);
};

describe('studentLoanSteps', () => {
  it('runs from the month asked for to the write-off, ending on the amount written off', () => {
    const result = simulateStudentLoan(loan());
    const s = studentLoanSteps(result, '2026-12-23');
    expect(result.outcome).toBe('written_off');
    expect(s.steps).toHaveLength(6);
    expect(s.steps[0].date).toBe('2026-12-01');
    expect(s.steps[0].owed).toBe(result.months.find(m => m.date === '2026-12-01')!.balance);
    expect(s.steps[5]).toMatchObject({ date: result.endDate, owed: result.writtenOff });
    expect(s.monthsLeft).toBe(316);
    expectToAddUp(s);
  });

  it('counts only what is paid after the first month', () => {
    const result = simulateStudentLoan(loan());
    const now = result.months.find(m => m.date === '2026-12-01')!;
    expect(studentLoanSteps(result, '2026-12-23').leftToPay).toBeCloseTo(result.totalPaid - now.cumulativePaid, 2);
  });

  it('ends at nothing owed when the loan clears', () => {
    const result = simulateStudentLoan(loan({ salary: 120000 }));
    const s = studentLoanSteps(result, '2026-12-23');
    expect(result.outcome).toBe('cleared');
    expect(s.steps[s.steps.length - 1]).toMatchObject({ date: result.endDate, owed: 0 });
    expectToAddUp(s);
  });

  it("adds up in today's money too, with less owed and less to pay", () => {
    const result = simulateStudentLoan(loan());
    const cash = studentLoanSteps(result, '2026-12-23');
    const real = studentLoanSteps(result, '2026-12-23', { real: true });
    expect(real.steps[5].owed).toBe(result.writtenOffReal);
    expect(real.leftToPay).toBeLessThan(cash.leftToPay);
    expectToAddUp(real);
  });

  it('keeps borrowing still to come apart from interest', () => {
    const result = simulateStudentLoan(loan({ today: '2020-01-10', salaryFrom: '2023-04-06' }));
    const s = studentLoanSteps(result, '2020-01-10');
    expect(added(s, 'borrowed')).toBe(32000);
    expectToAddUp(s);
  });

  it('gives a step a month at most, and one when nothing is left to run', () => {
    const result = simulateStudentLoan(loan());
    expect(studentLoanSteps(result, '2053-02-01').steps.map(x => x.date)).toEqual(['2053-02-01', '2053-03-01', '2053-04-01']);
    expect(studentLoanSteps(result, '2060-01-01')).toMatchObject({ leftToPay: 0, monthsLeft: 0, steps: [{ date: result.endDate }] });
    expect(studentLoanSteps({ ...result, months: [] }, '2026-12-23').steps).toEqual([]);
  });

  it('takes a refund off what was paid', () => {
    const plain = studentLoanSteps(simulateStudentLoan(loan()), '2026-12-23', { count: 2 });
    const refunded = studentLoanSteps(simulateStudentLoan(loan({ extraPayments: [{ date: '2030-05-01', amount: -500 }] })), '2026-12-23', { count: 2 });
    expect(plain.leftToPay - refunded.leftToPay).toBeCloseTo(500, 2);
    expectToAddUp(refunded);
  });

  it('starts at the first month when asked for one before the loan', () => {
    const result = simulateStudentLoan(loan());
    const s = studentLoanSteps(result, '2010-01-01');
    expect(s.steps[0].date).toBe(result.months[0].date);
    expectToAddUp(s);
  });
});

describe('roughStep', () => {
  it('rounds to £100 and leaves the lines adding up', () => {
    const r = roughStep(51949, { date: '2032-03-01', owed: 62151, borrowed: 0, paid: 6749, interest: 16951 });
    expect(r).toEqual({ start: 51900, borrowed: 0, paid: 6700, owed: 62200, interest: 17000 });
    expect(r.start + r.borrowed + r.interest - r.paid).toBe(r.owed);
  });

  it('never shows a minus nought', () => {
    expect(Object.is(roughStep(10, { date: '2032-03-01', owed: -0, borrowed: 0, paid: 0, interest: -10 }).interest, 0)).toBe(true);
  });
});

describe('studentLoanMonthChange', () => {
  it("leaves the month's borrowing out once SLC's balance already holds it", () => {
    const result = simulateStudentLoan(loan({
      draws: [{ date: '2025-10-01', amount: 9000 }, { date: '2026-12-05', amount: 5000 }], courseEnd: '2028-06-30',
      anchor: { date: '2026-12-20', balance: 14500 },
    }));
    const month = studentLoanLedger(result).months.find(m => m.date === '2026-12-01')!;
    expect(month).toMatchObject({ anchored: true, drawn: 5000 });
    expect(studentLoanMonthChange(month)).toBeCloseTo(month.interestAccrued - month.repaid, 2);
    expect(studentLoanMonthChange({ ...month, anchored: false })).toBe(month.owedChange);
  });
});

describe('studentLoanBorrowedByYear', () => {
  const draws = [
    { date: '2019-10-01', amount: 9250, label: 'Tuition' },
    { date: '2020-02-01', amount: 3000.1, label: 'Maintenance' },
    { date: '2021-08-01', amount: 9250, label: 'Tuition fee' },
    { date: '2022-01-05', amount: 96, label: 'Refund', kind: 'refund' as const },
    { date: '2026-13-40', amount: 500, label: 'Tuition' },
    { date: '2020-03-01', amount: -20 },
  ];

  it('puts a February payment in the year that began the autumn before', () => {
    expect(studentLoanBorrowedByYear(draws)).toEqual([
      { year: 2019, tuition: 9250, other: 3000.1, total: 12250.1 },
      { year: 2021, tuition: 9250, other: 0, total: 9250 },
    ]);
  });

  it('adds up to what was borrowed, bad rows, refunds and all', () => {
    const total = studentLoanBorrowedByYear(draws).reduce((sum, y) => sum + y.total, 0);
    expect(total).toBeCloseTo(studentLoanBorrowed({ draws }).total, 2);
  });
});
