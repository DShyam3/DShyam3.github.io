/**
 * What it takes to beat the interest on a debt (docs/finance/PLAN.md FIN-F55).
 * Pure; every figure is a snapshot at the balance and rate given.
 */

import type { StudentLoanPlanKey } from './debt';
import { studentLoanPay, type StudentLoanPensionType } from './student-loan-ledger';
import type { RepayingLoan } from './student-loan-share';
import type { UkTaxInput, UkUndergradPlan } from './uk-tax-core';
import {
  pence,
  studentLoanInterestRate,
  studentLoanMonthlyRepayment,
  type StudentLoanAssumptions,
} from './student-loan-assumptions';

export interface LoanInterestTest {
  /** Also the payment that stops the debt growing. */
  monthlyInterest: number;
  offTheDebt: number;
  /** How far the payment falls short of the interest; 0 when it covers it. */
  shortfall: number;
}

/** For a loan with its own payment. Null when nothing is owed. */
export const loanInterestTest = ({ balance, ratePercent, payment }: {
  balance: number;
  ratePercent: number;
  payment: number;
}): LoanInterestTest | null => {
  if (![balance, ratePercent, payment].every(Number.isFinite) || balance <= 0) return null;
  const monthlyInterest = pence((balance * Math.max(ratePercent, 0)) / 1200);
  const over = pence(Math.max(payment, 0) - monthlyInterest);
  return {
    monthlyInterest,
    offTheDebt: Math.min(Math.max(over, 0), balance),
    shortfall: Math.max(-over, 0),
  };
};

const SCAN_STEP = 100;
const MAX_EXTRA_GROSS = 1_000_000;

/**
 * The smallest rise in yearly pay before tax, in whole pounds, that brings home
 * `monthlyNet` more a month. Scanned before bisecting, as take-home can be flat
 * or dip. Null when £1,000,000 more is not enough.
 */
export const extraGrossFor = (
  monthlyNet: number,
  grossNow: number,
  takeHomeOf: (gross: number) => number,
): number | null => {
  if (!Number.isFinite(monthlyNet) || !Number.isFinite(grossNow)) return null;
  if (monthlyNet <= 0) return 0;
  const target = takeHomeOf(grossNow) + monthlyNet * 12 - 1e-6;
  const covers = (extra: number) => takeHomeOf(grossNow + extra) >= target;

  for (let high = SCAN_STEP; high <= MAX_EXTRA_GROSS; high += SCAN_STEP) {
    if (!covers(high)) continue;
    let low = high - SCAN_STEP;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (covers(mid)) high = mid;
      else low = mid;
    }
    return high;
  }
  return null;
};

/**
 * The loan deductions on pay today, from loans still owed: repayment begun and not
 * ended. Payroll takes one undergraduate deduction, over the lowest threshold.
 */
export const loanDeductionsOn = (
  owed: readonly RepayingLoan[],
  today: string,
  thresholdOf: (plan: StudentLoanPlanKey) => number,
): Pick<UkTaxInput, 'undergradPlan' | 'postgradLoan'> => {
  const repaying = owed.filter(loan => loan.from <= today && today < loan.until).map(loan => loan.plan);
  const [lowest] = repaying
    .filter((plan): plan is Exclude<UkUndergradPlan, 'none'> => plan !== 'postgrad')
    .sort((a, b) => thresholdOf(a) - thresholdOf(b));
  return { undergradPlan: lowest ?? 'none', postgradLoan: repaying.includes('postgrad') };
};

/**
 * The salary before any sacrifice, in whole pounds, whose loan pay reaches `pay`:
 * `studentLoanPay` the other way round. Null when all of it is sacrificed.
 */
export const salaryForLoanPay = (
  pay: number,
  pensionType: StudentLoanPensionType,
  personalPensionPercent: number,
): number | null => {
  // What `studentLoanPay` keeps of £100, so its own rules decide what is sacrificed.
  const kept = studentLoanPay(100, pensionType, personalPensionPercent) / 100;
  if (!Number.isFinite(pay) || kept <= 0) return null;
  return Math.ceil(pay / kept - 1e-6);
};

export interface StudentLoanBeatInput {
  plan: StudentLoanPlanKey;
  balance: number;
  /** Repayment threshold, pounds a year. */
  threshold: number;
  /** Repayment rate on pay above the threshold, e.g. 9. Not the interest rate. */
  ratePercent: number;
  /** Where Plan 2's interest stops rising with pay. */
  upperThreshold: number;
  assumptions: StudentLoanAssumptions;
}

export type NoBeatingSalary = { salary: null; reason: 'no-interest' | 'no-repayment' };

export type BeatingSalary =
  | { salary: number; interestPerYear: number; repaymentPerYear: number }
  | NoBeatingSalary;

const yearly = (input: StudentLoanBeatInput, salary: number) => ({
  interest:
    (input.balance *
      studentLoanInterestRate(input.plan, 'repayment', salary, input.threshold, input.upperThreshold, input.assumptions)) /
    100,
  // Twelve months as payroll takes them, rounded down to the pound.
  repayment: studentLoanMonthlyRepayment(salary, input.threshold, input.ratePercent) * 12,
});

const owes = (input: StudentLoanBeatInput): boolean =>
  [input.balance, input.threshold, input.ratePercent, input.upperThreshold].every(Number.isFinite) && input.balance > 0;

/**
 * The lowest yearly salary, in whole pounds, from which a year's repayment
 * covers a year's interest at that and every higher salary. Null when nothing
 * is owed.
 */
export const salaryBeatingInterest = (input: StudentLoanBeatInput): BeatingSalary | null => {
  if (!owes(input)) return null;
  // Interest never falls as pay rises, so this is the most it can be.
  const most = yearly(input, Number.MAX_SAFE_INTEGER).interest;
  if (most <= 0) return { salary: null, reason: 'no-interest' };
  if (input.ratePercent <= 0) return { salary: null, reason: 'no-repayment' };

  const covers = (salary: number, interest: number) => yearly(input, salary).repayment >= interest - 1e-9;
  const lowestPaying = (interest: number): number => {
    const months = Math.ceil(interest / 12 - 1e-9);
    let salary = Math.max(Math.ceil(input.threshold + (months * 1200) / input.ratePercent - 1e-6), 1);
    while (!covers(salary, interest)) salary++;
    return salary;
  };

  let salary = lowestPaying(most);
  // While one pound less still covers its own interest, so does everything down
  // to the lowest salary paying that much: jump there. Never skips a shortfall.
  while (salary > 1 && covers(salary - 1, yearly(input, salary - 1).interest)) {
    salary = Math.min(salary - 1, lowestPaying(yearly(input, salary - 1).interest));
  }

  const at = yearly(input, salary);
  return { salary, interestPerYear: pence(at.interest), repaymentPerYear: at.repayment };
};

export type StudentLoanInterestTest = { interestPerYear: number; repaymentPerYear: number } & (
  | { salary: number; payGap: number }
  | NoBeatingSalary
);

/** Where today's pay stands against the salary that beats the interest. */
export const studentLoanInterestTest = (
  input: StudentLoanBeatInput & { salaryNow: number },
): StudentLoanInterestTest | null => {
  if (!Number.isFinite(input.salaryNow)) return null;
  const beating = salaryBeatingInterest(input);
  if (!beating) return null;
  const now = yearly(input, input.salaryNow);
  const figures = { interestPerYear: pence(now.interest), repaymentPerYear: now.repayment };
  return 'reason' in beating
    ? { ...figures, ...beating }
    : { ...figures, salary: beating.salary, payGap: Math.max(Math.ceil(beating.salary - input.salaryNow), 0) };
};
