import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useShown } from '@/hooks/useChoice';
import { canonicalMerchantName, isUncategorisedTransaction } from '@/lib/finance';
import { categoryName } from '@/lib/finance/budget-carry';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { PAYMENT_DELETE_NOTE } from '../../payment-undo';
import type { MockTransaction } from '../../finance-types';
import { pathForTab } from '../../surfaces';
import { usePaymentBank } from '../../usePaymentBank';
import { useReviewShortcuts } from '../../useReviewShortcuts';
import { useSpendingLedger } from '../../useSpendingLedger';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { FOCUS, ThingName } from '../links/pieces';
import { dayKey, keyOf } from '../links/things';
import { useSaveRows } from '../links/useThingExport';
import { CARD } from '../ui';
import {
  countedAs, filterPayments, monthRange, needsCategory, paymentDays, paymentRows, wholeMonth, wholeYear,
  type PaymentFilter, type PaymentKind, type PaymentSort,
} from './activity-model';
import { justThis } from './spending-model';
import { usePaymentEditor } from './usePaymentEditor';

/** List width, in px, for a table rather than a card a day. */
const TABLE = 560;
/* Rows drawn at once. Drawing the whole ledger made everything opened over it
   slow; filters, search and the keys still run over every matching row. */
const PAGE = 50;
const ALL = 'all';
const pill = 'inline-flex max-w-full items-center rounded-full px-2 py-1 text-xs font-bold';

export const KINDS: readonly { value: PaymentKind; label: string }[] = [
  { value: 'all', label: 'All payments' },
  { value: 'out', label: 'Money out' },
  { value: 'in', label: 'Money in' },
  { value: 'own', label: 'Own money moved' },
  { value: 'no-category', label: 'No category' },
];
export const SORTS: readonly { value: PaymentSort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest first' },
  { value: 'smallest', label: 'Smallest first' },
];

const weekdayAndDay = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
const longDay = (iso: string, withMonth: boolean) =>
  new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', ...(withMonth && { month: 'long', year: 'numeric' }) });
const monthTitle = (month: string) => new Date(`${month}-01T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** The payments behind Spending's figures: found, filed, picked and opened. */
export function PaymentList({ transactions, filter, start, months, guesses, possibleTransfers, onChange }: {
  /** Already narrowed to the search, the account and the kind. */
  transactions: readonly MockTransaction[];
  filter: PaymentFilter;
  /** What clearing the filters goes back to. */
  start: PaymentFilter;
  months: readonly string[];
  guesses: ReadonlyMap<string, string>;
  possibleTransfers: ReadonlySet<string>;
  onChange: (next: Partial<PaymentFilter>) => void;
}) {
  const { mockTransactions, bankAccounts, budgetCategories, budgets, goals, unloaded, paymentSplits, transferExcludedIds } = useFinanceData();
  const { updateTransactions, openThing } = useThings();
  const { ledger } = useSpendingLedger();
  const bankOf = usePaymentBank();
  const { save: saveRows } = useSaveRows();
  const [wide, setWide] = useState(false);
  const watcher = useRef<ResizeObserver | null>(null);
  const measure = useCallback((page: HTMLElement | null) => {
    watcher.current?.disconnect();
    if (!page) return;
    // A table already drawn is kept through a few px less: the scrollbar coming and going must not flip the layout.
    const read = () => setWide(now => page.clientWidth >= TABLE - (now ? 24 : 0));
    read();
    watcher.current = new ResizeObserver(read);
    watcher.current.observe(page);
  }, []);

  const [shown, setShown] = useShown('show', PAGE);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  // Another view starts with nothing picked: Delete must not reach a payment picked in the last one.
  const [seen, setSeen] = useState(filter);
  if (seen !== filter) { setSeen(filter); setPicked(new Set()); }
  const { categories, update, remove, askDelete, dialogs } = usePaymentEditor(ids => {
    setPicked(new Set());
    if (focusedId && ids.has(focusedId)) setFocusedId(null);
  });

  const { from, to, category, shop, sort } = filter;
  const month = wholeMonth(from, to);
  const year = wholeYear(from, to);
  /** A budget category is all its lines, as pressing it on the page is. */
  const wholeCategory = (name: string) => {
    const budget = budgetCategories.find(c => categoryName(c.name) === categoryName(name));
    return budget ? { label: budget.name, names: budgets.namesOf(budget.id) } : justThis(name);
  };
  const [rows, elsewhere] = useMemo(() => {
    const rest: PaymentFilter = { query: '', account: null, kind: 'all', category, shop, sort, from: null, to: null };
    const everywhere = filterPayments(transactions, rest, paymentSplits, transferExcludedIds, guesses);
    const here = from || to ? filterPayments(everywhere, { ...rest, from, to }, paymentSplits, transferExcludedIds, guesses) : everywhere;
    return [here, everywhere.length - here.length];
  }, [transactions, category, shop, sort, from, to, paymentSplits, transferExcludedIds, guesses]);
  const ledgerAmounts = useMemo(() => new Map(ledger.map(tx => [tx.id, tx.amount])), [ledger]);
  const accountNames = useMemo(() => new Map(bankAccounts.map(account => [account.id, account.name])), [bankAccounts]);
  const usedCategories = useMemo(
    () => [...new Set([...mockTransactions.map(tx => countedAs(tx, guesses)), ...[...paymentSplits.values()].flat().map(part => part.category)])]
      .sort((a, b) => a.localeCompare(b)),
    [mockTransactions, paymentSplits, guesses],
  );
  const orderedIds = useMemo(() => rows.map(tx => tx.id), [rows]);
  // The highlighted row is always drawn, however far the keys have walked.
  const drawn = Math.min(rows.length, Math.max(shown, focusedId ? orderedIds.indexOf(focusedId) + 1 : 0));
  const visible = rows.slice(0, drawn);

  /* ---- Changes ---- */
  // Accepting a guess can take a picked payment off the list; nothing unseen may be deleted or filed.
  const chosen = new Set(rows.filter(tx => picked.has(tx.id)).map(tx => tx.id));
  const removePicked = () => askDelete({
    title: `Delete ${chosen.size} ${chosen.size === 1 ? 'payment' : 'payments'}`,
    description: PAYMENT_DELETE_NOTE,
    onConfirm: () => remove(chosen),
  });
  const filePicked = (name: string) => {
    updateTransactions(mockTransactions.map(tx => (chosen.has(tx.id) ? { ...tx, category: name, userModified: true, isReviewed: true, storedCategory: undefined } : tx)));
    setPicked(new Set());
  };

  /* ---- Keys: J and K move, R accepts a guess, X picks, A picks all, Enter opens, Escape steps back ---- */
  const open = useCallback((id: string) => { setFocusedId(id); openThing(keyOf('payment', id)); }, [openThing]);
  const togglePicked = useCallback((id: string) => {
    setPicking(true);
    setPicked(prev => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  }, []);
  const pickAll = useCallback(() => { setPicking(true); setPicked(new Set(orderedIds)); }, [orderedIds]);
  const stopPicking = () => { setPicking(false); setPicked(new Set()); };
  useReviewShortcuts({
    orderedIds, focusedId, setFocusedId, open, toggleSelected: togglePicked, selectAll: pickAll,
    toggleReviewed: id => { const guess = guesses.get(id); if (guess) update(id, { category: guess }); },
    clearSelection: () => { if (picking) stopPicking(); else setFocusedId(null); },
  });
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusedId) list.current?.querySelector(`[data-tx-row="${CSS.escape(focusedId)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [focusedId]);

  const categoryOf = (tx: MockTransaction): ReactNode => {
    const parts = paymentSplits.get(tx.id);
    if (parts) return parts.map((part, i) => <span key={i} className={cn(pill, 'bg-muted text-muted-foreground')}><span className="truncate">{part.category}</span>&nbsp;{formatGBP(part.amount)}</span>);
    if (transferExcludedIds.has(tx.id)) return <span className={cn(pill, 'bg-muted text-muted-foreground')}>Own money</span>;
    if (possibleTransfers.has(tx.id)) return <Link to={`${pathForTab('review')}?show=transfers`} onClick={e => e.stopPropagation()} className={cn(pill, FOCUS, 'bg-chart-4/15 text-chart-4 underline-offset-4 hover:underline')}>Transfer? Check</Link>;
    const guess = guesses.get(tx.id);
    if (guess) return <span className={cn(pill, 'bg-chart-4/15 text-chart-4')}><span className="truncate">{guess}</span>&nbsp;· guessed</span>;
    if (needsCategory(tx, paymentSplits, transferExcludedIds)) return <span className={cn(pill, 'bg-chart-4/15 text-chart-4')}>No category</span>;
    return <span className={cn(pill, 'bg-muted text-muted-foreground')}><span className="truncate">{tx.category}</span></span>;
  };
  const categoryLine = (tx: MockTransaction): string => {
    const parts = paymentSplits.get(tx.id);
    if (parts) return `Split: ${parts.map(part => part.category).join(', ')}`;
    if (transferExcludedIds.has(tx.id)) return 'Own money';
    if (possibleTransfers.has(tx.id)) return 'Transfer? Check in Review';
    const guess = guesses.get(tx.id);
    return guess ? `${guess} · guessed` : isUncategorisedTransaction(tx) ? 'No category' : tx.category;
  };
  const amountOf = (tx: MockTransaction) => (
    <span className={cn('whitespace-nowrap font-bold tabular-nums', tx.amount < 0 && 'text-positive')}>{tx.amount < 0 && '+'}{formatGBP(Math.abs(tx.amount))}</span>
  );
  const avatarOf = (tx: MockTransaction) => (
    <MerchantAvatar merchant={tx.merchant} fallbackName={tx.name} ownMoney={transferExcludedIds.has(tx.id)} bank={bankOf(tx)} />
  );
  const nameOf = (tx: MockTransaction) => canonicalMerchantName(tx.merchant || tx.name);
  const pickBox = (tx: MockTransaction) => (
    <span onClick={e => e.stopPropagation()} className="flex min-h-11 items-center">
      <Checkbox aria-label={`Select ${nameOf(tx)}`} checked={picked.has(tx.id)} onCheckedChange={() => togglePicked(tx.id)} />
    </span>
  );

  const hiddenFilters = [filter.account !== null, filter.kind !== 'all', sort !== 'newest', !month && !year && Boolean(from || to)].filter(Boolean).length;
  const when = month ? monthTitle(month).split(' ')[0] : year ?? (from || to ? 'Chosen dates' : 'All months');

  return (
    <section ref={measure} aria-label="Payments" className="min-w-0">
      <div ref={list} className={cn('flex min-w-0 flex-col gap-4 [container-type:inline-size]', wide ? cn(CARD, 'p-4 sm:p-6') : 'lg:gap-6')}>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="text-base font-bold">{when} · {rows.length.toLocaleString('en-GB')} {rows.length === 1 ? 'payment' : 'payments'}</h2>
          {rows.length > 0 && (picking ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={rows.every(tx => picked.has(tx.id))} onCheckedChange={checked => { if (checked) pickAll(); else setPicked(new Set()); }} />
                Select all
              </label>
              <Button type="button" variant="ghost" className="h-11" onClick={stopPicking}>Done</Button>
            </div>
          ) : (
            <div className="-mr-3 flex items-center">
              <Button type="button" variant="ghost" className="h-11 px-3 text-muted-foreground" onClick={() => saveRows(paymentRows(rows, paymentSplits, bankAccounts, goals), 'payments')}>Export</Button>
              <Button type="button" variant="ghost" className="h-11 px-3 text-muted-foreground" onClick={() => setPicking(true)}>Select</Button>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Search payments"
              placeholder="Shop, amount or note"
              value={filter.query}
              onChange={e => onChange({ query: e.target.value })}
              className={cn('min-h-11 rounded-full border-transparent pl-9 [&::-webkit-search-cancel-button]:hidden', wide ? 'bg-well' : 'bg-card shadow-card', filter.query ? 'pr-11' : 'pr-2')}
            />
            {filter.query && (
              <button type="button" onClick={() => onChange({ query: '' })} aria-label="Clear search" className={cn('absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground', FOCUS)}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <Sheet>
            <SheetTrigger asChild>
              <Button type="button" variant="outline" className={cn('h-11 border-transparent', wide ? 'bg-well' : 'bg-card shadow-card')}>
                <SlidersHorizontal aria-hidden="true" />
                Filter
                {hiddenFilters > 0 && <span className="rounded-full bg-ribbon px-2 text-xs text-ribbon-foreground">{hiddenFilters}</span>}
              </Button>
            </SheetTrigger>
            <PillCardContent aria-describedby={undefined} className="max-w-sm">
              <SheetTitle>Filters</SheetTitle>
              <Choice
                label="Month"
                value={month ?? (from || to ? 'dates' : ALL)}
                onChange={value => { if (value !== 'dates') onChange(value === ALL ? { from: null, to: null } : monthRange(value)); }}
                options={[
                  ...(!month && (from || to) ? [{ value: 'dates', label: year ?? 'Chosen dates' }] : []),
                  ...(month && !months.includes(month) ? [{ value: month, label: monthTitle(month) }] : []),
                  ...months.map(value => ({ value, label: monthTitle(value) })),
                  { value: ALL, label: 'All months' },
                ]}
              />
              <Choice label="Account" value={filter.account ?? ALL} onChange={value => onChange({ account: value === ALL ? null : value })} options={[{ value: ALL, label: 'All accounts' }, ...bankAccounts.map(a => ({ value: a.id, label: a.name }))]} />
              <Choice
                label="Category"
                value={category?.label ?? ALL}
                onChange={value => onChange({ category: value === ALL ? null : wholeCategory(value) })}
                options={[{ value: ALL, label: 'All categories' }, ...[...new Set([...(category ? [category.label] : []), ...usedCategories])].map(name => ({ value: name, label: name }))]}
              />
              <Choice label="Kind" value={filter.kind} onChange={value => onChange({ kind: value as PaymentKind })} options={KINDS} />
              <Choice label="Order" value={sort} onChange={value => onChange({ sort: value as PaymentSort })} options={SORTS} />
              <DateRangePicker
                value={{ start: from, end: to }}
                onChange={({ start: first, end }) => onChange({ from: first, to: end ?? first })}
                ariaLabel="Filter payments by date"
                startPrompt="First day"
                endPrompt="Last day"
                unit="days"
              />
              <Button type="button" variant="outline" className="h-11 w-full" onClick={() => onChange(start)}>Clear filters</Button>
            </PillCardContent>
          </Sheet>
        </div>

        {chosen.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3" role="group" aria-label="Change the selected payments">
            <span className="mr-auto text-sm font-bold">{chosen.size} selected</span>
            <Choice label="File selected as" value="" placeholder="File as" onChange={filePicked} options={categories.map(c => ({ value: c.name, label: c.name }))} className="w-36 sm:w-44" />
            <Button type="button" variant="outline" className="h-11 text-destructive hover:text-destructive" onClick={removePicked}>Delete</Button>
          </div>
        )}

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {unloaded.includes('transactions') ? 'Payments did not load.' : mockTransactions.length === 0 ? 'No payments yet. Add one, or import a statement.' : 'Nothing matches.'}
          </p>
        ) : wide ? (
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                {picking && <th scope="col" className="w-8 py-2"><span className="sr-only">Select</span></th>}
                <th scope="col" className="py-2 font-normal">Payment</th>
                <th scope="col" className={cn('py-2 font-normal', month ? 'w-20' : 'w-28')}>Date</th>
                <th scope="col" className="hidden w-40 py-2 font-normal [@container(min-width:34rem)]:table-cell">Category</th>
                <th scope="col" className="w-24 py-2 text-right font-normal">Amount</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(tx => (
                <tr
                  key={tx.id}
                  data-tx-row={tx.id}
                  onClick={() => open(tx.id)}
                  className={cn('cursor-pointer border-b border-border last:border-b-0', tx.id === focusedId ? 'bg-primary/5' : 'hover:bg-muted/40')}
                >
                  {picking && <td>{pickBox(tx)}</td>}
                  <td className="py-3 pr-3">
                    <span className="flex min-w-0 items-center gap-3">
                      {avatarOf(tx)}
                      <span className="min-w-0">
                        <button type="button" className={cn('block max-w-full truncate rounded-sm text-left font-bold', FOCUS)}>{nameOf(tx)}</button>
                        <span className="block truncate text-xs text-muted-foreground">
                          {accountNames.get(tx.bankAccountId || tx.accountId || '') ?? 'No account'}
                          <span className="[@container(min-width:34rem)]:hidden"> · {categoryLine(tx)}</span>
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="py-3">{month ? weekdayAndDay(tx.date) : formatDayMonth(tx.date, { withYear: true })}</td>
                  <td className="hidden py-3 pr-3 [@container(min-width:34rem)]:table-cell"><span className="flex flex-wrap gap-1">{categoryOf(tx)}</span></td>
                  <td className="py-3 text-right">{amountOf(tx)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          // A day only holds together while the list is in date order.
          (sort === 'newest' || sort === 'oldest' ? paymentDays(rows, ledgerAmounts, drawn) : [{ date: '', rows: visible, spent: 0 }]).map(day => (
            <section key={day.date} className={cn(CARD, 'px-4 sm:px-6 py-3')} aria-label={day.date ? longDay(day.date, true) : 'Payments'}>
              {day.date && (
                <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
                  <h3 className="font-bold"><ThingName thing={dayKey(day.date)}>{longDay(day.date, !month)}</ThingName></h3>
                  {day.spent > 0 && <span className="tabular-nums">{formatGBP(day.spent)}</span>}
                </div>
              )}
              <ul className="divide-y divide-border">
                {day.rows.map(tx => (
                  <li key={tx.id} data-tx-row={tx.id} className="flex items-center gap-3">
                    {picking && pickBox(tx)}
                    <button type="button" onClick={() => open(tx.id)} className={cn('flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg py-2 text-left text-sm', FOCUS)}>
                      {avatarOf(tx)}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{nameOf(tx)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{!day.date && `${formatDayMonth(tx.date, { withYear: true })} · `}{categoryLine(tx)}</span>
                      </span>
                      {amountOf(tx)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}

        {(drawn < rows.length || (elsewhere > 0 && filter.query.trim())) && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-muted-foreground">
            <span>{drawn < rows.length && `Showing ${drawn} of ${rows.length.toLocaleString('en-GB')}`}</span>
            <span className="flex flex-wrap gap-2">
              {elsewhere > 0 && filter.query.trim() && <Button type="button" variant="outline" className="h-11" onClick={() => onChange({ from: null, to: null })}>{elsewhere} more in other months</Button>}
              {drawn < rows.length && <Button type="button" variant="outline" className="h-11" onClick={() => setShown(drawn + PAGE)}>Show more</Button>}
            </span>
          </div>
        )}
      </div>
      {dialogs}
    </section>
  );
}

function Choice({ label, value, onChange, options, placeholder, className }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  placeholder?: string;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={cn('!min-h-11 min-w-0 rounded-full border-transparent bg-card px-4 text-sm shadow-card [&>span]:truncate [&>span]:whitespace-nowrap', className)}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map(option => <SelectItem key={option.value} value={option.value} className="text-sm">{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
