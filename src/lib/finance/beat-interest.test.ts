import { describe, expect, it } from 'vitest';
import {
  extraGrossFor,
  loanInterestTest,
  salaryBeatingInterest,
  studentLoanInterestTest,
  type StudentLoanBeatInput,
} from './beat-interest';
import type { StudentLoanPlanKey } from './debt';
import {
  STUDENT_LOAN_DEFAULT_ASSUMPTIONS,
  studentLoanInterestRate,
  studentLoanMonthlyRepayment,
} from './student-loan-assumptions';

const assumptions = { ...STUDENT_LOAN_DEFAULT_ASSUMPTIONS, rpi: 3, rateCap: 0, baseRate: 4 };
const loan = (over: Partial<StudentLoanBeatInput> = {}): StudentLoanBeatInput => ({
  plan: 'plan5', balance: 10000, threshold: 25000, ratePercent: 9, upperThreshold: 50000, assumptions, ...over,
});

describe('loanInterestTest', () => {
  it('splits a payment into interest and what comes off', () => {
    expect(loanInterestTest({ balance: 12000, ratePercent: 6, payment: 250 }))
      .toEqual({ monthlyInterest: 60, offTheDebt: 190, shortfall: 0 });
  });

  it('gives the shortfall when the payment is under the interest', () => {
    expect(loanInterestTest({ balance: 12000, ratePercent: 6, payment: 45.5 }))
      .toEqual({ monthlyInterest: 60, offTheDebt: 0, shortfall: 14.5 });
  });

  it('takes no more off than is owed, and treats a negative payment as none', () => {
    expect(loanInterestTest({ balance: 100, ratePercent: 0, payment: 250 })!.offTheDebt).toBe(100);
    expect(loanInterestTest({ balance: 1200, ratePercent: 10, payment: -5 }))
      .toEqual({ monthlyInterest: 10, offTheDebt: 0, shortfall: 10 });
  });

  it.each([0, -10, Number.NaN])('has nothing to show for a balance of %s', balance => {
    expect(loanInterestTest({ balance, ratePercent: 5, payment: 100 })).toBeNull();
  });
});

describe('extraGrossFor', () => {
  const keeps60 = (gross: number) => gross * 0.6;

  it('finds the extra pay for a monthly sum', () => {
    expect(extraGrossFor(100, 30000, keeps60)).toBe(2000);
  });

  it('rounds up to the pound', () => {
    expect(extraGrossFor(10, 30000, g => g * 0.7)).toBe(172);
  });

  it.each([0, -20])('needs nothing for %s a month', need => {
    expect(extraGrossFor(need, 30000, keeps60)).toBe(0);
  });

  it('crosses a flat stretch and a dip', () => {
    const cliff = (g: number) => (g <= 1000 ? g : g <= 3000 ? 1000 : g - 2500);
    // 1200 a year from 0: flat at 1000 until 3000, reached again at 3700.
    expect(extraGrossFor(100, 0, cliff)).toBe(3700);
  });

  it('is null when a million more is not enough', () => {
    expect(extraGrossFor(100, 30000, () => 20000)).toBeNull();
  });
});

describe('salaryBeatingInterest', () => {
  it('works a flat rate by hand', () => {
    // 3% of 10000 is 300: 25 a month, 9% of 25000 + 3333.33.
    expect(salaryBeatingInterest(loan())).toEqual({ salary: 28334, interestPerYear: 300, repaymentPerYear: 300 });
  });

  it('solves Plan 2 above the upper threshold, where the rate stops rising', () => {
    // 6% of 60000 is 3600: 300 a month, 25000 + 40000.
    expect(salaryBeatingInterest(loan({ plan: 'plan2', balance: 60000 })))
      .toEqual({ salary: 65000, interestPerYear: 3600, repaymentPerYear: 3600 });
  });

  it('solves Plan 2 inside the slide', () => {
    // 20000 at 3% to 6%: 12 * floor(0.0075x) >= 600 + 0.024x first holds at x = 9200, 69 a month.
    const r = salaryBeatingInterest(loan({ plan: 'plan2', balance: 20000 }));
    expect(r).toMatchObject({ salary: 34200, repaymentPerYear: 828 });
  });

  it('says why there is no salary', () => {
    const free = { ...assumptions, rpi: 0 };
    expect(salaryBeatingInterest(loan({ assumptions: free }))).toEqual({ salary: null, reason: 'no-interest' });
    expect(salaryBeatingInterest(loan({ ratePercent: 0 }))).toEqual({ salary: null, reason: 'no-repayment' });
  });

  it.each([0, -100])('has nothing to show for a balance of %s', balance => {
    expect(salaryBeatingInterest(loan({ balance }))).toBeNull();
  });

  const plans: StudentLoanPlanKey[] = ['plan1', 'plan2', 'plan4', 'plan5', 'postgrad'];
  it.each(plans)('covers the interest from the answer up and not a pound below, %s', plan => {
    for (const balance of [1, 500, 20000, 70000, 70500, 71000, 150000]) {
      for (const cap of [0, 5]) {
        const input = loan({ plan, balance, assumptions: { ...assumptions, rateCap: cap } });
        const covers = (salary: number) =>
          studentLoanMonthlyRepayment(salary, input.threshold, input.ratePercent) * 12 >=
          (balance * studentLoanInterestRate(plan, 'repayment', salary, input.threshold, input.upperThreshold, input.assumptions)) / 100 - 1e-9;
        const { salary } = salaryBeatingInterest(input) as { salary: number };
        expect(covers(salary - 1)).toBe(false);
        for (let s = salary; s < salary + 3000; s++) {
          if (!covers(s)) throw new Error(`${plan} ${balance} ${cap}: short at ${s}`);
        }
      }
    }
  });
});

describe('studentLoanInterestTest', () => {
  it('gives the gap in pay from today', () => {
    expect(studentLoanInterestTest({ ...loan(), salaryNow: 27000 }))
      .toEqual({ interestPerYear: 300, repaymentPerYear: 180, salary: 28334, payGap: 1334 });
  });

  it('has no gap once pay is there, and no repayment under the threshold', () => {
    expect(studentLoanInterestTest({ ...loan(), salaryNow: 40000 })!).toMatchObject({ payGap: 0 });
    expect(studentLoanInterestTest({ ...loan(), salaryNow: 0 })!).toMatchObject({ repaymentPerYear: 0, payGap: 28334 });
  });

  it('keeps today’s figures when there is no salary to reach', () => {
    const free = { ...assumptions, rpi: 0 };
    expect(studentLoanInterestTest({ ...loan({ assumptions: free }), salaryNow: 40000 }))
      .toEqual({ interestPerYear: 0, repaymentPerYear: 1344, salary: null, reason: 'no-interest' });
  });

  it('has nothing to show for a cleared loan or an unknown salary', () => {
    expect(studentLoanInterestTest({ ...loan({ balance: 0 }), salaryNow: 30000 })).toBeNull();
    expect(studentLoanInterestTest({ ...loan(), salaryNow: Number.NaN })).toBeNull();
  });
});
