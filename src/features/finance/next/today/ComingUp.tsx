import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { resolveMerchant } from '@/lib/finance';
import type { BalanceForecast } from '@/lib/finance/balance-forecast';
import { comingUp, type ComingUpRow } from '@/lib/finance/coming-up';
import type { PaidFields } from '@/lib/finance/recurring-detection';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { MONTH_NAMES, type billsThisMonth } from '../../finance-defaults';
import { pathForTab } from '../../surfaces';
import { useMerchantLogos } from '../../useMerchantLogos';
import { formatGBP } from '../../utils/calculations';
import { EmployerMark, useEmployerOrgs } from '../income/EmployerMark';
import { CARD, FIGURE, LINK } from '../ui';
import { canTick, dayLabel, signedGBP, withTicked } from './today-model';

const NEXT = 6;
/** The newest late bills. Safe to spend counts them all under "Not counted", and the forecast lists them. */
const LATE = 2;

/** The next bills and pay, each with what the current accounts hold once it has gone through. */
export function ComingUp({ forecast, notReady, bills, noBills, today, busy, onTogglePaid }: {
  forecast: BalanceForecast;
  /** This month's bills added up, and what did not load when they cannot be. */
  bills: ReturnType<typeof billsThisMonth>;
  noBills: string | null;
  /** What did not load, when the list cannot be trusted. */
  notReady: string | null;
  today: string;
  /** A bill is being saved, and a second save would be refused. */
  busy: boolean;
  /** `before` puts a bill back as it was, rather than handing one period back. */
  onTogglePaid: (id: string, before?: PaidFields) => void;
}) {
  const { recurrings, bankAccounts, payslips } = useFinanceData();
  const logos = useMerchantLogos();
  const orgs = useEmployerOrgs();
  // Rows ticked on this visit, each with the bill as it was: they leave the forecast, and stay here so a slip can be undone.
  const [ticked, setTicked] = useState<{ row: ComingUpRow; before: PaidFields }[]>([]);

  const billById = useMemo(() => new Map(recurrings.map(b => [b.id, b])), [recurrings]);
  const accountById = useMemo(() => new Map(bankAccounts.map(a => [a.id, a])), [bankAccounts]);
  const employer = useMemo(() => [...payslips].sort((a, b) => b.payDate.localeCompare(a.payDate))[0]?.employer, [payslips]);
  const { late, next } = useMemo(() => comingUp(forecast, NEXT), [forecast]);
  // Shown only while the bill is stored as paid, so a tick or an undo that did not save changes nothing here.
  const rows = withTicked([...late.slice(-LATE), ...next], ticked.map(t => t.row).filter(r => r.billId !== undefined && billById.get(r.billId)?.isPaid));

  const toggle = (row: ComingUpRow, paid: boolean) => {
    const bill = row.billId === undefined ? undefined : billById.get(row.billId);
    if (!bill || busy) return;
    if (paid) {
      onTogglePaid(bill.id, ticked.find(t => t.row.key === row.key)?.before);
      return;
    }
    const before = { isPaid: bill.isPaid, lastPaidDate: bill.lastPaidDate, paidForDueDate: bill.paidForDueDate };
    setTicked(list => [...list.filter(t => t.row.key !== row.key), { row, before }]);
    onTogglePaid(bill.id);
  };

  return (
    <section aria-label="Bills and pay" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-5 sm:p-6 [container-type:inline-size]')}>
      {noBills ? <p className="text-sm text-muted-foreground">{noBills}, so this month's bills are not added up.</p> : bills.count === 0 ? <p className="mb-3 text-sm text-muted-foreground">No bills this month.</p> : (
        <div className="mb-3 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="text-base font-bold">{MONTH_NAMES[Number(today.slice(5, 7)) - 1]} bills</h2>
              <span className="text-sm text-muted-foreground">{bills.paidCount} of {bills.count} paid, {formatGBP(bills.paid)} of {formatGBP(bills.total)}</span>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className={cn(FIGURE, 'text-2xl')}>{formatGBP(bills.left)}</span>
              <span className="text-sm text-muted-foreground">left to pay</span>
            </div>
          </div>
          <div aria-hidden="true" className={cn('flex', bills.count > 20 ? 'gap-px' : 'gap-1')}>
            {Array.from({ length: bills.count }, (_, i) => <span key={i} className={cn('h-2 min-w-0 flex-1 rounded-full', i < bills.paidCount ? 'bg-chart-1' : 'bg-muted')} />)}
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Coming up</h2>
        <Link to={pathForTab('forecast')} className={LINK}>60-day forecast →</Link>
      </div>
      {notReady ? (
        <p className="text-sm text-muted-foreground">{notReady}, so nothing is listed.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No bills or pay in the next 60 days. Add a bill on the Bills page and it shows here.</p>
      ) : (
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 font-normal">What</th>
              <th scope="col" className="hidden w-28 py-2 pl-3 font-normal [@container(min-width:38rem)]:table-cell">When</th>
              <th scope="col" className="w-24 py-2 pl-3 text-right font-normal [@container(min-width:30rem)]:w-28">Amount</th>
              <th scope="col" className="hidden w-28 py-2 pl-3 text-right font-normal [@container(min-width:30rem)]:table-cell">Left after</th>
              <th scope="col" className="w-11 py-2 text-right font-normal [@container(min-width:30rem)]:w-14">Paid</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const bill = row.billId === undefined ? undefined : billById.get(row.billId);
              const account = bill?.linkedAccountId ? accountById.get(bill.linkedAccountId) : undefined;
              const isPay = row.kind === 'pay';
              const source = bill?.provider || row.label;
              const under = isPay ? employer || 'Expected take-home' : account?.name;
              const when = row.late ? `Late, ${formatDayMonth(row.date)}` : dayLabel(row.date);
              return (
                <tr key={row.key} className="border-t border-border">
                  <th scope="row" className="py-3 text-left font-normal">
                    <span className="flex min-w-0 items-center gap-3">
                      {isPay && employer
                        ? <EmployerMark employer={employer} orgs={orgs} />
                        : <MerchantAvatar fallbackName={source} isIncome={isPay} cachedLogo={logos.get(resolveMerchant(source).slug)} className="size-9" />}
                      <span className="flex min-w-0 flex-col">
                        <span className={cn('truncate font-bold', row.paid && 'text-muted-foreground line-through')}>{row.label}</span>
                        {under && <span className="hidden truncate text-xs text-muted-foreground [@container(min-width:38rem)]:block">{under}</span>}
                        <span className={cn('truncate text-xs [@container(min-width:38rem)]:hidden', row.late && !row.paid ? 'font-bold text-destructive' : 'text-muted-foreground')}>{when}</span>
                      </span>
                    </span>
                  </th>
                  <td className={cn('hidden py-3 pl-3 [@container(min-width:38rem)]:table-cell', row.late && !row.paid && 'font-bold text-destructive')}>{when}</td>
                  <td className={cn('whitespace-nowrap py-3 pl-2 text-right tabular-nums', isPay && 'font-bold text-positive')}>
                    {isPay ? signedGBP(row.amount, true) : row.leftAfter === null ? formatGBP(row.amount) : signedGBP(-row.amount)}
                  </td>
                  <td className="hidden py-3 pl-3 text-right tabular-nums [@container(min-width:30rem)]:table-cell">
                    {row.leftAfter !== null ? (
                      <span className={cn(row.leftAfter < 0 && 'font-bold text-destructive')}>{signedGBP(row.leftAfter)}</span>
                    ) : (
                      <span className="text-muted-foreground">
                        {row.paid ? 'paid' : row.late || !account ? '–' : account.type === 'credit' ? 'on card' : `from ${account.type}`}
                      </span>
                    )}
                  </td>
                  <td className="py-1 text-right">
                    {(row.paid || canTick(bill, row.date, today)) && (
                      <button
                        type="button"
                        aria-pressed={row.paid}
                        // Not `disabled`: that would drop keyboard focus on every save.
                        aria-disabled={busy}
                        aria-label={`${row.label} paid`}
                        onClick={() => toggle(row, row.paid)}
                        className="group inline-grid size-11 place-items-center rounded-lg aria-disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className={cn(
                          'grid size-7 place-items-center rounded-lg border transition-colors duration-150 ease-out',
                          row.paid
                            ? 'border-positive bg-positive text-positive-foreground'
                            : 'border-input text-transparent [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-primary [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-primary',
                        )}>
                          <Check className="size-4" aria-hidden="true" />
                        </span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
