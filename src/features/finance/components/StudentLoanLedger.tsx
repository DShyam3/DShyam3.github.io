import { InfoTip } from '@/components/ui/info-tip';
/**
 * What a student loan costs and what repays it, month by month and by tax
 * year: what was paid against the interest added, and what that does to the
 * amount owed. Every figure is a field of `studentLoanLedger`, itself a
 * transform of the simulation; this only lays it out.
 */

import { Fragment, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import { studentLoanLedger, type StudentLoanSimResult } from '@/lib/finance';
import { QUIET } from '../next/loan/bits';
import { signed, taxYearLabel } from '../next/loan/loan-model';
import { PillSwitch } from '@/components/shared/PillSwitch';

const VIEWS = [
  { key: 'month', label: 'By month' },
  { key: 'year', label: 'By tax year' },
] as const;

const numeric = 'whitespace-nowrap py-2 pl-1 text-right tabular-nums [@container(min-width:18rem)]:pl-2';
const head = 'pb-2 pl-1 text-right font-normal [@container(min-width:18rem)]:pl-2';
/** The narrowest phones have room for four columns; this one is interest less what was paid. */
const wide = 'hidden [@container(min-width:18rem)]:table-cell';

interface Row {
  key: string;
  name: string;
  now: boolean;
  /** Part or all of it is worked out rather than on a payslip. */
  estimated: boolean;
  paid: number;
  interest: number;
  change: number;
  owed: number;
  /** What else moved the balance, in words. */
  notes: string[];
}

export function StudentLoanLedger({
  result,
  today,
  realTerms,
  anchorDate,
}: {
  result: StudentLoanSimResult;
  today: string;
  /** Whether the page is showing today's money, which this table never does. */
  realTerms: boolean;
  /** The date of the SLC balance the run starts from; unset when it starts from anything else. */
  anchorDate?: string;
}) {
  const [view, setView] = useState<(typeof VIEWS)[number]['key']>('month');
  const [all, setAll] = useState(false);
  const { months, taxYears } = useMemo(() => studentLoanLedger(result), [result]);
  const thisMonth = `${today.slice(0, 7)}-01`;
  const slc = anchorDate ? `SLC's balance on ${formatDayMonth(anchorDate)}` : '';
  const alsoMoved = (drawn: number, refunded: number, writtenOff: number, anchored: boolean) => [
    drawn > 0 ? `${formatWholeGBP(drawn)} borrowed` : '',
    refunded > 0 ? `${formatWholeGBP(refunded)} refunded to you` : '',
    writtenOff > 0 ? `${formatWholeGBP(writtenOff)} written off` : '',
    anchored ? slc : '',
  ].filter(Boolean);

  const byMonth = (): Row[] => {
    const nowIndex = months.findIndex(m => m.date === thisMonth);
    const centre = nowIndex >= 0 ? nowIndex : thisMonth < (months[0]?.date ?? '') ? 0 : months.length - 1;
    const [back, ahead] = all ? [11, 13] : [2, 3];
    return months.slice(Math.max(0, centre - back), centre + ahead).map(m => ({
      key: m.date,
      name: formatMonthYear(m.date),
      now: m.date === thisMonth,
      estimated: m.paymentSource === 'modelled' || m.date > thisMonth,
      paid: m.repaid + m.paidExtra,
      interest: m.interestAccrued,
      change: m.owedChange,
      owed: m.balance,
      notes: alsoMoved(m.drawn, m.refunded, m.writtenOff, m.anchored),
    }));
  };
  // Two years back to five ahead, or all of them.
  const yearIndex = Math.max(0, taxYears.findIndex(y => y.lastMonth >= thisMonth));
  const byYear = (): Row[] => (all ? taxYears : taxYears.slice(Math.max(0, yearIndex - 2), yearIndex + 6)).map(y => ({
    key: String(y.taxYear),
    name: taxYearLabel(y.taxYear),
    now: y.firstMonth <= thisMonth && y.lastMonth >= thisMonth,
    estimated: y.repaidModelled > 0 || y.lastMonth > thisMonth,
    paid: y.repaid + y.paidExtra,
    interest: y.interestAccrued,
    change: y.owedChange,
    owed: y.closingBalance,
    notes: alsoMoved(y.drawn, y.refunded, result.outcome === 'written_off' && y === taxYears[taxYears.length - 1] ? result.writtenOff : 0, y.containsAnchor),
  }));

  const rows = view === 'month' ? byMonth() : byYear();
  // One line marks where the estimates begin; an estimate among recorded rows above it is marked on the row.
  const lastRecorded = rows.reduce((last, r, i) => (r.estimated ? last : i), -1);
  const more = all || (view === 'month' ? months.length : taxYears.length) > rows.length;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center gap-2">
        <PillSwitch label="Show" options={VIEWS} value={view} onChange={v => { setView(v); setAll(false); }} className="min-w-0 flex-1 sm:flex-none" />
        <InfoTip title="Paid and interest">
          <p>Interest includes the income-linked part SLC adds once HMRC confirms the year&rsquo;s income.</p>
          <p>Change is what the month did to what you owe. Owed is what SLC shows, which leaves that part out until it lands.</p>
        </InfoTip>
      </div>

      {realTerms && <p className="m-0 text-xs text-muted-foreground">In cash, not today&rsquo;s money.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs [@container(min-width:24rem)]:text-sm">
          <caption className="sr-only">Paid, interest and what is owed, {view === 'month' ? 'by month' : 'by tax year'}</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="pb-2 font-normal">{view === 'month' ? 'Month' : 'Year'}</th>
              <th scope="col" className={head}>Paid</th>
              <th scope="col" className={head}>Interest</th>
              <th scope="col" className={cn(head, wide)}>Change</th>
              <th scope="col" className={head}>Owed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <Fragment key={r.key}>
                {i === lastRecorded + 1 && (
                  <tr><td colSpan={5} className="border-t border-border pt-2 text-xs text-muted-foreground">{r.now && view === 'year' ? 'Paid is part estimated from here' : 'Paid is estimated from here'}</td></tr>
                )}
                <tr className={cn(r.now && 'font-bold')} aria-current={r.now ? 'date' : undefined}>
                  <th scope="row" className={cn('whitespace-nowrap py-2 text-left', r.now ? 'font-bold' : 'font-normal text-muted-foreground')}>{r.name}</th>
                  <td className={numeric}>{formatWholeGBP(r.paid)}</td>
                  <td className={numeric}>{formatWholeGBP(r.interest)}</td>
                  <td className={cn(numeric, wide)}>{signed(r.change, formatWholeGBP)}</td>
                  <td className={numeric}>{formatWholeGBP(r.owed)}</td>
                </tr>
                {(r.notes.length > 0 || (r.estimated && i < lastRecorded)) && (
                  <tr><td colSpan={5} className="pb-2 text-xs text-muted-foreground">{[...(r.estimated && i < lastRecorded ? ['paid is estimated'] : []), ...r.notes].join(' · ')}</td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {more && (
        <button type="button" aria-expanded={all} onClick={() => setAll(v => !v)} className={cn(QUIET, 'self-start')}>
          {all ? 'Show less' : view === 'month' ? 'Two years' : 'Every year'}
        </button>
      )}
    </div>
  );
}
