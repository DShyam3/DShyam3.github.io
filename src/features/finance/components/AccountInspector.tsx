import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { paidIn } from '@/lib/finance/account-paid-in';
import { formatIsoMonthYear, summarizeAccountSpend, type AccountSpendSummary } from '@/lib/finance/account-spend';
import { accountWorth, bankOf } from '@/lib/finance/bank-groups';
import { isPensionAccount } from '@/lib/finance/net-worth';
import { accountPayInStatus } from '@/lib/finance/pay-in-waiver';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import type { BankAccount, MockTransaction } from '../finance-types';
import { useFinanceData } from '../FinanceDataContext';
import { limitUse, Onward, RenewLine } from '../next/accounts/BankList';
import { compact, FEED_WORDS, feedOf, kindOf, lastPaymentDay, owedWord, plural, pounds, upkeepOf, type BankLink, type LastPayment } from '../next/accounts/accounts-model';
import { FOCUS, PRESS, ShareBar, ThingLink } from '../next/links/pieces';
import { useThings } from '../next/links/context';
import { PaymentRow } from '../next/links/ThingCard';
import { keyOf, type ThingKey } from '../next/links/things';
import { FIGURE, OpenRow, ROW } from '../next/ui';
import { pathForTab } from '../surfaces';
import { useSpendingLedger } from '../useSpendingLedger';
import { formatGBP, formatWholeGBP } from '../utils/calculations';
import { BankLogo } from './BankLogo';

/** Columns side by side: as many as keep an amount readable on a phone. */
const WINDOW = 6;
/** Payments listed before the rest fold into one line. */
const LISTED = 5;
/** Bills shown beside an account. */
const BILLS = 6;

const inAccount = (tx: MockTransaction, id: string) => (tx.bankAccountId || tx.accountId) === id;

interface AccountInspectorProps {
  /** The open account, or undefined for a shut card. */
  account: BankAccount | undefined;
  link: BankLink | undefined;
  /** False until the bank connections have been read. */
  linksKnown: boolean;
  /** Its balance follows payments since it was typed. */
  followed: boolean;
  last: LastPayment | undefined;
  /** False when the payments did not load. */
  lastKnown: boolean;
  /** False when what accounts hold in shares did not load. */
  sharesKnown: boolean;
  /** The newest payment each bank has from a file. */
  files: ReadonlyMap<string, string>;
  onRenew: (connectionId: string) => void;
  renewing: boolean;
  saving: boolean;
  /** Where focus goes on closing when the row that opened the card has gone, as closing the account moves it. */
  focusIfGone: () => HTMLElement | null;
  onClose: () => void;
  onEdit: (account: BankAccount) => void;
  onToggleClosed: (account: BankAccount) => void;
  onDelete: (id: string) => void;
}

/** One account's card: to the penny, with its months, its years and what it goes with. */
export function AccountInspector({ account, focusIfGone, onClose, ...rest }: AccountInspectorProps) {
  return (
    <Sheet open={account !== undefined} onOpenChange={open => { if (!open) onClose(); }}>
      <PillCardContent
        aria-describedby={undefined}
        className="sm:max-w-xl"
        onCloseAutoFocus={() => requestAnimationFrame(() => { if (document.activeElement === document.body) focusIfGone()?.focus({ preventScroll: true }); })}
      >
        {account && <AccountBody key={account.id} account={account} {...rest} />}
      </PillCardContent>
    </Sheet>
  );
}

function AccountBody({ account, link, linksKnown, followed, last, lastKnown, sharesKnown, files, onRenew, renewing, saving, onEdit, onToggleClosed, onDelete }: Omit<AccountInspectorProps, 'account' | 'focusIfGone' | 'onClose'> & { account: BankAccount }) {
  const { mockTransactions, recurrings, investmentHoldings, transferExcludedIds, unloaded } = useFinanceData();
  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const { id, type } = account;
  // Money goes into these and is spent from the others, so that is what their months count.
  const saves = type === 'savings' || type === 'investment';
  const all = useMemo(() => mockTransactions.filter(tx => inAccount(tx, id)), [mockTransactions, id]);
  const rows = useMemo(
    () => (saves ? paidIn(mockTransactions, id, transferExcludedIds) : ledger.filter(tx => inAccount(tx, id))),
    [saves, mockTransactions, id, transferExcludedIds, ledger],
  );
  const summary = useMemo(
    () => summarizeAccountSpend(rows, { openedOn: account.openedOn, allAccountTransactions: all }),
    [rows, account.openedOn, all],
  );
  const { held, owed, shares } = accountWorth(account, investmentHoldings);
  const use = limitUse(account);
  const bills = recurrings.filter(b => (b.status ?? 'active') === 'active');
  const repaidBy = bills.filter(b => b.paysAccountId === id);
  const leaving = bills.filter(b => b.linkedAccountId === id).sort((a, b) => b.amount - a.amount);
  const linked: [string, ThingKey[]][] = [
    ['Paid off by', [...new Set(repaidBy.flatMap(b => [keyOf('bill', b.id), ...(b.linkedAccountId ? [keyOf('account', b.linkedAccountId)] : [])]))]],
    ['Bills from here', leaving.slice(0, BILLS).map(b => keyOf('bill', b.id))],
  ];
  const { tenure } = summary;
  const issuer = account.issuer.trim();

  const feed = feedOf(account, link, followed, last);
  const updated = account.closedOn || !(id.startsWith('tl_') ? linksKnown : lastKnown) ? null
    : feed === 'linked' ? 'By your bank'
      : feed === 'stopped' ? <span className="text-chart-4">{link?.endsAt ? `Not since ${formatDayMonth(link.endsAt)}` : FEED_WORDS.stopped}</span>
        : FEED_WORDS[feed];
  const today = toISODate(new Date());
  const { due, nextFile } = updated ? upkeepOf({ account, shares: sharesKnown ? shares : null }, feed, last, files, today) : {};
  const payIn = unloaded.includes('transactions') ? null : accountPayInStatus(account, mockTransactions, today);

  const facts: [string, ReactNode][] = [
    ['Updated', updated],
    ['File to add', due === 'file' && last?.fileOn && <span className="text-chart-4">Payments after {lastPaymentDay({ on: last.fileOn }, today)}</span>],
    ['Next file', nextFile && lastPaymentDay({ on: nextFile }, today)],
    ['Balance to update', due === 'balance' && <span className="text-chart-4">Type today’s</span>],
    ['Balance typed', (feed === 'hand' || feed === 'file') && account.balanceTypedOn && lastPaymentDay({ on: account.balanceTypedOn }, today)],
    ['Last payment', last && lastPaymentDay(last, today)],
    ['Sort code', account.sortCode?.replace(/(\d{2})(\d{2})(\d{2})/, '$1-$2-$3')],
    [type === 'credit' ? 'Card' : 'Account', account.accountNumberLast4 && `••${account.accountNumberLast4}`],
    ['Interest', account.interestRate != null && `${account.interestRate}% AER`],
    ['Monthly pay-in', payIn && (
      payIn.met
        ? `${formatGBP(payIn.paidIn)} paid in this month${payIn.monthlyFee ? ` · ${formatGBP(payIn.monthlyFee)} fee avoided` : ' · target met'}`
        : `${formatGBP(payIn.paidIn)} of ${formatGBP(payIn.target)} this month${payIn.monthlyFee ? ` (to avoid ${formatGBP(payIn.monthlyFee)} fee)` : ''}`
    )],
    ['Last statement', type === 'credit' && (account.statementBalance != null || account.statementDueDate) && [
      account.statementBalance != null && formatGBP(account.statementBalance),
      account.statementDueDate && `due ${formatDayMonth(account.statementDueDate, { withYear: account.statementDueDate.slice(0, 4) !== toISODate(new Date()).slice(0, 4) })}`,
    ].filter(Boolean).join(', ')],
    ['Statement date', type === 'credit' && account.statementDate && formatDayMonth(account.statementDate, { withYear: account.statementDate.slice(0, 4) !== toISODate(new Date()).slice(0, 4) })],
    ['Pending', type === 'credit' && account.pendingBalance != null && account.pendingBalance > 0 && formatGBP(account.pendingBalance)],
    ['Limit', type === 'credit' && !use && 'Not known'],
    ['Shares', shares > 0 && formatGBP(shares)],
    ['Cash', shares > 0 && formatGBP(account.balance)],
    ['Yearly fee', account.annualFee > 0 && formatGBP(account.annualFee)],
    [tenure?.source === 'opened' ? 'Opened' : 'First payment', tenure && `${formatIsoMonthYear(tenure.since)}, ${tenure.label}`],
    ['Closed', account.closedOn && formatDayMonth(account.closedOn, { withYear: true })],
    ['Used for', account.useCase],
  ];
  const pages: [string, string][] = [
    ...(leaving.length > BILLS ? [[pathForTab('recurrings'), 'All bills'] as [string, string]] : []),
    ...(type === 'investment' ? [[pathForTab('investments'), 'What it holds'] as [string, string]] : []),
    ...(isPensionAccount(account) ? [[pathForTab('retirement'), 'When you can take it'] as [string, string]] : []),
    ...(all.length ? [[`${pathForTab('transactions')}?${new URLSearchParams({ account: id, from: '', to: '' })}`, `All ${plural(all.length, 'payment')}`] as [string, string]] : []),
  ];

  return (
    // One box, so the room for the close button falls on the first line only.
    <div className="flex min-w-0 flex-col gap-4 !pr-0">
      <div className="flex min-w-0 items-center gap-3 pr-10">
        <BankLogo name={issuer || account.name} className="size-12 text-base" />
        <div className="min-w-0">
          <SheetTitle className="font-mono text-base font-bold [overflow-wrap:anywhere]">{account.name}</SheetTitle>
          <p className="text-xs text-muted-foreground">{[issuer && bankOf(issuer).name, kindOf(account)].filter(Boolean).join(' · ')}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-baseline gap-x-3">
          {(held > 0 || owed === 0) && <span className={cn(FIGURE, 'text-3xl')}>{formatGBP(held)}</span>}
          {owed > 0 && <span className="whitespace-nowrap text-destructive"><span className={cn(FIGURE, held > 0 ? 'text-base' : 'text-3xl')}>{formatGBP(owed)}</span> <span className="text-sm">{owedWord(type)}</span></span>}
        </p>
        {followed && (
          <p className="text-xs text-muted-foreground">
            Follows your payments since {formatDayMonth(account.balanceTypedOn)}. {account.interestRate == null ? 'Add its interest rate to include interest.' : 'Interest is estimated.'}
          </p>
        )}
        {use && (
          <>
            <ShareBar value={use.owed} of={use.limit} over={use.percent > 100} thin />
            <p className="text-xs tabular-nums text-muted-foreground">{use.percent}% of the {formatWholeGBP(use.limit)} limit</p>
          </>
        )}
        {link && link.state !== 'ok' && !account.closedOn && <div className="rounded-xl bg-well p-3"><RenewLine link={link} bank={bankOf(issuer || account.name).name} onRenew={onRenew} busy={renewing} /></div>}
      </div>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-x-4 gap-y-4 text-sm">
        {facts.map(([name, value]) => value && (
          <div key={name} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className="tabular-nums [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>

      {unloaded.includes('transactions') && rows.length === 0
        ? <p className="text-sm text-muted-foreground">Your payments did not load.</p>
        : <Months summary={summary} rows={rows} saves={saves} />}
      {exclusionsUnreliable && <p className="text-xs text-destructive">Transfers did not load, so moves between your own accounts may be counted here.</p>}

      {linked.map(([title, things]) => things.length > 0 && (
        <section key={title} aria-label={title} className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">{title}</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2">
            {things.map(thing => <ThingLink key={thing} thing={thing} />)}
          </div>
        </section>
      ))}
      {pages.length > 0 && (
        <ul className="divide-y divide-border rounded-xl bg-well px-3">
          {pages.map(([to, label]) => <li key={to}><Link to={to} className={cn(ROW, 'text-sm')}><span className="flex-1">{label}</span><Onward /></Link></li>)}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => onEdit(account)}>Edit</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => onToggleClosed(account)}>{account.closedOn ? 'Reopen account' : 'Close account'}</Button>
        <Button type="button" variant="ghost" className="text-destructive" onClick={() => onDelete(id)}>Delete</Button>
      </div>
    </div>
  );
}

/** Six months as columns with their amounts on them, the payments behind the one pressed, and every year under them. */
function Months({ summary, rows, saves }: { summary: AccountSpendSummary; rows: readonly MockTransaction[]; saves: boolean }) {
  const { monthly, yearly, peakMonth } = summary;
  // Counted back from the newest month, so payments that arrive while the card is open do not move it.
  const [back, setBack] = useState(0);
  const [picked, setPicked] = useState<string>();
  if (monthly.length === 0) {
    return <p className="text-sm text-muted-foreground">{saves ? 'Nothing has come in from outside your own accounts.' : 'Nothing spent from here yet.'}</p>;
  }
  const end = Math.max(Math.min(WINDOW, monthly.length), monthly.length - back);
  const shown = monthly.slice(Math.max(0, end - WINDOW), end);
  const on = shown.find(m => m.key === picked) ?? [...shown].reverse().find(m => m.txCount > 0) ?? shown[shown.length - 1]!;
  const top = Math.max(...shown.map(m => m.spend), 1);
  const most = Math.max(...yearly.map(y => y.spend), 1);
  const show = (to: number) => { setBack(monthly.length - Math.min(monthly.length, Math.max(WINDOW, to))); setPicked(undefined); };
  const from = shown[0]!;
  const to = shown[shown.length - 1]!;
  const payments = rows
    .filter(tx => tx.amount > 0 && tx.date.startsWith(on.key))
    .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date));

  return (
    <>
      <section aria-label={saves ? 'Paid in each month' : 'Spent each month'} className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold">{saves ? 'Paid in' : 'Spent'} each month</h3>
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {from.key === to.key ? from.label : `${from.key.slice(0, 4) === to.key.slice(0, 4) ? from.label.slice(0, 3) : from.label} to ${to.label}`}{saves && ', your own transfers left out'}
            </p>
          </div>
          {monthly.length > WINDOW && (
            <span className="-mr-3 flex shrink-0">
              {([[-WINDOW, 'Earlier months', ChevronLeft, end > WINDOW], [WINDOW, 'Later months', ChevronRight, end < monthly.length]] as const).map(([by, label, Icon, can]) => (
                <button key={label} type="button" aria-label={label} aria-disabled={!can} onClick={() => { if (can) show(end + by); }} className={cn('grid size-11 place-items-center rounded-full', PRESS, !can && 'opacity-30')}>
                  <Icon className="size-4" aria-hidden="true" />
                </button>
              ))}
            </span>
          )}
        </div>
        <div role="group" aria-label="Pick a month" className="flex h-40 gap-1">
          {shown.map(m => (
            <button
              key={m.key} type="button" aria-pressed={m === on} aria-label={`${m.label}: ${formatGBP(m.spend)}`} onClick={() => setPicked(m.key)}
              className={cn('group flex h-full !min-w-0 max-w-20 flex-1 flex-col items-center justify-end gap-1 rounded-lg text-xs tabular-nums', FOCUS, m === on ? 'font-bold' : 'text-muted-foreground')}
            >
              <span className="whitespace-nowrap tracking-tight">{compact(m.spend)}</span>
              <span
                className={cn('w-full rounded-t-lg rounded-b transition-colors duration-150', m === on ? 'bg-chart-2' : 'bg-input [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted-foreground/50')}
                style={{ height: `${Math.max(2, (m.spend / top) * 72)}%` }}
              />
              <span>{m.label.slice(0, 3)}</span>
            </button>
          ))}
        </div>
        <MonthPayments key={on.key} rows={payments} month={on.label} />
      </section>

      <section aria-label="By year" className="flex flex-col gap-1">
        <h3 className="text-sm font-bold">By year</h3>
        <ul className="-mx-2">
          {yearly.map(y => (
            <li key={y.year}>
              <button
                type="button"
                aria-label={`${y.year}: ${formatGBP(y.spend)}. Show its months`}
                onClick={() => show(monthly.reduce((last, m, i) => (m.key.startsWith(`${y.year}-`) ? i + 1 : last), 0))}
                className={cn('grid min-h-11 w-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 text-sm tabular-nums', PRESS)}
              >
                {y.year}<ShareBar value={y.spend} of={most} thin /><b>{pounds(y.spend)}</b>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs tabular-nums text-muted-foreground">
          {pounds(summary.allTimeSpend)} in all, {pounds(summary.avgMonthlySpend)} a month on average{peakMonth && monthly.length > 1 && `, the most in ${peakMonth.label} (${pounds(peakMonth.spend)})`}
        </p>
      </section>
    </>
  );
}

const pence = (amount: number) => Math.round(amount * 100);

function MonthPayments({ rows, month }: { rows: readonly MockTransaction[]; month: string }) {
  const { links } = useThings();
  const [all, setAll] = useState(false);
  if (rows.length === 0) return <p className="py-2 text-xs text-muted-foreground">Nothing in {month}.</p>;
  // A fold of one would only hide what fits in its place.
  const folded = rows.length <= LISTED + 1 ? [] : rows.slice(LISTED);
  const list = (some: readonly MockTransaction[]) => some.map(tx => <li key={tx.id}><PaymentRow id={tx.id} /></li>);
  // A row shows what was paid. The month counts what is left of it after a refund.
  const paidBack = rows.reduce((sum, tx) => sum + pence(Math.abs(links().payment(tx.id)?.amount ?? tx.amount)) - pence(tx.amount), 0);
  return (
    <>
      <ul>
        {list(folded.length ? rows.slice(0, LISTED) : rows)}
        {folded.length > 0 && (
          <OpenRow
            open={all}
            onToggle={() => setAll(open => !open)}
            face={<span className="flex justify-between gap-3 text-sm text-muted-foreground">{plural(folded.length, 'smaller payment')}<span className="tabular-nums">{formatGBP(folded.reduce((sum, tx) => sum + pence(tx.amount), 0) / 100)}</span></span>}
          >
            <ul className="px-2">{list(folded)}</ul>
          </OpenRow>
        )}
      </ul>
      {paidBack > 0 && <p className="text-xs tabular-nums text-muted-foreground">{formatGBP(paidBack / 100)} of these came back, so the month counts that much less.</p>}
    </>
  );
}
