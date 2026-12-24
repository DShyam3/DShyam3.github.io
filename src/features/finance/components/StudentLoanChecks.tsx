import { InfoTip } from '@/components/ui/info-tip';
/**
 * Is SLC charging what it should? The rate two of SLC's own balances imply,
 * against the rate the rules give, and the balance rebuilt from borrowing
 * against the latest one. The comparing is done by `lib/finance`.
 */

import { Fragment } from 'react';
import { formatGBP } from '@/features/finance/utils/calculations';
import { formatDayMonth } from '@/lib/format-date';
import { MIN_RATE_CHECK_DAYS, type BalanceReading, type StudentLoanSimResult } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Line, LINES } from '../next/loan/bits';
import { signed, type PairCheck } from '../next/loan/loan-model';

const VERDICT = { matches: 'Match', higher: 'Higher', lower: 'Lower' } as const;

export function StudentLoanChecks({
  readings,
  pairs,
  anchorCheck,
  hasBorrowing,
}: {
  /** SLC's verified balances, oldest first, each on the date SLC shows. */
  readings: BalanceReading[];
  pairs: PairCheck[];
  anchorCheck: StudentLoanSimResult['anchorCheck'];
  hasBorrowing: boolean;
}) {
  // Without a verified balance the run starts from the balance saved on the loan, which is not SLC's.
  const rebuilt = readings.length > 0 ? anchorCheck : undefined;
  const borrowingMissing = !anchorCheck && !hasBorrowing;
  if (readings.length !== 1 && pairs.length === 0 && !rebuilt && !borrowingMissing) return null;

  return (
    <section aria-label="Checking SLC's figures" className="flex min-w-0 flex-col gap-4 border-t border-border pt-4">
      <div className="flex min-w-0 items-center gap-2">
        <h4 className="text-sm font-semibold">Was the rate right?</h4>
        <InfoTip title="Checking SLC's figures">
          <p>HMRC passes payslip deductions to SLC with a delay, so a recent one can explain a higher balance.</p>
          <p>A payment or refund not recorded here can explain a lower one.</p>
          <p>A payment SLC hasn&rsquo;t received, or a top-up that has landed, can explain a higher one.</p>
          <p>Repayments before your first payslip are estimated from salary.</p>
        </InfoTip>
      </div>

      {readings.length === 1 && (
        <p className="m-0 text-xs text-muted-foreground">Record your next SLC balance to see the rate charged since {formatDayMonth(readings[0].date, { withYear: true })}.</p>
      )}

      {pairs.length > 0 && (
        <table className="w-full text-xs">
          <caption className="sr-only">The rate SLC charged between its balances</caption>
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="pb-2 font-normal">Between</th>
              <th scope="col" className="pb-2 pl-2 text-right font-normal">Charged</th>
              <th scope="col" className="pb-2 pl-2 text-right font-normal">Expected</th>
              <th scope="col" className="pb-2 pl-2"><span className="sr-only">Result</span></th>
            </tr>
          </thead>
          <tbody>
            {pairs.map(({ from, to, check, notes }) => (
              <Fragment key={`${from.date}-${to.date}`}>
                <tr>
                  <th scope="row" className="py-1 text-left font-normal">
                    <span className="whitespace-nowrap">{formatDayMonth(from.date)} to</span> <span className="whitespace-nowrap">{formatDayMonth(to.date, { withYear: true })}</span>
                  </th>
                  {check.status === 'checked' ? (
                    <>
                      <td className="py-1 pl-2 text-right tabular-nums">{check.impliedRate.toFixed(2)}%</td>
                      <td className="py-1 pl-2 text-right tabular-nums">{check.expectedRate.toFixed(2)}%</td>
                      <td className={cn('py-1 pl-2 text-right font-medium', check.verdict === 'matches' && 'text-positive')}>{VERDICT[check.verdict]}</td>
                    </>
                  ) : (
                    <td colSpan={3} className="py-1 pl-2 text-right text-muted-foreground">{check.days} days apart; needs {MIN_RATE_CHECK_DAYS}</td>
                  )}
                </tr>
                {notes.length > 0 && <tr><td colSpan={4} className="pb-2 text-muted-foreground">{notes.join(' ')}</td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}

      {rebuilt && (
        <dl className={LINES}>
          <Line label="From what you borrowed" value={formatGBP(rebuilt.rebuiltBalance)} />
          <Line label={`SLC, ${formatDayMonth(rebuilt.date, { withYear: true })}`} value={formatGBP(rebuilt.slcBalance)} />
          {rebuilt.gap !== 0 && <Line label="Difference" value={signed(rebuilt.gap)} />}
        </dl>
      )}
      {borrowingMissing && <p className="m-0 text-xs text-muted-foreground">Add what you borrowed in Edit to check SLC&rsquo;s figure.</p>}
    </section>
  );
}
