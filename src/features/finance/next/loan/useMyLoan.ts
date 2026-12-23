import { useMemo } from 'react';
import type { Debt } from '@/features/finance/finance-types';
import {
  STUDENT_LOAN_WRITE_OFF_YEARS,
  balanceOnMonth,
  expectedStudentLoanBalanceOn,
  firstRepaymentDue,
  incomeByTaxYear,
  inferCourseEnd,
  isBorrowing,
  payslipLoanBasis,
  payslipLoanPay,
  pensionTypeOn,
  simulateStudentLoan,
  studentLoanBorrowed,
  studentLoanBorrowedGap,
  studentLoanLedger,
  studentLoanMonthlyRepayment,
  studentLoanPay,
  studentLoanReadingCheck,
  studentLoanWalk,
  toISODate,
  type BalanceReading,
  type StudentLoanPlanKey,
  type StudentLoanSimInput,
  type StudentLoanSimResult,
} from '@/lib/finance';
import { useFinanceData } from '../../FinanceDataContext';
import { useStudentLoanRules } from '../../useStudentLoanRules';
import { checkPairs, impliedRateNote } from './loan-model';
import type { Assumptions } from './useAssumptions';

/** Your loan's plan: as saved on it, else the one payroll uses. */
export const planOf = (loan: Debt, settingsPlan: StudentLoanPlanKey | 'none'): StudentLoanPlanKey =>
  loan.studentLoanPlan ?? (settingsPlan !== 'none' ? settingsPlan : 'plan2');

/** One saved student loan run forward from SLC's latest balance, and everything the page says about it. */
export function useMyLoan(loan: Debt, guesses: Assumptions) {
  const { settings, payslips } = useFinanceData();
  const { rows: rateRows, rowNow, planRules, repaymentThreshold, rateNow } = useStudentLoanRules();
  const today = toISODate(new Date());

  // Payroll charges the loan on pay after salary sacrifice, not on gross.
  const pay = studentLoanPay(settings.grossSalary || 0, settings.pensionType, settings.personalPensionPercent);
  // SLC sets a tax year's Plan 2 rate from that year's total income, so the
  // payslips say more than today's salary does: actual sums for past years,
  // this year's pay so far plus today's salary for the months left.
  const incomes = useMemo(
    () => incomeByTaxYear(payslips.map(p => ({ payDate: p.payDate, gross: payslipLoanPay(p, pensionTypeOn(settings, p.payDate)) })), pay, today),
    [payslips, settings, pay, today],
  );
  const taxYearNow = today >= `${today.slice(0, 4)}-04-06` ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;
  const incomeNow = incomes.find(i => i.taxYear === taxYearNow)?.income ?? pay;
  const plan = planOf(loan, settings.studentLoanPlan);

  // SLC's verified balances, oldest first, each on the date SLC shows.
  const readings = useMemo<BalanceReading[]>(
    () => (loan.observations ?? [])
      .map(o => ({ date: o.statementDate || o.observedOn, balance: o.balance }))
      .sort((x, y) => x.date.localeCompare(y.date)),
    [loan],
  );
  const latestReading = readings.length > 0 ? readings[readings.length - 1] : undefined;
  const loanPayments = useMemo(
    () => payslips.filter(p => p.studentLoan > 0).map(p => ({ date: p.payDate, amount: p.studentLoan })),
    [payslips],
  );
  // Signed as the balance moves: borrowing and refunds raise it, payments you made lower it.
  const adjustments = useMemo(
    () => (loan.draws ?? []).map(d => ({ date: d.date, amount: isBorrowing(d) || d.kind === 'refund' ? d.amount : -d.amount })),
    [loan],
  );
  const firstPayslip = payslips.reduce<string | undefined>((first, p) => (first === undefined || p.payDate < first ? p.payDate : first), undefined);
  const borrowing = (loan.draws ?? []).filter(isBorrowing);

  // Best evidence first: the date you saved, then the last borrowing, then a
  // three-year course from the start date. Which one was used is said on the
  // page, because repayment and write-off dates both hang off it.
  const inferred = inferCourseEnd(borrowing);
  const [courseEnd, courseEndSource] = loan.courseEndDate
    ? [loan.courseEndDate, 'saved'] as const
    : inferred
      ? [inferred, 'borrowing'] as const
      : loan.startDate
        ? [`${Number(loan.startDate.slice(0, 4)) + 3}-06-30`, 'start'] as const
        : [today, 'unknown'] as const;
  const writeOffYears = loan.writeOffYears ?? STUDENT_LOAN_WRITE_OFF_YEARS[plan];

  const input: StudentLoanSimInput = {
    plan,
    draws: borrowing.map(d => ({ date: d.date, amount: d.amount, label: d.label })),
    // Refunds add back to the balance, payments outside payroll take from it.
    extraPayments: (loan.draws ?? []).filter(d => !isBorrowing(d))
      .map(d => ({ date: d.date, amount: d.kind === 'refund' ? -d.amount : d.amount })),
    rateSchedule: rateRows,
    incomeByTaxYear: Object.fromEntries(incomes.map(i => [i.taxYear, i.income])),
    slcTiming: guesses.slcTiming,
    courseEnd,
    salary: pay,
    salaryFrom: today,
    salaryGrowth: guesses.payRises,
    ...planRules(plan),
    writeOffYears,
    assumptions: guesses.assumptions,
    anchor: latestReading ?? (loan.balance > 0 ? { date: today, balance: loan.balance } : undefined),
    // What payroll actually took since the statement, in place of the model,
    // up to the latest payslip -- not today, or a month whose payslip has not
    // arrived yet would count as nothing deducted. SLC lags HMRC by a year, so
    // these are the freshest figures there are.
    knownPayments: loanPayments,
    // Real deductions replace the model from the first payslip, so a loan with recorded borrowing rebuilds from them before the statement.
    knownPaymentsFrom: firstPayslip,
    today,
  };
  // Stringified so the memo follows the values, not the object rebuilt each render.
  const inputKey = JSON.stringify(input);
  const result = useMemo(() => simulateStudentLoan(JSON.parse(inputKey) as StudentLoanSimInput), [inputKey]);
  // The same run from another of SLC's balances, for the checks. Kept per
  // balance until the inputs change, so the checks and the balance form share
  // one run rather than each repeating it on every keystroke.
  const simulateFrom = useMemo(() => {
    const runs = new Map<string, StudentLoanSimResult>();
    return (anchor: BalanceReading) => {
      const key = `${anchor.date}|${anchor.balance}`;
      const known = runs.get(key);
      if (known) return known;
      const run = simulateStudentLoan({ ...(JSON.parse(inputKey) as StudentLoanSimInput), anchor });
      runs.set(key, run);
      return run;
    };
  }, [inputKey]);
  const pairs = useMemo(() => checkPairs(readings, loanPayments, adjustments, simulateFrom), [readings, loanPayments, adjustments, simulateFrom]);
  const ledgerNow = useMemo(() => studentLoanLedger(result).months.find(m => m.date === `${today.slice(0, 7)}-01`), [result, today]);

  // Read off the same run the columns draw, so the two cannot disagree.
  const todayRow = balanceOnMonth(result, today);
  // A loan the run cleared or wrote off before this month has nothing left on it, whatever was last saved.
  const ended = !todayRow && result.months.length > 0 && result.outcome !== 'horizon' && result.endDate <= today;
  const owed = todayRow ? todayRow.balance : ended ? 0 : loan.balance;
  // The threshold the projection repays against, as `simulateStudentLoan` reads it.
  const threshold = repaymentThreshold(plan);
  const { repaymentRate } = planRules(plan);
  const monthly = studentLoanMonthlyRepayment(pay, threshold, repaymentRate);
  const borrowed = studentLoanBorrowed(loan);

  // The rate the rules give today, against the rate stored on the loan.
  const rate = rateNow(plan, courseEnd, incomeNow);
  const roundedRate = Math.round(rate.rate * 100) / 100;

  // Which pay the latest payslip's deduction was worked out on, against what the pay settings assume.
  const latestSlip = payslips.filter(p => p.studentLoan > 0).sort((x, y) => y.payDate.localeCompare(x.payDate))[0];
  const slipBasis = latestSlip && latestSlip.payDate >= `${taxYearNow}-04-06`
    ? payslipLoanBasis(latestSlip, threshold, repaymentRate)
    : undefined;
  // The settings' own answer for that payslip's date, which a later change of method does not alter.
  const slipMethod = latestSlip ? pensionTypeOn(settings, latestSlip.payDate) : settings.pensionType;
  const sacrifice = slipMethod === 'salary_sacrifice';
  const payBasisNote = slipBasis === 'after_pension' && !sacrifice
    ? `Payslips take the loan after pension (salary sacrifice). Pay settings say ${slipMethod === 'net_pay' ? 'net pay' : 'relief at source'}.`
    : slipBasis === 'gross' && sacrifice
      ? 'Payslips take the loan on full pay. Pay settings say salary sacrifice.'
      : null;

  // A typed balance is read against the verified one before it. With none before
  // it, against the month's row of the run, so recorded borrowing still gives an expectation.
  const priorReading = (date: string) => readings.filter(r => r.date < date).pop();
  const expectedOn = (date: string) => {
    const prior = priorReading(date);
    if (!prior) return balanceOnMonth(result, date)?.balance;
    return expectedStudentLoanBalanceOn({ from: prior, toDate: date, payments: loanPayments, adjustments, months: simulateFrom(prior).months });
  };
  const explain = (date: string, balance: number) => {
    const prior = priorReading(date);
    if (!prior) return undefined;
    const check = studentLoanReadingCheck({ from: prior, to: { date, balance }, payments: loanPayments, adjustments, months: simulateFrom(prior).months });
    return check.status === 'checked' ? impliedRateNote(prior, check) : undefined;
  };

  return {
    today,
    plan,
    result,
    owed,
    estimated: !!todayRow || ended,
    /** Cleared or written off before this month. */
    ended,
    pending: todayRow?.pendingByTaxYear ?? [],
    ledgerNow,
    monthly,
    readings,
    latestReading,
    pairs,
    walk: latestReading ? studentLoanWalk(result, latestReading, today) : undefined,
    borrowing,
    borrowed,
    borrowedGap: studentLoanBorrowedGap(owed, borrowed),
    courseEnd,
    courseEndSource,
    firstDue: firstRepaymentDue(courseEnd),
    writeOffYears,
    incomes,
    incomeNow,
    taxYearNow,
    rate,
    /** Plan 2 after the course: this year's rate goes by income not yet known, so it is an estimate. */
    rateByIncome: plan === 'plan2' && rate.phase === 'repayment',
    ratesPublished: !!rowNow,
    roundedRate,
    storedRateStale: Math.abs(loan.interestRate - roundedRate) >= 0.01,
    payBasisNote,
    expectedOn,
    explain,
  };
}

export type MyLoan = ReturnType<typeof useMyLoan>;
