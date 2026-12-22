import { useMemo, useRef, useState } from 'react';
import { Check, MoreHorizontal, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { RecurringBill } from '@/features/finance/finance-types';
import { evidenceOf, scheduleBills, settledBillIdsForCurrentMonth, weeksThisMonth } from '@/lib/finance/bill-schedule';
import { toISODate } from '@/lib/finance/dates';
import { earlyPaymentTarget, type RecurringCandidate } from '@/lib/finance/recurring-detection';
import { auditSubscriptions } from '@/lib/finance/subscription-audit';
import { detectSubscriptionLifecycles, subscriptionPayments, type SubscriptionFrequency } from '@/lib/finance/subscription-lifecycle';
import { formatDate, formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { billsThisMonth } from '../../finance-defaults';
import { useSpendingLedger } from '../../useSpendingLedger';
import { MoneyCalendar } from '../calendar/MoneyCalendar';
import { ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { PageHead } from '../PageHead';
import { dayLabel } from '../today/today-model';
import { CARD, LINK, Tile } from '../ui';
import { BillsMonths } from './BillsMonths';
import { dearestMonth, laterBills, monthRows, monthsAhead, type BillRow, type BillRowStatus } from './bills-model';

interface BillsPageProps {
  recurrings: RecurringBill[];
  candidates: RecurringCandidate[];
  onReviewCandidate: (candidate: RecurringCandidate) => void;
  onDismissCandidate: (candidate: RecurringCandidate) => void;
  busy?: boolean;
  detectionUnavailable?: boolean;
  paymentEvidence?: ReadonlyMap<string, readonly { date: string; amount: number }[]>;
  currentMonth: number;
  formatGBP: (num: number) => string;
  onOpenAddModal: () => void;
  onTogglePaid: (id: string) => void;
  onPayEarly?: (id: string) => void;
  onEditRecurring: (bill: RecurringBill) => void;
  onDeleteRecurring: (id: string) => void;
  onUndismissRecurring: (id: string) => void;
}

const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long' });
const PAID_EVERY: Record<SubscriptionFrequency, string> = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', annually: 'Yearly' };
const PILL: Record<BillRowStatus, { label: string; tone: string }> = {
  due: { label: 'Due', tone: 'bg-chart-4/10 text-chart-4' },
  late: { label: 'Late', tone: 'bg-destructive/10 text-destructive' },
  paid: { label: 'Paid', tone: 'bg-positive/10 text-positive' },
  seen: { label: 'Seen in bank', tone: 'bg-positive/10 text-positive' },
};
const SUMMARY = 'flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function StatusPill({ status }: { status: BillRowStatus }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-xs font-bold', PILL[status].tone)}>
      {status === 'paid' && <Check className="size-3" aria-hidden="true" />}
      {PILL[status].label}
    </span>
  );
}

export default function BillsPage({
  recurrings,
  candidates,
  onReviewCandidate,
  onDismissCandidate,
  busy = false,
  detectionUnavailable = false,
  paymentEvidence,
  currentMonth,
  formatGBP,
  onOpenAddModal,
  onTogglePaid,
  onPayEarly,
  onEditRecurring,
  onDeleteRecurring,
  onUndismissRecurring,
}: BillsPageProps) {
  const { unloaded } = useFinanceData();
  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const today = toISODate(new Date());
  const [showCancelled, setShowCancelled] = useState(false);
  const monthHeading = useRef<HTMLHeadingElement>(null);

  const noBills = unloaded.includes('recurring_bills');
  const noPayments = unloaded.includes('transactions');
  // Without payments or transfers, a bill the bank has already taken would read as still to pay.
  const notReady = noBills ? 'Bills did not load'
    : noPayments ? 'Payments did not load'
    : exclusionsUnreliable ? 'Transfers did not load' : null;

  const evidence = useMemo(() => evidenceOf(paymentEvidence ?? new Map()), [paymentEvidence]);
  const settled = useMemo(() => settledBillIdsForCurrentMonth(recurrings, today, evidence), [recurrings, today, evidence]);
  const weeks = useMemo(() => weeksThisMonth(recurrings, today, evidence), [recurrings, today, evidence]);
  const totals = billsThisMonth(recurrings, currentMonth, settled, weeks);
  const rows = useMemo(() => monthRows(recurrings, currentMonth, settled, today, evidence), [recurrings, currentMonth, settled, today, evidence]);
  const unplaced = useMemo(() => scheduleBills(recurrings, today, today, today, evidence).unplaced, [recurrings, today, evidence]);
  const later = useMemo(() => laterBills(recurrings, currentMonth, today), [recurrings, currentMonth, today]);
  const inactive = recurrings.filter(b => b.status === 'inactive' || b.status === 'dismissed');
  const months = useMemo(() => monthsAhead(recurrings, today, evidence), [recurrings, today, evidence]);
  const subs = useMemo(() => {
    const radar = detectSubscriptionLifecycles(subscriptionPayments(ledger), today);
    return {
      audit: auditSubscriptions(radar.subscriptions, today),
      bySlug: new Map(radar.subscriptions.map(s => [s.slug, s])),
      cancelled: radar.subscriptions.filter(s => s.status === 'cancelled'),
    };
  }, [ledger, today]);
  const rises = new Map(subs.audit.priceRises.map(r => [r.slug, r]));

  const unpaid = rows.filter(r => r.status === 'due' || r.status === 'late');
  const month = monthName.format(new Date());
  const dearest = dearestMonth(months);
  const anyAhead = months.some(m => m.total !== 0);

  const menu = (bill: RecurringBill, row?: BillRow) => {
    const seen = paymentEvidence?.get(bill.id)?.[0];
    const early = onPayEarly ? earlyPaymentTarget(bill, today) : undefined;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`More for ${bill.name}`}
          className="inline-grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-w-72">
          {(bill.lastPaidDate || seen) && (
            <>
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                {bill.lastPaidDate && <span className="block">Last paid {formatDate(bill.lastPaidDate)}</span>}
                {seen && <span className="block">Last seen in records {formatDate(seen.date)}, {formatGBP(seen.amount)}</span>}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          )}
          {(row?.status === 'paid' && !row.noTick || row && bill.frequency === 'weekly' && bill.isPaid) && (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onTogglePaid(bill.id)}>Mark unpaid</DropdownMenuItem>
          )}
          {row?.status === 'seen' && !row.noTick && (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onTogglePaid(bill.id)}>Mark paid</DropdownMenuItem>
          )}
          {onPayEarly && early && (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onPayEarly(bill.id)}>Paid {formatDayMonth(early)} early</DropdownMenuItem>
          )}
          <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onEditRecurring(bill)}>
            {bill.status && bill.status !== 'active' ? 'Edit or restore' : 'Edit'}
          </DropdownMenuItem>
          {bill.status === 'dismissed' ? (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onUndismissRecurring(bill.id)}>Show as suggestion again</DropdownMenuItem>
          ) : (
            <DropdownMenuItem className="min-h-11 text-destructive" disabled={busy} onSelect={() => onDeleteRecurring(bill.id)}>Delete</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const markPaid = (bill: RecurringBill) => (
    <Button
      type="button"
      variant="outline"
      className="h-11 whitespace-nowrap px-3 aria-disabled:opacity-50"
      // Not `disabled`: that would drop keyboard focus on every save.
      aria-disabled={busy}
      aria-label={`Mark ${bill.name} paid`}
      onClick={() => {
        if (busy) return;
        onTogglePaid(bill.id);
        // The row moves down and its button goes, so focus is sent somewhere that stays.
        monthHeading.current?.focus();
      }}
    >
      Mark paid
    </Button>
  );

  const otherRow = (bill: RecurringBill, detail: string, amount: boolean) => (
    <li key={bill.id} className="flex items-center gap-3 border-t border-border py-1">
      <span className="flex min-w-0 flex-1 flex-col">
        <ThingName thing={keyOf('bill', bill.id)} className="max-w-full truncate font-bold">{bill.name}</ThingName>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
      {amount && <span className="shrink-0 tabular-nums">{formatGBP(bill.amount)}</span>}
      {menu(bill)}
    </li>
  );

  const nextUp = unpaid.slice(0, 2)
    .map(r => `${r.bill.name} ${r.status === 'late' ? 'late' : r.date ? dayLabel(r.date) : 'due'}`)
    .join(', ');

  return (
    <div className="flex min-w-0 flex-col gap-6 [container-type:inline-size]">
      <PageHead subtitle={noBills ? `${month} ${today.slice(0, 4)}` : `${month} ${today.slice(0, 4)} · ${rows.length} ${rows.length === 1 ? 'bill' : 'bills'}`}>
        <Button className="h-11 max-sm:w-11 max-sm:px-0" aria-label="Add bill" disabled={busy} onClick={onOpenAddModal}>
          <Plus aria-hidden="true" />
          <span className="max-sm:hidden">Add bill</span>
        </Button>
      </PageHead>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 [@container(min-width:56rem)]:grid-cols-4">
        <Tile label="Left to pay" value={notReady ? '–' : formatGBP(totals.left)} detail={notReady ?? (nextUp || 'Nothing left this month')} />
        <Tile
          label="Paid"
          value={notReady ? '–' : formatGBP(totals.paid)}
          detail={notReady ?? `${rows.length - unpaid.length} of ${rows.length} ${rows.length === 1 ? 'bill' : 'bills'}`}
        />
        <Tile
          label="Subscriptions"
          value={noPayments ? '–' : formatGBP(subs.audit.annualTotal)}
          detail={noPayments ? 'Payments did not load' : `a year · ${formatGBP(subs.audit.monthlyTotal)} a month`}
        />
        <Tile
          label="Dearest month ahead"
          value={noBills || !anyAhead ? '–' : dearest ? monthName.format(new Date(dearest.year, dearest.month - 1, 1)) : 'Same every month'}
          detail={noBills ? 'Bills did not load'
            : !anyAhead ? 'No bills ahead'
            : dearest ? (
              <span className="font-bold text-chart-4 [overflow-wrap:anywhere]">
                {formatGBP(dearest.total)}{dearest.extras[0] ? ` with ${dearest.extras[0].name}` : ''}
              </span>
            ) : `${formatGBP(months[0].total)} a month`}
        />
      </div>

      <div className="grid items-start gap-4 [@container(min-width:56rem)]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label={`Bills in ${month}`} className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6 [container-type:inline-size]')}>
          <div className="flex items-center justify-between gap-3">
            <h2 ref={monthHeading} tabIndex={-1} className="text-base font-bold outline-none">{month}</h2>
            {!notReady && unpaid.length > 0 && <span className="rounded-full bg-chart-4/10 px-2 py-1 text-xs font-bold text-chart-4">{unpaid.length} left</span>}
          </div>
          {noBills ? (
            <p className="text-sm text-muted-foreground">Bills did not load.</p>
          ) : (
            <>
              {notReady && <p className="text-sm text-muted-foreground">{notReady}, so a bill your bank has paid may show as due.</p>}
              {rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">{recurrings.length === 0 ? 'No bills yet. Add one and it shows here.' : 'No bills due this month.'}</p>
              ) : (
                <table className="w-full table-fixed text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 font-normal">Bill</th>
                      <th scope="col" className="hidden w-16 py-2 pl-2 font-normal [@container(min-width:34rem)]:table-cell">Date</th>
                      <th scope="col" className="w-24 py-2 pl-2 text-right font-normal">Amount</th>
                      <th scope="col" className="hidden w-32 py-2 pl-3 font-normal [@container(min-width:34rem)]:table-cell">Status</th>
                      <th scope="col" className="w-11 py-2 [@container(min-width:34rem)]:w-36"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(row => {
                      const { bill, date, status } = row;
                      const canPay = (status === 'due' || status === 'late') && !row.noTick;
                      const day = date ? formatDayMonth(date) : '–';
                      const times = weeks.get(bill.id);
                      return (
                        <tr key={bill.id} className="border-t border-border">
                          <th scope="row" className="py-3 text-left font-normal">
                            <span className="flex min-w-0 flex-col items-start gap-1">
                              <ThingName thing={keyOf('bill', bill.id)} className="max-w-full font-bold"><span className="line-clamp-2 [overflow-wrap:anywhere]">{bill.name}</span></ThingName>
                              <span className="line-clamp-2 max-w-full text-xs text-muted-foreground [overflow-wrap:anywhere]">{bill.category || 'Other'}{bill.provider ? ` · ${bill.provider}` : ''}{times ? ` · ${times.paid} of ${times.paid + times.left} weeks paid` : bill.frequency === 'weekly' ? ' · weekly' : ''}</span>
                              <span className="flex flex-wrap items-center gap-2 text-xs [@container(min-width:34rem)]:hidden">
                                {day}<StatusPill status={status} />
                              </span>
                              {canPay && <span className="[@container(min-width:34rem)]:hidden">{markPaid(bill)}</span>}
                            </span>
                          </th>
                          <td className="hidden whitespace-nowrap py-3 pl-2 [@container(min-width:34rem)]:table-cell">{day}</td>
                          <td className="whitespace-nowrap py-3 pl-2 text-right tabular-nums">{formatGBP(times ? bill.amount * (times.paid + times.left) : bill.amount)}</td>
                          <td className="hidden py-3 pl-3 [@container(min-width:34rem)]:table-cell"><StatusPill status={status} /></td>
                          <td className="py-1 text-right">
                            <span className="flex items-center justify-end gap-1">
                              {canPay && <span className="hidden [@container(min-width:34rem)]:inline">{markPaid(bill)}</span>}
                              {menu(bill, row)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border font-bold">
                      <th scope="row" className="py-3 text-left">Total</th>
                      <td className="hidden [@container(min-width:34rem)]:table-cell" />
                      <td className="whitespace-nowrap py-3 pl-2 text-right tabular-nums">{formatGBP(totals.total)}</td>
                      <td className="hidden [@container(min-width:34rem)]:table-cell" />
                      <td />
                    </tr>
                  </tfoot>
                </table>
              )}
              {later.length > 0 && (
                <details>
                  <summary className={SUMMARY}>Later ({later.length})</summary>
                  <ul className="text-sm">
                    {later.map(({ bill, date }) => otherRow(bill, date ? formatMonthYear(date) : 'No date set', true))}
                  </ul>
                </details>
              )}
              {inactive.length > 0 && (
                <details>
                  <summary className={SUMMARY}>Not active ({inactive.length})</summary>
                  <ul className="text-sm">
                    {inactive.map(bill => otherRow(
                      bill,
                      `${bill.status === 'dismissed' ? 'Not recurring' : 'Inactive'}${bill.lastPaidDate ? `, last paid ${formatDate(bill.lastPaidDate)}` : ''}`,
                      false,
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          {!noBills && recurrings.length > 0 && (
            <div className="flex min-w-0 flex-col gap-2">
              <MoneyCalendar today={today} only="bills" unavailable={notReady ?? (detectionUnavailable ? 'Bills and payments did not refresh' : null)} />
              {unplaced.length > 0 && (
                <p className="px-4 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  Not on the calendar: {unplaced.map(b => b.name).join(', ')}. Check the amount and due date. A weekly bill also needs one payment marked paid.
                </p>
              )}
            </div>
          )}
          {(detectionUnavailable || candidates.length > 0) && (
            <section aria-label="Looks like it repeats" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
              <h2 className="text-base font-bold">Looks like it repeats</h2>
              {detectionUnavailable ? (
                <p className="text-sm text-muted-foreground">Suggestions wait for transactions to finish loading.</p>
              ) : (
                <ul className="text-sm">
                  {candidates.map(c => (
                    <li key={c.key} className="border-t border-border py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex min-w-0 flex-[1_1_10rem] flex-col">
                          <span className="font-bold [overflow-wrap:anywhere]">{c.name}</span>
                          <span className="text-xs text-muted-foreground">{formatGBP(c.amount)}, {PAID_EVERY[c.frequency].toLowerCase()}, last seen {formatDayMonth(c.lastPaidDate)}</span>
                          {c.stale && <span className="text-xs font-bold text-chart-4">May have stopped</span>}
                        </span>
                        <span className="flex gap-2">
                          <Button type="button" variant="outline" className="h-11 px-3" aria-label={`No, ${c.name} does not repeat`} disabled={busy} onClick={() => onDismissCandidate(c)}>No</Button>
                          <Button type="button" className="h-11 px-3" aria-label={`Add ${c.name} as a bill`} disabled={busy} onClick={() => onReviewCandidate(c)}>Add</Button>
                        </span>
                      </div>
                      <details className="text-xs text-muted-foreground">
                        <summary className={cn(SUMMARY, 'text-xs font-normal')}>Payment history ({c.payments.length})</summary>
                        <ul className="flex flex-col gap-1">
                          {c.payments.map(p => (
                            <li key={p.id} className="flex justify-between gap-2 tabular-nums">
                              <span className="min-w-0 [overflow-wrap:anywhere]">{formatDate(p.date)} · {p.name}</span>
                              <span className="shrink-0">{formatGBP(Math.abs(p.amount))}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>

      {!noBills && anyAhead && <BillsMonths months={months} formatGBP={formatGBP} />}

      {(noPayments || subs.audit.byYearlyCost.length > 0 || subs.cancelled.length > 0) && (
        <section aria-label="Subscriptions" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6 [container-type:inline-size]')}>
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h2 className="text-base font-bold">Subscriptions, by yearly cost</h2>
            {!noPayments && subs.cancelled.length > 0 && (
              <button type="button" aria-expanded={showCancelled} onClick={() => setShowCancelled(v => !v)} className={LINK}>
                {subs.cancelled.length} cancelled
              </button>
            )}
          </div>
          {noPayments ? (
            <p className="text-sm text-muted-foreground">Payments did not load.</p>
          ) : (
            <>
              {showCancelled && (
                <ul aria-label="Cancelled" className="text-sm">
                  {subs.cancelled.map(s => (
                    <li key={s.slug} className="flex items-center justify-between gap-3 border-t border-border py-2">
                      <ThingName thing={keyOf('shop', s.slug)} className="min-w-0 truncate">{s.canonicalName}</ThingName>
                      <span className="shrink-0 text-right text-xs text-muted-foreground">Last paid {formatGBP(s.currentAmount)} on {formatDate(s.lastPaidDate)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {subs.audit.byYearlyCost.length > 0 && (
                <table className="w-full table-fixed text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 font-normal">Subscription</th>
                      <th scope="col" className="hidden w-24 py-2 pl-3 text-right font-normal [@container(min-width:48rem)]:table-cell">Price</th>
                      <th scope="col" className="hidden w-24 py-2 pl-3 font-normal [@container(min-width:48rem)]:table-cell">Paid</th>
                      <th scope="col" className="w-28 py-2 pl-3 text-right font-normal">A year</th>
                      <th scope="col" className="hidden w-48 py-2 pl-6 font-normal [@container(min-width:48rem)]:table-cell">Price change</th>
                      <th scope="col" className="hidden w-24 py-2 pl-3 text-right font-normal [@container(min-width:30rem)]:table-cell">Next</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subs.audit.byYearlyCost.map(s => {
                      const rise = rises.get(s.slug);
                      const life = subs.bySlug.get(s.slug);
                      const next = life?.nextExpectedDate;
                      const change = rise && (
                        <><b className="text-destructive">+{formatGBP(rise.delta)}</b> in {formatMonthYear(rise.lastChangedOn)}</>
                      );
                      return (
                        <tr key={s.slug} className="border-t border-border">
                          <th scope="row" className="py-3 text-left font-normal">
                            <span className="flex min-w-0 flex-col">
                              <ThingName thing={keyOf('shop', s.slug)} className="max-w-full truncate font-bold">{s.canonicalName}</ThingName>
                              <span className="text-xs text-muted-foreground [@container(min-width:48rem)]:hidden">
                                {formatGBP(s.currentAmount)}, {PAID_EVERY[s.frequency].toLowerCase()}
                                {change && <span className="block">{change}</span>}
                              </span>
                            </span>
                          </th>
                          <td className="hidden py-3 pl-3 text-right tabular-nums [@container(min-width:48rem)]:table-cell">{formatGBP(s.currentAmount)}</td>
                          <td className="hidden py-3 pl-3 [@container(min-width:48rem)]:table-cell">{PAID_EVERY[s.frequency]}</td>
                          <td className="whitespace-nowrap py-3 pl-2 text-right font-bold tabular-nums">{formatGBP(s.annualisedCost)}</td>
                          <td className="hidden py-3 pl-6 [@container(min-width:48rem)]:table-cell">{change || '–'}</td>
                          <td className="hidden py-3 pl-3 text-right [@container(min-width:30rem)]:table-cell">
                            {!next ? '–' : (life.daysUntilRenewal ?? 0) <= 60 ? formatDayMonth(next) : formatMonthYear(next)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border font-bold">
                      <th scope="row" className="py-3 text-left">Total</th>
                      <td className="hidden [@container(min-width:48rem)]:table-cell" />
                      <td className="hidden [@container(min-width:48rem)]:table-cell" />
                      <td className="whitespace-nowrap py-3 pl-2 text-right tabular-nums">{formatGBP(subs.audit.annualTotal)}</td>
                      <td className="hidden [@container(min-width:48rem)]:table-cell" />
                      <td className="hidden [@container(min-width:30rem)]:table-cell" />
                    </tr>
                  </tfoot>
                </table>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
