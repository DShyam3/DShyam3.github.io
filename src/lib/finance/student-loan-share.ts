/**
 * One payroll deduction, divided between the student loans it repays.
 *
 * Payroll works out one amount for every undergraduate plan together, 9% of pay over the lowest of
 * their thresholds, and 6% over its own threshold for a postgraduate loan. The plan with the lowest
 * threshold gets at most what is due between its threshold and the next plan's; the rest goes to the
 * next (gov.uk, "how much you repay"). Two loans on one plan are not covered there: they share by balance.
 */

import type { StudentLoanPlanKey } from './debt';
import type { Payslip } from './payslip';
import { engineStudentLoanPlanRules, exactTaxYearOf, parseISODate, studentLoanMonthlyRepayment } from './student-loan-assumptions';
import { payslipLoanPay, pensionTypeOn, type PensionMethod } from './student-loan-ledger';
import { sharePence, toPence } from './tx-splits';

export interface RepayingLoan {
  id: string;
  plan: StudentLoanPlanKey;
  /** What two loans on one plan share by: owed today, or borrowed once it is paid off. */
  balance: number;
  /** YYYY-MM-DD: the first repayment due, and the day it was paid off or is written off. Empty when paid off on no known day. */
  from: string;
  until: string;
}

/** A plan's repayment threshold (£/yr) and rate (percent). */
export type PlanRulesOf = (plan: StudentLoanPlanKey) => { threshold: number; ratePercent: number };

/**
 * Published thresholds of past tax years, by the year they start in. Later years are the tax engine's.
 * shortcut: payslips before April 2023 use 2023-24's; add gov.uk's older rows when someone with two plans has some.
 */
const PAST_THRESHOLDS: Record<number, Partial<Record<StudentLoanPlanKey, number>>> = {
  2023: { plan1: 22_015, plan2: 27_295, plan4: 27_660 },
  2024: { plan1: 24_990, plan2: 27_295, plan4: 31_395 },
  2025: { plan1: 26_065, plan2: 28_470, plan4: 32_745 },
};

const rulesOn = (date: string): PlanRulesOf => {
  const past = PAST_THRESHOLDS[Math.max(2023, exactTaxYearOf(parseISODate(date)))];
  return plan => {
    const now = engineStudentLoanPlanRules(plan);
    return { ...now, threshold: past?.[plan] ?? now.threshold };
  };
};

/** The loans payroll is repaying on a date. Before any is due there is nothing to tell them apart, so all of them. */
const heldOn = (loans: readonly RepayingLoan[], date: string): readonly RepayingLoan[] => {
  const open = loans.filter(loan => date < loan.until);
  const due = open.filter(loan => loan.from <= date);
  if (due.length > 0) return due;
  return open.length > 0 ? open : loans;
};

/** Undergraduate plans held, lowest threshold first. */
const undergradPlans = (held: readonly RepayingLoan[], rulesOf: PlanRulesOf): StudentLoanPlanKey[] =>
  [...new Set(held.map(loan => loan.plan))].filter(plan => plan !== 'postgrad')
    .sort((a, b) => rulesOf(a).threshold - rulesOf(b).threshold);

const due = (annualPay: number, plan: StudentLoanPlanKey, rulesOf: PlanRulesOf): number => {
  const { threshold, ratePercent } = rulesOf(plan);
  return studentLoanMonthlyRepayment(annualPay, threshold, ratePercent);
};

/** The part of one month's deduction that repays loan `id`. All of it when that is the only loan. */
export const loanShare = (
  id: string,
  loans: readonly RepayingLoan[],
  { amount, annualPay, date }: { amount: number; annualPay: number; date: string },
  rulesOf: PlanRulesOf = engineStudentLoanPlanRules,
): number => {
  if (loans.length < 2) return amount;
  const held = heldOn(loans, date);
  const mine = held.find(loan => loan.id === id);
  if (!mine) return 0;

  const plans = undergradPlans(held, rulesOf);
  const parts = new Map<StudentLoanPlanKey, number>();
  let left = amount;
  const give = (plan: StudentLoanPlanKey, most: number) => {
    const part = Math.min(left, most);
    parts.set(plan, part);
    left -= part;
  };
  if (held.some(loan => loan.plan === 'postgrad')) give('postgrad', plans.length > 0 ? due(annualPay, 'postgrad', rulesOf) : left);
  plans.forEach((plan, i) => give(plan, i + 1 < plans.length ? due(rulesOf(plans[i + 1]!).threshold, plan, rulesOf) : left));

  const same = held.filter(loan => loan.plan === mine.plan);
  const owed = same.map(loan => Math.max(0, toPence(loan.balance)));
  const shares = sharePence(toPence(parts.get(mine.plan) ?? 0), owed.some(pence => pence > 0) ? owed : same.map(() => 1));
  return shares[same.indexOf(mine)]! / 100;
};

/** What payroll takes in a month on this pay for loan `id`. */
export const loanMonthlyRepayment = (
  id: string,
  loans: readonly RepayingLoan[],
  annualPay: number,
  date: string,
  rulesOf: PlanRulesOf = engineStudentLoanPlanRules,
): number => {
  const held = heldOn(loans, date);
  const [lowest] = undergradPlans(held, rulesOf);
  const amount = (lowest ? due(annualPay, lowest, rulesOf) : 0)
    + (held.some(loan => loan.plan === 'postgrad') ? due(annualPay, 'postgrad', rulesOf) : 0);
  return loanShare(id, loans, { amount, annualPay, date }, rulesOf);
};

/** What each payslip's deduction repaid of loan `id`. A payslip is one month's pay. */
export const loanPaymentsFromPay = (
  id: string,
  loans: readonly RepayingLoan[],
  payslips: readonly Payslip[],
  method: PensionMethod,
): { date: string; amount: number }[] => payslips.filter(slip => slip.studentLoan > 0).map(slip => ({
  date: slip.payDate,
  amount: loanShare(id, loans, { amount: slip.studentLoan, annualPay: payslipLoanPay(slip, pensionTypeOn(method, slip.payDate)) * 12, date: slip.payDate }, rulesOn(slip.payDate)),
}));
