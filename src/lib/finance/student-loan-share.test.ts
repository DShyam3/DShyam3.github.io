import { describe, expect, it } from 'vitest';
import type { StudentLoanPlanKey } from './debt';
import { simulateStudentLoan, STUDENT_LOAN_DEFAULT_ASSUMPTIONS, type StudentLoanSimInput } from './student-loan';
import { loanMonthlyRepayment, loanPaymentsFromPay, loanShare, type RepayingLoan } from './student-loan-share';

const loan = (id: string, plan: StudentLoanPlanKey, balance = 10_000, more: Partial<RepayingLoan> = {}): RepayingLoan =>
  ({ id, plan, balance, from: '2020-04-06', until: '2050-04-01', ...more });
// 9% over £24,000 and £30,000 is £45 a month between them; postgraduate is 6% over £21,000.
const rules = (plan: StudentLoanPlanKey) => ({ threshold: { plan1: 24_000, plan2: 30_000, plan4: 36_000, plan5: 24_000, postgrad: 21_000 }[plan], ratePercent: plan === 'postgrad' ? 6 : 9 });
const shares = (loans: RepayingLoan[], amount: number, annualPay: number, date = '2026-12-01') =>
  loans.map(l => loanShare(l.id, loans, { amount, annualPay, date }, rules));

describe('loanShare', () => {
  it('gives an only loan the whole deduction', () => {
    expect(shares([loan('a', 'plan2')], 81.5, 40_000)).toEqual([81.5]);
  });

  it('caps the lower plan and passes the rest on', () => {
    const both = [loan('two', 'plan2'), loan('one', 'plan1')];
    expect(shares(both, 120, 40_000)).toEqual([75, 45]);
    expect(shares(both, 30, 28_000)).toEqual([0, 30]);
    expect(shares([...both, loan('four', 'plan4')], 120, 40_000)).toEqual([45, 45, 30]);
  });

  it('works a postgraduate loan out on its own threshold', () => {
    expect(shares([loan('two', 'plan2'), loan('pg', 'postgrad')], 170, 40_000)).toEqual([75, 95]);
    expect(shares([loan('two', 'plan2'), loan('pg', 'postgrad')], 20, 25_000)).toEqual([0, 20]);
    expect(shares([loan('pg', 'postgrad'), loan('pg2', 'postgrad', 30_000)], 40, 29_000)).toEqual([10, 30]);
  });

  it('shares one plan by balance, evenly when neither has one', () => {
    expect(shares([loan('a', 'plan2', 30_000), loan('b', 'plan2', 10_000)], 100, 45_000)).toEqual([75, 25]);
    expect(shares([loan('a', 'plan2', 0), loan('b', 'plan2', 0)], 100, 45_000)).toEqual([50, 50]);
  });

  it('gives nothing to a loan not due yet, written off or paid off', () => {
    const one = loan('one', 'plan1');
    expect(shares([one, loan('b', 'plan2', 5000, { from: '2027-04-06' })], 120, 40_000)).toEqual([120, 0]);
    expect(shares([one, loan('b', 'plan2', 5000, { until: '2026-04-01' })], 120, 40_000)).toEqual([120, 0]);
    expect(shares([one, loan('b', 'plan2', 0, { until: '' })], 120, 40_000)).toEqual([120, 0]);
  });

  it('keeps what a loan was repaid before it was paid off', () => {
    const both = [loan('one', 'plan1', 5000, { until: '2026-09-01' }), loan('two', 'plan2')];
    expect(shares(both, 120, 40_000, '2026-08-28')).toEqual([45, 75]);
    expect(shares(both, 120, 40_000, '2026-09-30')).toEqual([0, 120]);
  });

  it('adds up to the deduction to the penny', () => {
    const three = ['a', 'b', 'c'].map(id => loan(id, 'plan2'));
    expect(shares(three, 100, 45_000)).toEqual([33.34, 33.33, 33.33]);
    expect(shares(three.slice(0, 2), 100.01, 45_000)).toEqual([50.01, 50]);
  });
});

describe('loanMonthlyRepayment', () => {
  it('adds up to the one deduction payroll takes', () => {
    const month = (loans: RepayingLoan[]) => loans.map(l => loanMonthlyRepayment(l.id, loans, 40_000, '2026-12-01', rules));
    expect(month([loan('two', 'plan2')])).toEqual([75]);
    expect(month([loan('two', 'plan2'), loan('one', 'plan1')])).toEqual([75, 45]);
    expect(month([loan('two', 'plan2'), loan('pg', 'postgrad')])).toEqual([75, 95]);
  });
});

describe('loanPaymentsFromPay', () => {
  const slip = (payDate: string, studentLoan: number) =>
    ({ id: payDate, payDate, gross: 4000, net: 3000, incomeTax: 0, nationalInsurance: 0, pensionEmployee: 200, pensionEmployer: 0, studentLoan, otherDeductions: 0 });
  it('never counts a pound twice', () => {
    const loans = [loan('a', 'plan1'), loan('b', 'plan2'), loan('c', 'postgrad')];
    const slips = [slip('2026-10-30', 290), slip('2026-11-30', 0), slip('2026-12-23', 290)];
    const all = loans.flatMap(l => loanPaymentsFromPay(l.id, loans, slips, { pensionType: 'salary_sacrifice' }));
    expect(all.reduce((sum, p) => sum + p.amount, 0)).toBeCloseTo(580, 2);
    expect(all.every(p => p.amount > 0)).toBe(true);
  });
});

describe('loanPaymentsFromPay in a past tax year', () => {
  it('divides a payslip by the thresholds it was paid under', () => {
    const loans = [loan('a', 'plan1'), loan('b', 'plan2')];
    const slip = { id: 's', payDate: '2024-03-28', gross: 3500, net: 2700, incomeTax: 0, nationalInsurance: 0, pensionEmployee: 0, pensionEmployer: 0, studentLoan: 149, otherDeductions: 0 };
    const paid = loans.map(l => loanPaymentsFromPay(l.id, loans, [slip], { pensionType: 'salary_sacrifice' })[0]!.amount);
    // 9% of the £5,280 between £22,015 and £27,295 is £39 a month.
    expect(paid).toEqual([39, 110]);
    // The year before: 9% of the £7,100 between £20,195 and £27,295 is £53 a month.
    const older = loans.map(l => loanPaymentsFromPay(l.id, loans, [{ ...slip, payDate: '2023-03-28' }], { pensionType: 'salary_sacrifice' })[0]!.amount);
    expect(older).toEqual([53, 96]);
  });
});

describe('simulateStudentLoan with another loan alongside', () => {
  const loans = [loan('one', 'plan1', 5000, { until: '2045-04-01' }), loan('two', 'plan2', 40_000)];
  const input = (plan: StudentLoanPlanKey, more: Partial<StudentLoanSimInput> = {}): StudentLoanSimInput => ({
    plan, draws: [], courseEnd: '2019-06-30', salary: 40_000, salaryFrom: '2026-12-23', salaryGrowth: 0,
    ...{ threshold: rules(plan).threshold, repaymentRate: 9 }, thresholdFrom: '2026-04-06', writeOffYears: 30,
    assumptions: { ...STUDENT_LOAN_DEFAULT_ASSUMPTIONS, thresholdGrowth: 0 }, anchor: { date: '2026-12-01', balance: 5000 }, today: '2026-12-23', ...more,
  });
  const payment = (sim: StudentLoanSimInput) => simulateStudentLoan(sim).months[1]!.payment;

  it('charges the lower plan only up to the next threshold, and the higher plan as before', () => {
    // The other plan's threshold is the tax engine's: £26,900 for Plan 1, £29,385 for Plan 2 in 2026-27.
    expect(payment(input('plan1', { threshold: 26_900 }))).toBe(98);
    expect(payment(input('plan1', { threshold: 26_900, alongside: { id: 'one', loans } }))).toBe(18);
    expect(payment(input('plan2', { threshold: 29_385, alongside: { id: 'two', loans } }))).toBe(80);
  });

  it('takes the whole deduction again once the other is written off', () => {
    const ended = [loans[0]!, { ...loans[1]!, until: '2027-01-01' }];
    expect(payment(input('plan1', { threshold: 26_900, alongside: { id: 'one', loans: ended } }))).toBe(98);
  });
});
