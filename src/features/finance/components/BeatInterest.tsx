import { InfoTip } from '@/components/ui/info-tip';
import type { Debt } from '@/features/finance/finance-types';
import { cn } from '@/lib/utils';
import { assumptionsFor, rateDeal, studentLoanPay, toISODate } from '@/lib/finance';
import { extraGrossFor, loanDeductionsOn, loanInterestTest, salaryForLoanPay, studentLoanInterestTest } from '@/lib/finance/beat-interest';
import { calculateUkTax } from '@/lib/finance/uk-tax-calculator';
import { useFinanceData } from '../FinanceDataContext';
import { ukTaxInputFromSettings } from '../finance-calcs';
import { planOf, repayingLoans } from '../next/loan/loan-model';
import type { Assumptions } from '../next/loan/useAssumptions';
import type { MyLoan } from '../next/loan/useMyLoan';
import { CARD } from '../next/ui';
import { isStudentLoanDebt } from '../useDebtMutations';
import { useStudentLoanRules } from '../useStudentLoanRules';
import { formatGBP, formatWholeGBP } from '../utils/calculations';

const Pair = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="m-0 break-words text-lg font-semibold tabular-nums">{value}</dd>
  </div>
);

/** Whether one debt's payment covers its interest, and the pay rise that would if not. */
export function DebtBeatInterest({ debt }: { debt: Debt }) {
  const { settings, debts } = useFinanceData();
  const { repaymentThreshold } = useStudentLoanRules();
  const today = toISODate(new Date());
  const { rate } = rateDeal(debt, today);
  const test = rate > 0 ? loanInterestTest({ balance: debt.balance, ratePercent: rate, payment: debt.minPayment }) : null;
  if (!test) return null;

  const gross = settings.grossSalary;
  // The loans recorded say what comes out of pay; with none recorded, the pay settings do.
  const studentLoans = debts.filter(isStudentLoanDebt);
  const taxInput = {
    ...ukTaxInputFromSettings(settings),
    ...(studentLoans.length > 0 && loanDeductionsOn(
      repayingLoans(studentLoans.filter(loan => loan.balance > 0), settings.studentLoanPlan, today), today, repaymentThreshold,
    )),
  };
  const extraPay = test.shortfall > 0 && gross > 0
    ? extraGrossFor(test.shortfall, gross, income => calculateUkTax({ ...taxInput, income }).takeHome)
    : null;

  return (
    <div className="space-y-2 rounded-xl bg-well p-3 sm:p-4">
      <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2">
        <Pair label="Stops it growing" value={`${formatGBP(test.monthlyInterest)} a month`} />
        <Pair label="You pay" value={`${formatGBP(debt.minPayment)} a month`} />
      </dl>
      <p className="m-0 break-words text-sm">
        {test.shortfall > 0
          ? `${formatGBP(test.shortfall)} a month short, so it grows`
          : `${formatGBP(test.offTheDebt)} of each payment comes off the debt`}
      </p>
      {extraPay !== null && (
        <p className="m-0 break-words text-xs text-muted-foreground">
          About {formatWholeGBP(extraPay)} a year more pay before tax would cover it
        </p>
      )}
    </div>
  );
}

/** The salary at which a year's repayment matches a year's interest. */
export function StudentBeatInterest({ loan, mine, guesses }: { loan: Debt; mine: MyLoan; guesses: Assumptions }) {
  const { settings, debts } = useFinanceData();
  const { rowNow, planRules, repaymentThreshold } = useStudentLoanRules();

  // Loans paid from one deduction have no pay figure of their own.
  const shared = debts.some(other => other.id !== loan.id && isStudentLoanDebt(other) && other.balance > 0
    && (planOf(other, settings.studentLoanPlan) === 'postgrad') === (mine.plan === 'postgrad'));
  // Nothing is taken from pay before repayment starts, so there is nothing to match.
  if (shared || mine.rate.phase !== 'repayment') return null;

  const pay = studentLoanPay(settings.grossSalary || 0, settings.pensionType, settings.personalPensionPercent);
  const assumptions = assumptionsFor(guesses.assumptions, rowNow);
  const test = studentLoanInterestTest({
    plan: mine.plan,
    balance: mine.owed,
    threshold: repaymentThreshold(mine.plan),
    ratePercent: planRules(mine.plan).repaymentRate,
    upperThreshold: assumptions.upperInterestThreshold,
    assumptions,
    salaryNow: pay,
  });
  if (!test || 'reason' in test) return null;
  // Shown before salary sacrifice, as Income shows it.
  const salary = salaryForLoanPay(test.salary, settings.pensionType, settings.personalPensionPercent);
  if (salary === null) return null;
  const gross = settings.grossSalary || 0;

  return (
    <section aria-label="Beating the interest" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
      {mine.result.outcome === 'written_off' && mine.result.months.length > 0 && (
        <p className="m-0 text-sm font-medium">
          Likely written off in {mine.result.endDate.slice(0, 4)}, so beating the interest may not matter
        </p>
      )}
      <div className="flex items-start justify-between gap-2">
        <dl className="m-0 flex min-w-0 flex-wrap gap-x-8 gap-y-2">
          <Pair label="Salary that matches the interest" value={`${formatWholeGBP(salary)} a year`} />
          {gross > 0 && <Pair label="Your salary" value={`${formatWholeGBP(gross)} a year`} />}
        </dl>
        <InfoTip title="Beating the interest" align="end">
          <p>The salary at which a year of repayments equals a year of interest, on today's balance and rate.</p>
        </InfoTip>
      </div>
      {gross > 0 && (
        <p className="m-0 break-words text-sm text-muted-foreground">
          {test.payGap > 0 ? `${formatWholeGBP(Math.ceil(salary - gross))} to go` : 'You are past it'}
        </p>
      )}
    </section>
  );
}
