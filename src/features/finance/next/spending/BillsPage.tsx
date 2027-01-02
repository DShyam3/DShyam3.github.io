import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, MoreHorizontal, Plus } from '@/components/ui/icons';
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
import { billFace, billTitle, byCompany } from '@/lib/finance/bill-face';
import { evidenceOf, scheduleBills, settledBillIdsForCurrentMonth, weeksThisMonth } from '@/lib/finance/bill-schedule';
import { atThisMonthsPrice, priceOn } from '@/lib/finance/bill-plan';
import { toISODate } from '@/lib/finance/dates';
import { earlyPaymentTarget, HOW_OFTEN, joinCandidates, type RecurringCandidate } from '@/lib/finance/recurring-detection';
import { yearTotals, type Subscription } from '@/lib/finance/subscriptions';
import { formatDate, formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { billsThisMonth } from '../../finance-defaults';
import { formatGBP } from '../../utils/calculations';
import { pathForTab } from '../../surfaces';
import { useSpendingLedger } from '../../useSpendingLedger';
import { MoneyCalendar } from '../calendar/MoneyCalendar';
import { ThingFace, ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { PageHead } from '../PageHead';
import { goTo } from '../plan/bits';
import { dayLabel } from '../today/today-model';
import { CARD, STACK, Tile } from '../ui';
import { BILLS_AHEAD, BillsMonths } from './BillsMonths';
import { AccountFilterBar, PayingAccountBadge } from './PayingAccount';
import { RepeatSuggestions } from './RepeatSuggestions';
import { dearestMonth, laterBills, monthRows, monthsAhead, type BillRow, type BillRowStatus } from './bills-model';
import { accountBuckets, matchesAccountFilter, payingAccountOf, type PayingAccountInfo } from './paying-account';

interface BillsPageProps {
  recurrings: RecurringBill[];
  candidates: RecurringCandidate[];
  onReviewCandidate: (candidate: RecurringCandidate) => void;
  onAddStoppedCandidate?: (candidate: RecurringCandidate) => void;
  onDismissCandidate: (candidate: RecurringCandidate) => void;
  likeBill: ReadonlyMap<string, RecurringBill>;
  onLinkCandidate: (candidate: RecurringCandidate, bill: RecurringBill) => void;
  onSetStatus: (id: string, status: 'active' | 'inactive' | 'dismissed') => void;
  busy?: boolean;
  detectionUnavailable?: boolean;
  paymentEvidence?: ReadonlyMap<string, readonly { id?: string; date: string; amount: number; bankAccountId?: string; accountId?: string }[]>;
  /** Saved and found, as the Subscriptions page lists them. */
  subscriptions: readonly Subscription[];
  currentMonth: number;
  formatGBP: (num: number) => string;
  onOpenAddModal: () => void;
  onTogglePaid: (id: string) => void;
  onPayEarly?: (id: string) => void;
  onEditRecurring: (bill: RecurringBill) => void;
  onDeleteRecurring: (id: string) => void;
}

const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long' });
const PILL: Record<BillRowStatus, { label: string; tone: string }> = {
  due: { label: 'Due', tone: 'bg-chart-4/10 text-chart-4' },
  late: { label: 'Late', tone: 'bg-destructive/10 text-destructive' },
  paid: { label: 'Paid', tone: 'bg-positive/10 text-positive' },
  seen: { label: 'Seen in bank', tone: 'bg-positive/10 text-positive' },
};
/** The part of the page its tiles lead to. */
const MONTH = 'bills-month';
const SUMMARY = 'flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function StatusPill({ status }: { status: BillRowStatus }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-xs font-bold', PILL[status].tone)}>
      {status === 'paid' && <Check className="size-3" aria-hidden="true" />}
      {PILL[status].label}
    </span>
  );
}

/** Its logo, or the same room left empty under the company's own. */
const BillMark = ({ bill, inside }: { bill: RecurringBill; inside: boolean }) => (inside
  ? <span aria-hidden="true" className="w-8 shrink-0 [@container(min-width:26rem)]:w-9" />
  : <ThingFace thing={keyOf('bill', bill.id)} className="mt-1 size-8 [@container(min-width:26rem)]:size-9" />);

/** Heads several bills of one company with what they come to. Later bills have no amount together: one may be yearly and the next quarterly. */
function CompanyRow({ company, count, amount, spent, spentWords, later }: { company: string; count: number; amount?: number; spent: number | null; spentWords: string; later?: boolean }) {
  const [middle, wide] = later
    ? ['hidden [@container(min-width:34rem)]:table-cell', 'hidden [@container(min-width:42rem)]:table-cell']
    : ['hidden [@container(min-width:44rem)]:table-cell', 'hidden [@container(min-width:54rem)]:table-cell'];
  return (
    <tr className="border-t border-border">
      <th scope="row" className="py-3 pr-4 text-left font-normal">
        <span className="flex min-w-0 items-center gap-2 [@container(min-width:26rem)]:gap-3">
          <MerchantAvatar merchant={company} className="size-8 [@container(min-width:26rem)]:size-9" />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <b className="line-clamp-2 [overflow-wrap:anywhere]">{company}</b>
            <span className="text-xs text-muted-foreground">
              {count} bills
              {spent !== null && <span className={later ? '[@container(min-width:42rem)]:hidden' : '[@container(min-width:54rem)]:hidden'}> · {formatGBP(spent)} {spentWords}</span>}
            </span>
          </span>
        </span>
      </th>
      <td className={middle} />
      <td className="whitespace-nowrap py-3 pl-2 text-right font-bold tabular-nums [@container(min-width:44rem)]:pl-4">{amount === undefined ? '' : formatGBP(amount)}</td>
      <td className={cn(wide, 'whitespace-nowrap py-3 pl-6 text-right tabular-nums text-muted-foreground')}>{spent !== null ? formatGBP(spent) : '–'}</td>
      {!later && <td className={middle} />}
      <td />
    </tr>
  );
}

export default function BillsPage({
  recurrings,
  candidates,
  onReviewCandidate,
  onAddStoppedCandidate,
  onDismissCandidate,
  likeBill,
  onLinkCandidate,
  onSetStatus,
  busy = false,
  detectionUnavailable = false,
  paymentEvidence,
  subscriptions,
  currentMonth,
  formatGBP,
  onOpenAddModal,
  onTogglePaid,
  onPayEarly,
  onEditRecurring,
  onDeleteRecurring,
}: BillsPageProps) {
  const { unloaded, bankAccounts } = useFinanceData();
  const { exclusionsUnreliable } = useSpendingLedger();
  const today = toISODate(new Date());
  const monthHeading = useRef<HTMLHeadingElement>(null);
  const [pickedAccount, setPickedAccount] = useState('all');
  const [laterOpen, setLaterOpen] = useState(false);

  const accountsById = useMemo(() => new Map(bankAccounts.map(account => [account.id, account])), [bankAccounts]);
  const paidFrom = (bill: RecurringBill): PayingAccountInfo | null =>
    payingAccountOf(accountsById, bill.linkedAccountId, paymentEvidence?.get(bill.id)?.[0]);

  const noBills = unloaded.includes('recurring_bills');
  const noPayments = unloaded.includes('transactions');
  // Without payments or transfers, a bill the bank has already taken would read as still to pay.
  const notReady = noBills ? 'Bills did not load'
    : noPayments ? 'Payments did not load'
    : exclusionsUnreliable ? 'Transfers did not load' : null;

  const evidence = useMemo(() => evidenceOf(paymentEvidence ?? new Map()), [paymentEvidence]);
  const settled = useMemo(() => settledBillIdsForCurrentMonth(recurrings, today, evidence), [recurrings, today, evidence]);
  const weeks = useMemo(() => weeksThisMonth(recurrings, today, evidence), [recurrings, today, evidence]);
  const totals = billsThisMonth(atThisMonthsPrice(recurrings, today), currentMonth, settled, weeks);
  const rows = useMemo(() => monthRows(recurrings, currentMonth, settled, today, evidence), [recurrings, currentMonth, settled, today, evidence]);
  const unplaced = useMemo(() => scheduleBills(recurrings, today, today, today, evidence).unplaced, [recurrings, today, evidence]);
  const later = useMemo(() => laterBills(recurrings, currentMonth, today), [recurrings, currentMonth, today]);
  const accountFilters = useMemo(
    () => accountBuckets([...rows.map(r => r.bill), ...later.map(l => l.bill)], bill => payingAccountOf(accountsById, bill.linkedAccountId, paymentEvidence?.get(bill.id)?.[0])),
    [rows, later, accountsById, paymentEvidence],
  );
  const activeAccount = pickedAccount === 'all' || accountFilters.some(bucket => bucket.id === pickedAccount) ? pickedAccount : 'all';
  const shownRows = useMemo(
    () => (activeAccount === 'all' ? rows : rows.filter(row => matchesAccountFilter(payingAccountOf(accountsById, row.bill.linkedAccountId, paymentEvidence?.get(row.bill.id)?.[0]), activeAccount))),
    [rows, activeAccount, accountsById, paymentEvidence],
  );
  const shownLater = useMemo(
    () => (activeAccount === 'all' ? later : later.filter(item => matchesAccountFilter(payingAccountOf(accountsById, item.bill.linkedAccountId, paymentEvidence?.get(item.bill.id)?.[0]), activeAccount))),
    [later, activeAccount, accountsById, paymentEvidence],
  );
  const shownTotal = useMemo(() => {
    if (activeAccount === 'all') return totals.total;
    const filtered = recurrings.filter(bill => matchesAccountFilter(payingAccountOf(accountsById, bill.linkedAccountId, paymentEvidence?.get(bill.id)?.[0]), activeAccount));
    return billsThisMonth(atThisMonthsPrice(filtered, today), currentMonth, settled, weeks).total;
  }, [activeAccount, totals.total, recurrings, accountsById, paymentEvidence, today, currentMonth, settled, weeks]);
  const usedTo = recurrings.filter(b => b.status === 'inactive');
  const months = useMemo(() => monthsAhead(recurrings, today, evidence), [recurrings, today, evidence]);
  const subs = yearTotals(subscriptions);

  const unpaid = rows.filter(r => r.status === 'due' || r.status === 'late');
  const shownUnpaid = shownRows.filter(r => r.status === 'due' || r.status === 'late');
  const pickAccount = (next: string) => {
    setPickedAccount(next);
    if (next === 'all') return;
    const hasMonth = rows.some(r => matchesAccountFilter(paidFrom(r.bill), next));
    const hasLater = later.some(l => matchesAccountFilter(paidFrom(l.bill), next));
    if (!hasMonth && hasLater) setLaterOpen(true);
  };
  const month = monthName.format(new Date());
  const dearest = dearestMonth(months);
  const anyAhead = months.some(m => m.total !== 0);

  // Answering the last suggestion takes their card away, and focus with it.
  const asking = candidates.length > 0;
  const wasAsking = useRef(asking);
  useEffect(() => {
    if (wasAsking.current && !asking && document.activeElement === document.body) monthHeading.current?.focus({ preventScroll: true });
    wasAsking.current = asking;
  }, [asking]);

  /** The newer of the day a bill was ticked paid and its latest payment at the bank. */
  const lastPaid = (bill: RecurringBill): string | undefined => {
    const seen = paymentEvidence?.get(bill.id)?.[0]?.date;
    return seen && (!bill.lastPaidDate || seen > bill.lastPaidDate) ? seen : bill.lastPaidDate;
  };
  const spentOn = (billId: string): number | null => {
    if (notReady) return null;
    const list = paymentEvidence?.get(billId);
    if (!list || list.length === 0) return null;
    return list.reduce((sum, tx) => sum + Math.round(tx.amount * 100), 0) / 100;
  };
  const sumSpent = (list: readonly RecurringBill[]): number | null => {
    if (notReady) return null;
    const seen = new Set<string>();
    let pence = 0;
    let any = false;
    for (const bill of list) {
      const paid = paymentEvidence?.get(bill.id);
      if (!paid || paid.length === 0) continue;
      for (const tx of paid) {
        if (tx.id && seen.has(tx.id)) continue;
        if (tx.id) seen.add(tx.id);
        any = true;
        pence += Math.round(tx.amount * 100);
      }
    }
    return any ? pence / 100 : null;
  };
  const shownSpentTotal = sumSpent(shownRows.map(r => r.bill));
  const laterSpentTotal = sumSpent(shownLater.map(l => l.bill));
  const usedToSpentTotal = sumSpent(usedTo);

  const monthAmount = ({ bill, date }: BillRow): number => {
    const times = weeks.get(bill.id);
    return Math.round(priceOn(bill, date ?? today) * 100) * (times ? times.paid + times.left : 1) / 100;
  };

  const menu = (bill: RecurringBill, row?: BillRow) => {
    const paidOn = lastPaid(bill);
    const early = onPayEarly ? earlyPaymentTarget(bill, today) : undefined;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`More for ${billTitle(bill)}`}
          className="inline-grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-w-72">
          {paidOn && (
            <>
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Last paid {formatDate(paidOn)}</DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          )}
          {(row?.status === 'paid' && !row.noTick || row && bill.frequency === 'weekly' && bill.isPaid) && (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onTogglePaid(bill.id)}>Mark unpaid</DropdownMenuItem>
          )}
          {row?.status === 'seen' && !row.noTick && (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onTogglePaid(bill.id)}>Mark paid</DropdownMenuItem>
          )}
          {row && onPayEarly && early && (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onPayEarly(bill.id)}>Paid {formatDayMonth(early)} early</DropdownMenuItem>
          )}
          <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => onEditRecurring(bill)}>Edit</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => { onSetStatus(bill.id, bill.status === 'inactive' ? 'active' : 'inactive'); monthHeading.current?.focus({ preventScroll: true }); }}>
            {bill.status === 'inactive' ? 'Paying it again' : 'Stopped paying it'}
          </DropdownMenuItem>
          {bill.detectionKey && (
            <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => { onSetStatus(bill.id, 'dismissed'); monthHeading.current?.focus({ preventScroll: true }); }}>Not recurring</DropdownMenuItem>
          )}
          <DropdownMenuItem className="min-h-11 text-destructive" disabled={busy} onSelect={() => onDeleteRecurring(bill.id)}>Delete</DropdownMenuItem>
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
      aria-label={`Mark ${billTitle(bill)} paid`}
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

  const otherTable = (
    items: readonly { bill: RecurringBill; when: string; detail: string }[],
    label: string,
    whenLabel: string,
    spentLabel: string,
    spentTotal: number | null,
  ) => (
    <table aria-label={label} className="w-full table-fixed text-sm">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th scope="col" className="py-2 pr-4 font-normal">Bill</th>
          <th scope="col" className="hidden w-32 whitespace-nowrap py-2 pl-4 font-normal [@container(min-width:34rem)]:table-cell">{whenLabel}</th>
          <th scope="col" className="w-24 whitespace-nowrap py-2 pl-2 text-right font-normal [@container(min-width:34rem)]:w-28 [@container(min-width:34rem)]:pl-4">Amount</th>
          <th scope="col" className="hidden w-32 whitespace-nowrap py-2 pl-6 text-right font-normal [@container(min-width:42rem)]:table-cell">{spentLabel}</th>
          <th scope="col" className="w-12 py-2 pl-1"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {byCompany(items, item => billFace(item.bill).company).flatMap(({ company, rows: own }) => [own.length > 1 && (
          <CompanyRow key={`company-${own[0]!.bill.id}`} company={company} count={own.length} spent={sumSpent(own.map(item => item.bill))} spentWords={spentLabel.toLowerCase()} later />
        ), ...own.map(({ bill, when, detail }) => {
          const spent = spentOn(bill.id);
          const { what } = billFace(bill);
          const inside = own.length > 1;
          return (
            <tr key={bill.id} className="border-t border-border">
              <th scope="row" className="py-3 pr-4 text-left font-normal">
                <div className="flex w-full min-w-0 items-start gap-2 [@container(min-width:26rem)]:gap-3">
                  <BillMark bill={bill} inside={inside} />
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <ThingName thing={keyOf('bill', bill.id)} className="max-w-full font-bold"><span className="line-clamp-2 [overflow-wrap:anywhere]">{inside && what || company}</span></ThingName>
                    <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      <span>{!inside && what ? `${what} · ` : ''}{detail}</span>
                      <span className="[@container(min-width:34rem)]:hidden">{detail ? ' · ' : ''}{when}</span>
                      {spent !== null && <span className="[@container(min-width:42rem)]:hidden"> · {formatGBP(spent)} {spentLabel.toLowerCase()}</span>}
                    </span>
                    <PayingAccountBadge account={paidFrom(bill)} showMissing />
                  </span>
                </div>
              </th>
              <td className="hidden whitespace-nowrap py-3 pl-4 text-muted-foreground [@container(min-width:34rem)]:table-cell">{when}</td>
              <td className="whitespace-nowrap py-3 pl-2 text-right tabular-nums [@container(min-width:34rem)]:pl-4">{formatGBP(priceOn(bill, today))}</td>
              <td className="hidden whitespace-nowrap py-3 pl-6 text-right tabular-nums text-muted-foreground [@container(min-width:42rem)]:table-cell">{spent !== null ? formatGBP(spent) : '–'}</td>
              <td className="py-1 pl-1 text-right">{menu(bill)}</td>
            </tr>
          );
        })])}
      </tbody>
      {spentTotal !== null && (
        <tfoot className="hidden [@container(min-width:42rem)]:table-footer-group">
          <tr className="border-t-2 border-border font-bold">
            <th scope="row" className="py-3 pr-4 text-left">Total</th>
            <td className="hidden [@container(min-width:34rem)]:table-cell" />
            <td className="py-3 pl-4" />
            <td className="whitespace-nowrap py-3 pl-6 text-right tabular-nums">{formatGBP(spentTotal)}</td>
            <td />
          </tr>
        </tfoot>
      )}
    </table>
  );

  const nextUp = unpaid.slice(0, 2)
    .map(r => `${billTitle(r.bill)} ${r.status === 'late' ? 'late' : r.date ? dayLabel(r.date) : 'due'}`)
    .join(', ');

  return (
    <div className={STACK}>
      <PageHead subtitle={noBills ? `${month} ${today.slice(0, 4)}` : `${month} ${today.slice(0, 4)} · ${rows.length} ${rows.length === 1 ? 'bill' : 'bills'}`}>
        <Button className="h-11 max-sm:w-11 max-sm:px-0" aria-label="Add bill" disabled={busy} onClick={onOpenAddModal}>
          <Plus aria-hidden="true" />
          <span className="max-sm:hidden">Add bill</span>
        </Button>
      </PageHead>

      <div className="grid grid-cols-2 gap-4 lg:gap-6 [@container(min-width:56rem)]:grid-cols-4">
        <Tile label="Left to pay" ink="bg-chart-4" value={notReady ? '–' : formatGBP(totals.left)} detail={notReady ?? (nextUp || 'Nothing left this month')} onOpen={rows.length > 0 ? () => goTo(MONTH) : undefined} />
        <Tile
          label="Paid"
          ink="bg-positive"
          onOpen={rows.length > 0 ? () => goTo(MONTH) : undefined}
          value={notReady ? '–' : formatGBP(totals.paid)}
          detail={notReady ?? `${rows.length - unpaid.length} of ${rows.length} ${rows.length === 1 ? 'bill' : 'bills'}`}
        />
        <Tile
          label="Subscriptions"
          ink="bg-chart-2"
          to={pathForTab('subscriptions')}
          value={notReady ? '–' : formatGBP(subs.total)}
          detail={notReady ?? (subs.missed > 0 ? `in ${today.slice(0, 4)}, ${formatGBP(subs.missed)} not saved yet` : `in ${today.slice(0, 4)}`)}
        />
        <Tile
          label="Dearest month ahead"
          ink={dearest ? 'bg-chart-5' : undefined}
          onOpen={!noBills && anyAhead ? () => goTo(BILLS_AHEAD) : undefined}
          value={noBills || !anyAhead ? '–' : dearest ? monthName.format(new Date(dearest.year, dearest.month - 1, 1)) : 'Same every month'}
          detail={noBills ? 'Bills did not load'
            : !anyAhead ? 'No bills ahead'
            : dearest ? (
              <span className="font-bold [overflow-wrap:anywhere]">
                {formatGBP(dearest.total)}{dearest.extras[0] ? ` with ${dearest.extras[0].name}` : ''}
              </span>
            ) : `${formatGBP(months[0].total)} a month`}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 [@container(min-width:56rem)]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label={`Bills in ${month}`} className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6 [container-type:inline-size]')}>
          <div className="flex items-center justify-between gap-3">
            <h2 ref={monthHeading} id={MONTH} tabIndex={-1} className="text-base font-bold outline-none">{month}</h2>
            {!notReady && shownUnpaid.length > 0 && <span className="rounded-full bg-chart-4/10 px-2 py-1 text-xs font-bold text-chart-4">{shownUnpaid.length} left</span>}
          </div>
          {noBills ? (
            <p className="text-sm text-muted-foreground">Bills did not load.</p>
          ) : (
            <>
              {notReady && <p className="text-sm text-muted-foreground">{notReady}, so a bill your bank has paid may show as due.</p>}
              <AccountFilterBar buckets={accountFilters} total={rows.length + later.length} value={activeAccount} onChange={pickAccount} />
              {shownRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {recurrings.length === 0 ? 'No bills yet. Add one and it shows here.'
                    : activeAccount !== 'all' && shownLater.length > 0 ? 'No bills from this account this month — see Later below.'
                      : 'No bills due this month.'}
                </p>
              ) : (
                <table className="w-full table-fixed text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pr-4 font-normal">Bill</th>
                      <th scope="col" className="hidden w-24 whitespace-nowrap py-2 pl-4 font-normal [@container(min-width:44rem)]:table-cell">Date</th>
                      <th scope="col" className="w-24 whitespace-nowrap py-2 pl-2 text-right font-normal [@container(min-width:44rem)]:w-28 [@container(min-width:44rem)]:pl-4">Amount</th>
                      <th scope="col" className="hidden w-32 whitespace-nowrap py-2 pl-6 text-right font-normal [@container(min-width:54rem)]:table-cell">Spent so far</th>
                      <th scope="col" className="hidden w-36 whitespace-nowrap py-2 pl-6 font-normal [@container(min-width:44rem)]:table-cell">Status</th>
                      <th scope="col" className="w-12 py-2 pl-1 [@container(min-width:44rem)]:w-44 [@container(min-width:44rem)]:pl-4"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {byCompany(shownRows, row => billFace(row.bill).company).flatMap(({ company, rows: own }) => [own.length > 1 && (
                      <CompanyRow
                        key={`company-${own[0]!.bill.id}`} company={company} count={own.length}
                        amount={own.reduce((sum, row) => sum + Math.round(monthAmount(row) * 100), 0) / 100}
                        spent={sumSpent(own.map(row => row.bill))} spentWords="spent so far"
                      />
                    ), ...own.map(row => {
                      const { bill, date, status } = row;
                      const { what } = billFace(bill);
                      const inside = own.length > 1;
                      const canPay = (status === 'due' || status === 'late') && !row.noTick;
                      const day = date ? formatDayMonth(date) : '–';
                      const times = weeks.get(bill.id);
                      const account = paidFrom(bill);
                      const spent = spentOn(bill.id);
                      return (
                        <tr key={bill.id} className="border-t border-border">
                          <th scope="row" className="py-3 pr-4 text-left font-normal">
                            <div className="flex min-w-0 flex-col items-start gap-1">
                              <div className="flex w-full min-w-0 items-start gap-2 [@container(min-width:26rem)]:gap-3">
                                <BillMark bill={bill} inside={inside} />
                                <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                                  <ThingName thing={keyOf('bill', bill.id)} className="max-w-full font-bold"><span className="line-clamp-2 [overflow-wrap:anywhere]">{inside && what || company}</span></ThingName>
                                  <span className="line-clamp-2 max-w-full text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                    {!inside && what ? `${what} · ` : ''}{bill.category || 'Other'}{bill.provider && bill.provider !== company ? ` · ${bill.provider}` : ''}{times ? ` · ${times.paid} of ${times.paid + times.left} weeks paid` : bill.frequency === 'weekly' ? ' · weekly' : ''}
                                    {spent !== null && <span className="[@container(min-width:54rem)]:hidden"> · {formatGBP(spent)} spent so far</span>}
                                  </span>
                                  <PayingAccountBadge account={account} showMissing />
                                </span>
                              </div>
                              <span className="flex flex-wrap items-center gap-2 text-xs [@container(min-width:44rem)]:hidden">
                                {day}<StatusPill status={status} />
                              </span>
                              {canPay && <span className="[@container(min-width:44rem)]:hidden">{markPaid(bill)}</span>}
                            </div>
                          </th>
                          <td className="hidden whitespace-nowrap py-3 pl-4 [@container(min-width:44rem)]:table-cell">{day}</td>
                          <td className="whitespace-nowrap py-3 pl-2 text-right tabular-nums [@container(min-width:44rem)]:pl-4">{formatGBP(monthAmount(row))}</td>
                          <td className="hidden whitespace-nowrap py-3 pl-6 text-right tabular-nums text-muted-foreground [@container(min-width:54rem)]:table-cell">{spent !== null ? formatGBP(spent) : '–'}</td>
                          <td className="hidden py-3 pl-6 [@container(min-width:44rem)]:table-cell"><StatusPill status={status} /></td>
                          <td className="py-1 pl-1 text-right [@container(min-width:44rem)]:pl-4">
                            <span className="flex items-center justify-end gap-1">
                              {canPay && <span className="hidden [@container(min-width:44rem)]:inline">{markPaid(bill)}</span>}
                              {menu(bill, row)}
                            </span>
                          </td>
                        </tr>
                      );
                    })])}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border font-bold">
                      <th scope="row" className="py-3 pr-4 text-left">Total</th>
                      <td className="hidden [@container(min-width:44rem)]:table-cell" />
                      <td className="whitespace-nowrap py-3 pl-2 text-right tabular-nums [@container(min-width:44rem)]:pl-4">{formatGBP(shownTotal)}</td>
                      <td className="hidden whitespace-nowrap py-3 pl-6 text-right tabular-nums text-muted-foreground [@container(min-width:54rem)]:table-cell">{shownSpentTotal !== null ? formatGBP(shownSpentTotal) : '–'}</td>
                      <td className="hidden [@container(min-width:44rem)]:table-cell" />
                      <td />
                    </tr>
                  </tfoot>
                </table>
              )}
              {shownLater.length > 0 && (
                <details open={laterOpen} onToggle={e => setLaterOpen(e.currentTarget.open)}>
                  <summary className={SUMMARY}>Later ({shownLater.length})</summary>
                  {otherTable(
                    shownLater.map(({ bill, date }) => ({
                      bill,
                      when: date ? formatMonthYear(date) : 'No date set',
                      detail: HOW_OFTEN[bill.frequency],
                    })),
                    'Later bills',
                    'Next due',
                    'Spent so far',
                    laterSpentTotal,
                  )}
                </details>
              )}
              {usedTo.length > 0 && (
                <details>
                  <summary className={SUMMARY}>Used to pay ({usedTo.length})</summary>
                  {otherTable(
                    usedTo.map(bill => ({
                      bill,
                      when: lastPaid(bill) ? formatDate(lastPaid(bill)!) : '–',
                      detail: HOW_OFTEN[bill.frequency],
                    })),
                    'Bills you used to pay',
                    'Last paid',
                    'Spent in all',
                    usedToSpentTotal,
                  )}
                </details>
              )}
            </>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          {!noBills && recurrings.length > 0 && (
            <div className="flex min-w-0 flex-col gap-2">
              <MoneyCalendar today={today} only="bills" unavailable={notReady ?? (detectionUnavailable ? 'Bills and payments did not refresh' : null)} />
              {unplaced.length > 0 && (
                <p className="px-4 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  Not on the calendar: {unplaced.map(billTitle).join(', ')}. Check the amount and due date. A weekly bill also needs one payment marked paid.
                </p>
              )}
            </div>
          )}
          {(detectionUnavailable || candidates.length > 0) && (
            <RepeatSuggestions
              candidates={candidates}
              likeBill={likeBill}
              bills={recurrings}
              accountOf={candidate => payingAccountOf(accountsById, candidate.accountId) ?? payingAccountOf(accountsById, undefined, candidate.payments[candidate.payments.length - 1])}
              unavailable={detectionUnavailable}
              busy={busy}
              formatGBP={formatGBP}
              onAdd={onReviewCandidate}
              onAddStopped={onAddStoppedCandidate}
              onDismiss={onDismissCandidate}
              onLink={onLinkCandidate}
              onJoin={(candidate, other) => onReviewCandidate(joinCandidates([candidate, other]))}
            />
          )}
        </div>
      </div>

      {!noBills && anyAhead && <BillsMonths months={months} formatGBP={formatGBP} />}
    </div>
  );
}
