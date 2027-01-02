import { useMemo, useRef, useState } from 'react';
import { Plus } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { bankOf } from '@/lib/finance/bank-groups';
import { billFace, byCompany, type BillFace } from '@/lib/finance/bill-face';
import { latestCashback } from '@/lib/finance/cashback';
import { toISODate } from '@/lib/finance/dates';
import { auditSubscriptions } from '@/lib/finance/subscription-audit';
import { detectSubscriptionLifecycles, subscriptionPayments } from '@/lib/finance/subscription-lifecycle';
import { everySubscription, pastOf, type SubscriptionSpend } from '@/lib/finance/subscription-history';
import { KIND_LABEL, storageSize, type Kind } from '@/lib/finance/subscription-plans';
import { benefitsOf, sameJob, yearTotals, type Subscription } from '@/lib/finance/subscriptions';
import type { MockTransaction, RecurringBill } from '@/lib/finance/types';
import { formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { useSpendingLedger } from '../../useSpendingLedger';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { filesBehind, lastPayments } from '../accounts/accounts-model';
import { PageHead } from '../PageHead';
import { CARD, FIGURE, OpenRow, STACK } from '../ui';
import { AccountFilterBar, PayingAccountBadge } from './PayingAccount';
import { Overlaps, PriceRises, YoursToUse } from './SubscriptionExtras';
import { SubscriptionCheck } from './SubscriptionCheck';
import { AllTime, UsedToHave } from './SubscriptionHistory';
import { SubscriptionSheet } from './SubscriptionSheet';
import { dayText, priceText, sizeText } from './subscription-words';
import { accountBuckets, matchesAccountFilter, payingAccountOf } from './paying-account';

interface SubscriptionsPageProps {
  subs: readonly Subscription[];
  bills: readonly RecurringBill[];
  /** The bank payments of each bill, by its id. */
  paidByBill: ReadonlyMap<string, readonly MockTransaction[]>;
  busy: boolean;
  /** Why the figures cannot be trusted yet, if they cannot. */
  unavailable: string | null;
  onAdd: () => void;
  /** Saves one that was found, under the name shown. */
  onSaveFound: (sub: Subscription) => void;
  /** Saves one that was found, and stops the one it took over from. */
  onReplace: (sub: Subscription) => void;
  /** No longer paid: kept with those there used to be. */
  onStop: (sub: Subscription) => void;
  onPayAgain: (bill: RecurringBill) => void;
  onNamePast: (one: SubscriptionSpend) => void;
  onLeaveOutPast: (one: SubscriptionSpend) => void;
  /** Opens the bill card for one that was found, to say what it is. */
  onName: (sub: Subscription) => void;
  /** Not a subscription: never asked about again. */
  onLeaveOut: (sub: Subscription) => void;
  onEditBill: (bill: RecurringBill) => void;
  /** Resolves to whether it was saved. */
  onSaveBill: (bill: RecurringBill) => Promise<boolean>;
}

const HEADING = 'subscriptions-all';
const AND = new Intl.ListFormat('en-GB');
const yearlyOf = (subs: readonly Subscription[]) => subs.reduce((sum, sub) => sum + Math.round(sub.yearly * 100), 0) / 100;
const paidWith = (sub: Subscription) => sub.payments[0]?.merchant?.trim() || sub.payments[0]?.name.trim();

/** Why one is thought to be what it is called. */
const why = ({ found, plan, paidBack, payments, bill }: Subscription): string => {
  const last = payments[0]!;
  switch (found!.by) {
    case 'dismissed': return `You said no to this, but it was still being paid in ${formatMonthYear(last.date)}.`;
    case 'paid-back': return `${paidBack.people === 1 ? 'Someone' : `${paidBack.people} people`} paid you back for ${plan!.name} days later.`;
    case 'price': { const size = storageSize(bill, plan); return size ? `The price of ${sizeText(size)} of ${plan!.name}.` : `A price ${plan!.name} charges.`; }
    case 'new': {
      if (bill.frequency === 'annually') return `Paid in ${formatMonthYear(last.date)}. This usually comes once a year.`;
      return payments.some(row => row.date !== last.date) ? 'The same price twice, a month apart.' : 'Paid once so far. This is usually monthly.';
    }
    default: return payments.length > 1 ? `Paid ${payments.length} times since ${formatMonthYear(payments[payments.length - 1]!.date)}.` : 'Never saved.';
  }
};

export default function SubscriptionsPage({
  subs, bills, paidByBill, busy, unavailable, onAdd, onSaveFound, onReplace, onStop, onPayAgain, onNamePast, onLeaveOutPast, onName, onLeaveOut, onEditBill, onSaveBill,
}: SubscriptionsPageProps) {
  const { bankAccounts, mockTransactions, transferExcludedIds } = useFinanceData();
  const { ledger } = useSpendingLedger();
  const today = toISODate(new Date());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [pickedAccount, setPickedAccount] = useState('all');
  const foundHeading = useRef<HTMLHeadingElement>(null);

  const totals = yearTotals(subs);
  const found = subs.filter(sub => sub.found);
  // One that settles two at once comes first.
  const asked = found.find(sub => sub.replaces) ?? found[0];
  const edited = subs.find(sub => sub.id === editing && !sub.found);

  const radar = useMemo(() => {
    const all = detectSubscriptionLifecycles(subscriptionPayments(ledger), today).subscriptions;
    return { all, rises: new Map(auditSubscriptions(all, today).priceRises.map(rise => [rise.id, rise])) };
  }, [ledger, today]);
  const every = useMemo(() => everySubscription({ bills, paidByBill, ledger, today }, subs, radar.all), [bills, paidByBill, ledger, today, subs, radar]);
  const cashback = useMemo(() => {
    const last = latestCashback(mockTransactions, { accounts: bankAccounts, excludedIds: transferExcludedIds }, today);
    const account = last && bankAccounts.find(one => one.id === last.accountId);
    return last ? { name: account?.issuer ? bankOf(account.issuer).name : account?.name ?? 'Bank', date: last.date, amount: last.amount } : undefined;
  }, [mockTransactions, bankAccounts, transferExcludedIds, today]);

  const behind = useMemo(() => filesBehind(bankAccounts, lastPayments(mockTransactions, today), today), [bankAccounts, mockTransactions, today]);

  const accountsById = useMemo(() => new Map(bankAccounts.map(one => [one.id, one])), [bankAccounts]);
  const payingAccount = (sub: Subscription) => payingAccountOf(accountsById, sub.bill.linkedAccountId, sub.payments[0]);
  const account = (sub: Subscription) => payingAccount(sub)?.name;
  const subBuckets = useMemo(() => accountBuckets(subs, sub => payingAccountOf(accountsById, sub.bill.linkedAccountId, sub.payments[0])), [subs, accountsById]);
  const activeAccount = pickedAccount === 'all' || subBuckets.some(b => b.id === pickedAccount) ? pickedAccount : 'all';
  const shownSubs = useMemo(
    () => (activeAccount === 'all' ? subs : subs.filter(sub => matchesAccountFilter(payingAccountOf(accountsById, sub.bill.linkedAccountId, sub.payments[0]), activeAccount))),
    [subs, activeAccount, accountsById],
  );
  const shownYearly = yearlyOf(shownSubs);
  /** Dearest first, a company by all it takes. */
  const companies = useMemo(() => byCompany(shownSubs.map(sub => ({ sub, ...billFace({ ...sub.bill, name: sub.name }) })), row => row.company)
    .map(group => ({ ...group, yearly: yearlyOf(group.rows.map(row => row.sub)) }))
    .sort((a, b) => b.yearly - a.yearly), [shownSubs]);
  const facts = (sub: Subscription): [string, string][] => {
    const [bank, size, last] = [paidWith(sub), sub.plan?.storage ? storageSize(sub.bill, sub.plan) : undefined, sub.payments[0]];
    const same = (Object.keys(KIND_LABEL) as Kind[]).flatMap(kind => {
      const jobs = sameJob(subs, kind);
      return jobs.some(job => job.sub === sub) ? jobs.filter(job => job.sub !== sub).map(job => job.name) : [];
    });
    const gives = [...(size ? [sizeText(size)] : []), ...benefitsOf(sub).map(one => (one.count ? `${one.count} ${one.name} a year` : one.name))];
    return ([
      ['Paid from', account(sub)],
      ['Bank calls it', bank && bank.toLowerCase() !== sub.name.toLowerCase() ? bank : undefined],
      sub.next && !sub.usual?.skips ? ['Next', dayText(sub.next, today)] : ['Last paid', last && dayText(last.date, today)],
      ['Gives you', gives.join(', ')],
      ['Does the same', same.join(', ')],
      ['Paid back', sub.paidBack.total > 0 ? `${formatGBP(sub.paidBack.total)}, by ${sub.paidBack.people === 1 ? 'one person' : `${sub.paidBack.people} people`}` : undefined],
    ] as [string, string | undefined][]).filter((fact): fact is [string, string] => !!fact[1]);
  };

  /** The question changes once it is answered, and its buttons with it. */
  const answer = (act: (sub: Subscription) => void) => {
    if (busy || !asked) return;
    act(asked);
    foundHeading.current?.focus({ preventScroll: true });
  };
  const subRow = ({ sub, company, what }: { sub: Subscription } & BillFace, inside = false) => (
    <OpenRow key={sub.id} open={open.has(sub.id)} onToggle={() => setOpen(was => { const next = new Set(was); if (!next.delete(sub.id)) next.add(sub.id); return next; })} face={(
      <span className="flex items-center gap-3 text-sm">
        {!inside && <MerchantAvatar merchant={company} />}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <b className="line-clamp-2 [overflow-wrap:anywhere]">{inside && what || company}</b>
          <span className="text-muted-foreground [overflow-wrap:anywhere]">{!inside && what ? `${what} · ` : ''}{priceText(sub, today)}</span>
          <PayingAccountBadge account={payingAccount(sub)} showMissing />
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <b className={cn('tabular-nums', sub.free && 'text-positive')}>{sub.free ? 'Free' : formatGBP(sub.yearly)}</b>
          {sub.found && <span className="flex items-center gap-1 text-xs text-muted-foreground"><span aria-hidden="true" className="size-2 rounded-full bg-chart-4" />found</span>}
        </span>
      </span>
    )}>
      <div className="flex flex-col gap-2 text-sm">
        <dl className="flex flex-col gap-2">
          {facts(sub).map(([term, fact]) => (
            <div key={term} className="flex justify-between gap-3"><dt className="shrink-0 text-muted-foreground">{term}</dt><dd className="min-w-0 text-right [overflow-wrap:anywhere]">{fact}</dd></div>
          ))}
        </dl>
        {!sub.found && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-11 bg-card" disabled={busy} aria-label={`Edit ${sub.name}`} onClick={() => setEditing(sub.id)}>Edit</Button>
            <Button type="button" variant="outline" className="h-11 bg-card" disabled={busy} aria-label={`I stopped ${sub.name}`} onClick={() => { onStop(sub); document.getElementById(HEADING)?.focus({ preventScroll: true }); }}>I stopped it</Button>
          </div>
        )}
      </div>
    </OpenRow>
  );
  const choice = 'h-auto min-h-11 whitespace-normal bg-card aria-disabled:opacity-50';
  const head = (
    <PageHead subtitle={null}>
      <Button className="h-11 max-sm:w-11 max-sm:px-0" aria-label="Add subscription" disabled={busy} onClick={onAdd}>
        <Plus aria-hidden="true" /><span className="max-sm:hidden">Add</span>
      </Button>
    </PageHead>
  );

  if (unavailable) return <div className={STACK}>{head}<p className={cn(CARD, 'p-4 text-sm text-muted-foreground sm:p-6')}>{unavailable}, so subscriptions cannot be worked out.</p></div>;
  if (subs.length === 0 && every.length === 0) return <div className={STACK}>{head}<p className={cn(CARD, 'p-4 text-sm text-muted-foreground sm:p-6')}>No subscriptions yet. Add one, or they show here once your bank has sent a few months of payments.</p></div>;

  return (
    <div className={STACK}>
      {head}
      <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 [@container(min-width:56rem)]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <section aria-label="This year" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
            <div>
              <p className={cn(FIGURE, 'font-mono text-3xl')}>{formatWholeGBP(totals.total)}</p>
              <p className="text-sm text-muted-foreground">in {today.slice(0, 4)}, about {formatWholeGBP(totals.monthly)} a month</p>
            </div>
            {totals.total > 0 && (
              <span aria-hidden="true" className="flex h-4 gap-1">
                {totals.known > 0 && <span className="ticks min-w-2 bg-chart-1" style={{ flex: `${totals.known} 0 0` }} />}
                {totals.missed > 0 && <span className="ticks min-w-2 bg-chart-4" style={{ flex: `${totals.missed} 0 0` }} />}
              </span>
            )}
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {([['bg-chart-1', totals.known, totals.knownShare, 'Finance knows'], ['bg-chart-4', totals.missed, totals.missedShare, 'not saved yet']] as const).filter(([, part]) => part > 0).map(([tone, part, share, label]) => (
                <li key={label} className="flex items-center gap-2"><span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', tone)} /><span><b className="tabular-nums text-foreground">{formatWholeGBP(part)}</b> {share}% {label}</span></li>
              ))}
            </ul>
          </section>

          <section aria-label="Found hiding" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 ref={foundHeading} tabIndex={-1} className="text-base font-bold outline-none">Found hiding</h2>
              <span aria-live="polite" className={cn('text-sm', asked ? 'text-muted-foreground' : 'font-medium text-positive')}>{asked ? `${found.length} to check` : 'All sorted'}</span>
            </div>
            {asked && (
              <div className="flex min-w-0 flex-col gap-4 rounded-xl bg-well p-4 text-sm">
                <div className="flex min-w-0 items-start gap-3">
                  <MerchantAvatar merchant={paidWith(asked)} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <b className="[overflow-wrap:anywhere]">{paidWith(asked)}</b>
                    <span className="[overflow-wrap:anywhere]">{priceText(asked, today)}, last on {dayText(asked.payments[0]!.date, today)}{account(asked) ? `, from ${account(asked)}` : ''}</span>
                    <span className="text-muted-foreground [overflow-wrap:anywhere]">{why(asked)}</span>
                    {asked.replaces && <span className="[overflow-wrap:anywhere]"><b>Did {asked.name} replace {asked.replaces.plan.name}?</b> You last paid {asked.replaces.plan.name} on {dayText(asked.replaces.payments[0]!.date, today)}.</span>}
                  </div>
                </div>
                {/* A held Enter presses again and again, and would answer the next one unseen. */}
                <div className="flex flex-wrap gap-2" onKeyDown={event => { if (event.repeat) event.preventDefault(); }}>
                  {asked.replaces ? (
                    <>
                      <Button type="button" className="h-auto min-h-11 whitespace-normal aria-disabled:opacity-50" aria-disabled={busy} onClick={() => answer(onReplace)}>Yes, it did</Button>
                      <Button type="button" variant="outline" className={choice} aria-disabled={busy} onClick={() => answer(onSaveFound)}>No, I have both</Button>
                      <Button type="button" variant="outline" className={choice} aria-disabled={busy} onClick={() => answer(onLeaveOut)}>Not a subscription</Button>
                    </>
                  ) : asked.found!.by === 'dismissed' ? (
                    <>
                      <Button type="button" className="h-11 aria-disabled:opacity-50" aria-disabled={busy} onClick={() => answer(onSaveFound)}>Save it</Button>
                      <Button type="button" variant="outline" className={choice} aria-disabled={busy} onClick={() => answer(onStop)}>I stopped it</Button>
                      <Button type="button" variant="outline" className={choice} aria-disabled={busy} onClick={() => answer(onLeaveOut)}>Leave it out</Button>
                    </>
                  ) : (
                    <>
                      <Button type="button" className="h-auto min-h-11 whitespace-normal aria-disabled:opacity-50" aria-disabled={busy} onClick={() => answer(onSaveFound)}>{asked.plan ? asked.name : 'Save it'}</Button>
                      {asked.plan && <Button type="button" variant="outline" className={choice} aria-disabled={busy} onClick={() => { if (!busy) onName(asked); }}>Something else</Button>}
                      {asked.found!.by !== 'new' && <Button type="button" variant="outline" className={choice} aria-disabled={busy} onClick={() => answer(onStop)}>I stopped it</Button>}
                      <Button type="button" variant="outline" className={choice} aria-disabled={busy} onClick={() => answer(onLeaveOut)}>Not a subscription</Button>
                    </>
                  )}
                </div>
              </div>
            )}
            {behind.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {AND.format(behind.map((bank, i) => `${bank.name} ${i ? '' : 'payments stop '}on ${dayText(bank.on, today)}`))}. Add a newer file to check since then.
              </p>
            )}
          </section>

          <section aria-label="Everything you pay for" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={HEADING} tabIndex={-1} className="text-base font-bold outline-none">Everything you pay for</h2>
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {activeAccount === 'all' ? `in ${today.slice(0, 4)}` : `${formatWholeGBP(shownYearly)} in ${today.slice(0, 4)}`}
              </span>
            </div>
            <AccountFilterBar buckets={subBuckets} total={subs.length} value={activeAccount} onChange={setPickedAccount} />
            <SubscriptionCheck subscriptions={radar.all} rises={radar.rises} today={today} formatGBP={formatGBP} headingId={HEADING} />
            <ul>
              {companies.map(({ company, rows, yearly }) => (rows.length > 1 ? (
                <li key={rows[0]!.sub.id} className="border-t border-border first:border-t-0">
                  {/* Room on the right for the arrow its rows have, so the amounts stay in one column. */}
                  <div className="flex min-h-14 items-center gap-3 pr-7 pt-3 text-sm">
                    <MerchantAvatar merchant={company} />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <b className="line-clamp-2 [overflow-wrap:anywhere]">{company}</b>
                      <span className="text-muted-foreground">{rows.length} subscriptions</span>
                    </span>
                    <b className="shrink-0 tabular-nums">{formatGBP(yearly)}</b>
                  </div>
                  <ul className="pl-4">{rows.map(row => subRow(row, true))}</ul>
                </li>
              ) : subRow(rows[0]!)))}
            </ul>
          </section>

          <UsedToHave past={pastOf(every)} today={today} busy={busy} onAgain={one => onPayAgain(one.bill!)} onName={onNamePast} onLeaveOut={onLeaveOutPast} />
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <AllTime every={every} today={today} />
          <PriceRises subs={subs} today={today} />
          <Overlaps subs={subs} ledger={ledger} today={today} onEdit={sub => setEditing(sub.id)} />
          <YoursToUse
            subs={subs} cashback={cashback} today={today} busy={busy} onEdit={sub => setEditing(sub.id)}
            onTickets={(sub, tickets) => { void onSaveBill({ ...sub.bill, plan: { ...sub.bill.plan, id: sub.bill.plan?.id ?? sub.plan?.id, tickets } }); }}
          />
        </div>
      </div>

      {edited && (
        <SubscriptionSheet
          key={edited.id} sub={edited} today={today} busy={busy}
          onSave={bill => { void onSaveBill(bill).then(saved => { if (saved) setEditing(null); }); }}
          onEditBill={() => { setEditing(null); onEditBill(edited.bill); }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
