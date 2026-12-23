import type { StudentLoanLedgerMonth } from '@/lib/finance';
import { studentLoanMonthChange } from '@/lib/finance/student-loan-summary';
import { Est, Line, LINES } from './bits';
import { monthName, signed } from './loan-model';

/** What this month does to the loan, or the part of it since SLC's balance landed in it. */
export function ThisMonth({ month, since }: { month: StudentLoanLedgerMonth; since?: string }) {
  return (
    <>
      <h3 className="mb-2 text-sm font-bold">{since ? `Since SLC’s balance on ${since}` : `This month, ${monthName(month.date)}`}</h3>
      <dl className={LINES}>
        {month.drawn > 0 && !month.anchored && <Line label="Borrowed" value={signed(month.drawn)} />}
        {month.refunded > 0 && <Line label="Refunded to you" value={signed(month.refunded)} />}
        <Line label="Interest" value={signed(month.interestAccrued)} />
        <Line label={<>From your pay{month.paymentSource === 'modelled' && <Est />}</>} value={signed(-month.repaid)} less />
        {month.paidExtra > 0 && <Line label="You paid directly" value={signed(-month.paidExtra)} less />}
        <Line sum label="Owed changes by" value={signed(studentLoanMonthChange(month))} />
      </dl>
    </>
  );
}
