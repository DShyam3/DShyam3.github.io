import { formatGBP } from '@/features/finance/utils/calculations';
import type { StudentLoanMonth, StudentLoanWalk } from '@/lib/finance';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { Est, HALVES, Line, LINES, SECOND } from './bits';
import { monthName, monthYear, percent, signed } from './loan-model';

/** From the last balance SLC showed to the end of this month, part by part. The parts add up to the balance on the page. */
export function BuildUp({ walk, pending, owed, checked }: {
  walk: StudentLoanWalk | undefined;
  pending: StudentLoanMonth['pendingByTaxYear'];
  owed: number;
  /** Whether SLC's own balance has been recorded at all. */
  checked: boolean;
}) {
  return (
    <div className={cn(pending.length > 0 ? HALVES : 'min-w-0')}>
      {walk ? (
        <dl className={LINES}>
          <Line label={`SLC, ${formatDayMonth(walk.startDate, { withYear: true })}`} value={formatGBP(walk.start)} />
          {walk.drawn > 0 && <Line label="Borrowed" value={signed(walk.drawn)} />}
          {walk.refunded > 0 && <Line label="Refunded to you" value={signed(walk.refunded)} />}
          {walk.interestCharged !== 0 && <Line label={`Interest${walk.chargedRate === null ? '' : ` at ${percent(walk.chargedRate)}`}`} value={signed(walk.interestCharged)} />}
          {walk.topUpLanded > 0 && <Line label="Income-linked interest" value={signed(walk.topUpLanded)} />}
          {walk.paidExtra > 0 && <Line label="You paid directly" value={signed(-walk.paidExtra)} less />}
          {walk.repaidKnown > 0 && <Line label={`Payslips${walk.knownThrough ? ` to ${monthName(walk.knownThrough)}` : ''}`} value={signed(-walk.repaidKnown)} less />}
          {walk.repaidModelled > 0 && (
            <Line
              label={<>{walk.modelledMonths.length === 1 ? `${monthName(walk.modelledMonths[0])}'s pay` : `${walk.modelledMonths.length} months' pay, no payslip yet`}<Est /></>}
              value={signed(-walk.repaidModelled)}
              less
            />
          )}
          <Line sum label={<>Owed, {monthName(walk.endMonth)}<Est /></>} value={formatGBP(walk.end)} />
        </dl>
      ) : (
        <div className="flex flex-col gap-2">
          <dl className={LINES}><Line label={<>Owed now<Est /></>} value={formatGBP(owed)} /></dl>
          {!checked && <p className="m-0 text-xs text-muted-foreground">From the balance saved in Edit. Add the one SLC shows under SLC&rsquo;s balances.</p>}
        </div>
      )}
      {pending.length > 0 && (
        <div className={cn(SECOND, 'flex flex-col gap-2')}>
          <h3 className="text-sm font-bold">Still to be added<Est /></h3>
          <dl className={LINES}>
            {pending.map(p => <Line key={p.taxYear} label={`Around ${monthYear(p.landsOn)}`} value={signed(p.amount)} />)}
          </dl>
          <p className="m-0 text-xs text-muted-foreground">Interest SLC adds once HMRC confirms that year&rsquo;s income.</p>
        </div>
      )}
    </div>
  );
}
