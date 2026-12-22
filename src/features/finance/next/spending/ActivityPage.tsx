import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Download, FileUp, MoreHorizontal, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { canonicalMerchantName, findPayslipReimbursementCandidates, isUncategorisedTransaction, resolveMerchant, type CategoryRule } from '@/lib/finance';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { CategoryRulesDialog } from '../../components/CategoryRulesDialog';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { MerchantDossierDialog } from '../../components/MerchantDossierDialog';
import { StatementImportDialog } from '../../components/StatementImportDialog';
import { useFinanceData } from '../../FinanceDataContext';
import type { MockTransaction } from '../../finance-types';
import { pathForTab } from '../../surfaces';
import { useMerchantLogos } from '../../useMerchantLogos';
import { useReviewShortcuts } from '../../useReviewShortcuts';
import { useSpendingLedger } from '../../useSpendingLedger';
import { formatGBP } from '../../utils/calculations';
import { PageHead } from '../PageHead';
import { CARD } from '../ui';
import {
  countedAs, filterPayments, guessedCategories, monthRange, needsCategory, paymentDays, paymentMonths, paymentsCsv, spentInMonth, wholeMonth,
  type PaymentFilter, type PaymentKind, type PaymentSort,
} from './activity-model';
import { AddPaymentSheet } from './AddPaymentSheet';
import { useCategoryOptions } from './CategorySelect';
import { PaymentPanel } from './PaymentPanel';
import { SplitSheet } from './SplitSheet';

/** Page widths in px: a table rather than cards, the details beside the list, and the pickers out of the Filter menu. */
const ROOM_FOR = [560, 760, 860] as const;
/* Rows drawn at once. Drawing the whole ledger made everything opened over it
   slow; filters, search and the keys still run over every matching row. */
const PAGE = 50;
const ALL = 'all';
const pill = 'inline-flex max-w-full items-center rounded-full px-2 py-1 text-xs font-bold';
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const KINDS: { value: PaymentKind; label: string }[] = [
  { value: 'all', label: 'All payments' },
  { value: 'out', label: 'Money out' },
  { value: 'in', label: 'Money in' },
  { value: 'own', label: 'Own money moved' },
  { value: 'no-category', label: 'No category' },
];
const SORTS: { value: PaymentSort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest first' },
  { value: 'smallest', label: 'Smallest first' },
];

const weekdayAndDay = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
const longDay = (iso: string, withMonth: boolean) =>
  new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', ...(withMonth && { month: 'long', year: 'numeric' }) });
const monthName = (month: string) => new Date(`${month}-01T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export default function ActivityPage({ onUpdateTransactions, possibleTransfers }: {
  onUpdateTransactions: (list: MockTransaction[]) => void;
  /** Payments Review asks about. */
  possibleTransfers: ReadonlySet<string>;
}) {
  const {
    mockTransactions: transactions, bankAccounts, goals, unloaded, payslips, payslipReimbursementLinks,
    paymentSplits, storedSplits, savePaymentSplit, transferExcludedIds, transactionNetting,
    categoryRules, saveCategoryRule, deleteCategoryRule, deleteFinanceRows, fetchSupabaseData,
  } = useFinanceData();
  const { ledger, categoryLedger } = useSpendingLedger();
  const categories = useCategoryOptions();
  const logos = useMerchantLogos();
  // The page's own width, since the menus beside it can take half the window.
  const [room, setRoom] = useState(0);
  const watcher = useRef<ResizeObserver | null>(null);
  const measure = useCallback((page: HTMLDivElement | null) => {
    watcher.current?.disconnect();
    if (!page) return;
    // Room already given is kept through a few px less: the scrollbar coming and going must not flip the layout.
    const read = () => setRoom(now => ROOM_FOR.filter((width, i) => page.clientWidth >= width - (i < now ? 24 : 0)).length);
    read();
    watcher.current = new ResizeObserver(read);
    watcher.current.observe(page);
  }, []);
  const wide = room >= 1;
  const roomy = room >= 2;
  const pickersOut = room >= 3;
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const thisMonth = toISODate(new Date()).slice(0, 7);

  // Links here carry their view in the address or in router state. Both are read once and dropped,
  // so a refresh after changing a filter does not put the link's view back.
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('tx');
  const months = useMemo(() => paymentMonths(transactions), [transactions]);
  const [filter, setFilter] = useState<PaymentFilter>(() => {
    const linked = linkedId ? transactions.find(tx => tx.id === linkedId) : undefined;
    const kind = KINDS.find(option => option.value === params.get('kind'))?.value ?? 'all';
    const elsewhere = params.has('q') || params.has('category') || kind !== 'all';
    const range = params.has('from') || params.has('to')
      ? { from: params.get('from'), to: params.get('to') }
      : elsewhere ? { from: null, to: null }
      : monthRange(linked ? linked.date.slice(0, 7) : months.find(month => month <= thisMonth) ?? thisMonth);
    return { query: params.get('q') ?? '', category: params.get('category'), account: params.get('account'), kind, sort: 'newest', ...range };
  });
  // A payment no longer listed must not stay selected: Delete and File as would still reach it.
  const change = (next: Partial<PaymentFilter>) => { setFilter(f => ({ ...f, ...next })); setShown(PAGE); setPicked(new Set()); };
  const month = wholeMonth(filter.from, filter.to);

  const [shown, setShown] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<string | null>(() => (linkedId && transactions.some(tx => tx.id === linkedId) ? linkedId : null));
  // Beside the list the panel follows the highlight; as a sheet it opens only for a row the owner opened.
  const [sheetFor, setSheetFor] = useState<string | null>(selectedId);
  const open = useCallback((id: string) => { setSelectedId(id); setSheetFor(id); }, []);
  const highlight = useCallback((id: string | null) => { setSelectedId(id); setSheetFor(null); }, []);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState({ open: false, key: 0 });
  const [splitting, setSplitting] = useState<{ id: string; open: boolean; key: number }>({ id: '', open: false, key: 0 });
  const [importing, setImporting] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const [rule, setRule] = useState<CategoryRule | null>(null);

  const oldReviewLink = params.has('status');
  useEffect(() => {
    if (!oldReviewLink && params.toString()) setParams({}, { replace: true });
  }, [oldReviewLink, params, setParams]);

  const guesses = useMemo(() => guessedCategories(transactions, ledger), [transactions, ledger]);
  const rows = useMemo(() => filterPayments(transactions, filter, paymentSplits, transferExcludedIds, guesses), [transactions, filter, paymentSplits, transferExcludedIds, guesses]);
  const elsewhere = useMemo(
    () => (filter.query.trim() && (filter.from || filter.to)
      ? filterPayments(transactions, { ...filter, from: null, to: null }, paymentSplits, transferExcludedIds, guesses).length - rows.length
      : 0),
    [transactions, filter, paymentSplits, transferExcludedIds, guesses, rows.length],
  );
  const ledgerAmounts = useMemo(() => new Map(ledger.map(tx => [tx.id, tx.amount])), [ledger]);
  const spent = useMemo(() => (month ? spentInMonth(categoryLedger, month, thisMonth) : null), [categoryLedger, month, thisMonth]);
  const accountNames = useMemo(() => new Map(bankAccounts.map(account => [account.id, account.name])), [bankAccounts]);
  const usedCategories = useMemo(
    () => [...new Set([...transactions.map(tx => countedAs(tx, guesses)), ...[...paymentSplits.values()].flat().map(part => part.category)])]
      .sort((a, b) => a.localeCompare(b)),
    [transactions, paymentSplits, guesses],
  );
  const reimbursed = useMemo(() => {
    const payslipsById = new Map(payslips.map(p => [p.id, p]));
    const byId = new Map(transactions.map(tx => [tx.id, tx]));
    return new Set(payslipReimbursementLinks.flatMap(link => {
      const payslip = payslipsById.get(link.payslipId);
      const tx = byId.get(link.transactionId);
      const line = payslip?.lines?.[link.lineIndex];
      if (!payslip || !tx || !line || line.label !== link.lineLabel || Math.round(line.amount * 100) !== Math.round(link.lineAmount * 100)) return [];
      return findPayslipReimbursementCandidates(payslip, [tx]).some(c => c.lineIndex === link.lineIndex) ? [tx.id] : [];
    }));
  }, [payslipReimbursementLinks, payslips, transactions]);

  const selected = selectedId ? transactions.find(tx => tx.id === selectedId) : undefined;
  // Details save as a field is left, and closing the sheet removes the field without leaving it.
  const closeSheet = () => { (document.activeElement as HTMLElement | null)?.blur(); setSheetFor(null); };
  const sheetOpen = !roomy && selected !== undefined && sheetFor === selected.id;
  const orderedIds = useMemo(() => rows.map(tx => tx.id), [rows]);
  // The highlighted row is always drawn, however far the keys have walked.
  const drawn = Math.min(rows.length, Math.max(shown, selectedId ? orderedIds.indexOf(selectedId) + 1 : 0));
  const visible = rows.slice(0, drawn);

  /* ---- Changes ---- */
  // Accepting a guess can take a selected payment off the list; nothing unseen may be deleted or filed.
  const chosen = new Set(rows.filter(tx => picked.has(tx.id)).map(tx => tx.id));
  const update = (id: string, next: Partial<MockTransaction>) => onUpdateTransactions(transactions.map(tx => (tx.id === id
    // A category the owner picks is theirs: saved, and never filed again by a rule.
    ? { ...tx, ...next, ...(next.category !== undefined && { userModified: true, isReviewed: true, storedCategory: undefined }) }
    : tx)));
  // The confirm box can stay open while a bank sync lands, so the list is read when it is answered.
  const latest = useRef(transactions);
  useEffect(() => { latest.current = transactions; }, [transactions]);
  const remove = (ids: ReadonlySet<string>) => {
    onUpdateTransactions(latest.current.filter(tx => !ids.has(tx.id)));
    void deleteFinanceRows('finance_transactions', [...ids]).then(ok => { if (!ok) void fetchSupabaseData(); });
    setPicked(new Set());
    if (selectedId && ids.has(selectedId)) highlight(null);
  };
  const removeOne = (tx: MockTransaction) => askDelete({ name: tx.name, onConfirm: () => remove(new Set([tx.id])) });
  const removePicked = () => askDelete({
    title: `Delete ${chosen.size} ${chosen.size === 1 ? 'payment' : 'payments'}`,
    description: 'This can’t be undone.',
    onConfirm: () => remove(chosen),
  });
  const filePicked = (category: string) => {
    onUpdateTransactions(transactions.map(tx => (chosen.has(tx.id) ? { ...tx, category, userModified: true, isReviewed: true, storedCategory: undefined } : tx)));
    setPicked(new Set());
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([paymentsCsv(rows, paymentSplits, bankAccounts, goals)], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `payments_${toISODate(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  /* ---- Keys: J and K move, R accepts a guess, X picks, A picks all, Enter opens, Escape steps back ---- */
  const togglePicked = useCallback((id: string) => {
    setPicking(true);
    setPicked(prev => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  }, []);
  const pickAll = useCallback(() => { setPicking(true); setPicked(new Set(orderedIds)); }, [orderedIds]);
  const stopPicking = () => { setPicking(false); setPicked(new Set()); };
  useReviewShortcuts({
    orderedIds, focusedId: selectedId, setFocusedId: highlight, open, toggleSelected: togglePicked, selectAll: pickAll,
    toggleReviewed: id => { const guess = guesses.get(id); if (guess) update(id, { category: guess }); },
    clearSelection: () => { if (picking) stopPicking(); else highlight(null); },
  });
  const list = useRef<HTMLDivElement>(null);
  const rowOf = (id: string) => list.current?.querySelector<HTMLElement>(`[data-tx-row="${CSS.escape(id)}"]`);
  useEffect(() => {
    if (selectedId) rowOf(selectedId)?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);
  // A closing sheet hands focus to its row, or to the row now in its place if it has left the list.
  const place = useRef(0);
  useEffect(() => {
    if (sheetOpen && selectedId) place.current = Math.max(0, orderedIds.indexOf(selectedId));
  }, [sheetOpen, selectedId, orderedIds]);
  const returnFocus = () => {
    const id = selectedId && orderedIds.includes(selectedId) ? selectedId : orderedIds[Math.min(place.current, orderedIds.length - 1)];
    if (id) rowOf(id)?.querySelector('button')?.focus();
  };

  if (oldReviewLink) return <Navigate to={pathForTab('review')} replace />;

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
    <span className={cn('whitespace-nowrap tabular-nums', tx.amount < 0 ? 'font-bold text-positive' : tx.id === selectedId && 'font-bold')}>
      {tx.amount < 0 && '+'}{formatGBP(Math.abs(tx.amount))}
    </span>
  );
  const avatarOf = (tx: MockTransaction) => (
    <MerchantAvatar merchant={tx.merchant} fallbackName={tx.name} category={tx.category} isIncome={tx.amount < 0} cachedLogo={logos.get(resolveMerchant(tx.merchant || tx.name).slug)} />
  );
  const nameOf = (tx: MockTransaction) => canonicalMerchantName(tx.merchant || tx.name);
  const pickBox = (tx: MockTransaction) => (
    <span onClick={e => e.stopPropagation()} className="flex min-h-11 items-center">
      <Checkbox aria-label={`Select ${nameOf(tx)}`} checked={picked.has(tx.id)} onCheckedChange={() => togglePicked(tx.id)} />
    </span>
  );

  const monthPicker = (
    <Choice
      label="Month"
      value={month ?? (filter.from || filter.to ? 'dates' : ALL)}
      onChange={value => { if (value !== 'dates') change(value === ALL ? { from: null, to: null } : monthRange(value)); }}
      options={[
        ...(!month && (filter.from || filter.to) ? [{ value: 'dates', label: 'Chosen dates' }] : []),
        ...(month && !months.includes(month) ? [{ value: month, label: monthName(month) }] : []),
        ...months.map(value => ({ value, label: monthName(value) })),
        { value: ALL, label: 'All months' },
      ]}
    />
  );
  const accountPicker = (
    <Choice label="Account" value={filter.account ?? ALL} onChange={value => change({ account: value === ALL ? null : value })} options={[{ value: ALL, label: 'All accounts' }, ...bankAccounts.map(a => ({ value: a.id, label: a.name }))]} />
  );
  const categoryPicker = (
    <Choice label="Category" value={filter.category ?? ALL} onChange={value => change({ category: value === ALL ? null : value })} options={[{ value: ALL, label: 'All categories' }, ...usedCategories.map(name => ({ value: name, label: name }))]} />
  );
  const hiddenFilters = Number(filter.kind !== 'all') + Number(filter.sort !== 'newest') + Number(!month && Boolean(filter.from || filter.to))
    + (pickersOut ? 0 : Number(filter.account !== null) + Number(filter.category !== null));
  const heading = `${month ? monthName(month).split(' ')[0] : filter.from || filter.to ? 'Chosen dates' : 'All months'} · ${rows.length.toLocaleString('en-GB')} ${rows.length === 1 ? 'payment' : 'payments'}`;

  const panel = selected && (
    <PaymentPanel
      key={selected.id}
      payment={selected}
      guess={guesses.get(selected.id)}
      reimbursed={reimbursed.has(selected.id)}
      categories={categories}
      onChange={next => update(selected.id, next)}
      onSplit={() => setSplitting(s => ({ id: selected.id, open: true, key: s.key + 1 }))}
      onDelete={() => removeOne(selected)}
      onShopHistory={setHistory}
      onEditRule={setRule}
    />
  );
  const splitPayment = transactions.find(tx => tx.id === splitting.id);

  return (
    <div ref={measure} className="flex min-w-0 flex-col gap-6">
      <PageHead subtitle={spent === null ? 'Every payment, in and out' : `${monthName(month!)} · ${formatGBP(spent)} spent`}>
        <Button type="button" variant="outline" className="h-11 max-sm:hidden" onClick={() => setImporting(true)}>Import</Button>
        <Button type="button" variant="outline" className="h-11 max-sm:hidden" onClick={exportCsv} disabled={rows.length === 0}>Export</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11 sm:hidden" aria-label="Import or export"><MoreHorizontal aria-hidden="true" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="min-h-11 gap-2" onClick={() => setImporting(true)}><FileUp className="h-4 w-4" aria-hidden="true" />Import a statement</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11 gap-2" disabled={rows.length === 0} onClick={exportCsv}><Download className="h-4 w-4" aria-hidden="true" />Export these payments</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" className="h-11 max-sm:w-11 max-sm:px-0" aria-label="Add payment" onClick={() => setAdding(a => ({ open: true, key: a.key + 1 }))}>
          <Plus aria-hidden="true" /><span className="max-sm:hidden">Add payment</span>
        </Button>
      </PageHead>

      <div className={cn('grid gap-2', pickersOut ? 'grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1.1fr))_auto]' : 'grid-cols-[minmax(0,1fr)_auto]')}>
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search payments"
            placeholder={wide ? 'Shop, amount or note' : 'Search payments'}
            value={filter.query}
            onChange={e => change({ query: e.target.value })}
            className={cn('min-h-11 rounded-full border-transparent bg-card pl-9 shadow-card [&::-webkit-search-cancel-button]:hidden', filter.query ? 'pr-11' : 'pr-2')}
          />
          {filter.query && (
            <button type="button" onClick={() => change({ query: '' })} aria-label="Clear search" className={cn('absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground', FOCUS)}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {pickersOut && <>{monthPicker}{accountPicker}{categoryPicker}</>}
        <Sheet>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" className="border-transparent bg-card shadow-card">
              {!pickersOut && <SlidersHorizontal aria-hidden="true" />}
              {pickersOut ? 'More filters' : 'Filter'}
              {hiddenFilters > 0 && <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">{hiddenFilters}</span>}
            </Button>
          </SheetTrigger>
          <PillCardContent aria-describedby={undefined} className="max-w-sm">
            <SheetTitle>Filters</SheetTitle>
            {!pickersOut && <>{monthPicker}{accountPicker}{categoryPicker}</>}
            <Choice label="Kind" value={filter.kind} onChange={value => change({ kind: value as PaymentKind })} options={KINDS} />
          <Choice label="Order" value={filter.sort} onChange={value => change({ sort: value as PaymentSort })} options={SORTS} />
          <DateRangePicker
            value={{ start: filter.from, end: filter.to }}
            onChange={({ start, end }) => change({ from: start, to: end ?? start })}
            ariaLabel="Filter payments by date"
            startPrompt="First day"
            endPrompt="Last day"
            unit="days"
          />
          <Button type="button" variant="outline" className="h-11 w-full" onClick={() => change({ query: '', category: null, account: null, kind: 'all', sort: 'newest', ...monthRange(months.find(m => m <= thisMonth) ?? thisMonth) })}>Clear filters</Button>
          </PillCardContent>
        </Sheet>
      </div>

      <div className={cn('grid items-start gap-4', roomy && 'grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]')}>
        <div ref={list} className={cn('flex min-w-0 flex-col gap-4 [container-type:inline-size]', wide && cn(CARD, 'p-6'))}>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="text-base font-bold">{heading}</h2>
            {rows.length > 0 && (picking ? (
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={rows.every(tx => picked.has(tx.id))} onCheckedChange={checked => { if (checked) pickAll(); else setPicked(new Set()); }} />
                  Select all
                </label>
                <Button type="button" variant="ghost" className="h-11" onClick={stopPicking}>Done</Button>
              </div>
            ) : <Button type="button" variant="ghost" className="h-11 text-muted-foreground" onClick={() => setPicking(true)}>Select</Button>)}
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
              {unloaded.includes('transactions') ? 'Payments did not load.' : transactions.length === 0 ? 'No payments yet. Add one, or import a statement.' : 'Nothing matches.'}
            </p>
          ) : wide ? (
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  {picking && <th scope="col" className="w-8 py-2"><span className="sr-only">Select</span></th>}
                  <th scope="col" className="py-2 font-normal">Payment</th>
                  <th scope="col" className={cn('hidden py-2 font-normal [@container(min-width:28rem)]:table-cell', month ? 'w-20' : 'w-28')}>Date</th>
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
                    className={cn('cursor-pointer border-b border-border last:border-b-0', tx.id === selectedId ? 'bg-primary/5' : 'hover:bg-muted/40')}
                  >
                    {picking && <td>{pickBox(tx)}</td>}
                    <td className="py-3 pr-3">
                      <span className="flex min-w-0 items-center gap-3">
                        {avatarOf(tx)}
                        <span className="min-w-0">
                          <button type="button" aria-pressed={tx.id === selectedId} className={cn('block max-w-full truncate rounded-sm text-left font-bold', FOCUS)}>{nameOf(tx)}</button>
                          <span className="block truncate text-xs text-muted-foreground">
                            {accountNames.get(tx.bankAccountId || tx.accountId || '') ?? 'No account'}
                            <span className="[@container(min-width:28rem)]:hidden"> · {formatDayMonth(tx.date)}</span>
                            <span className="[@container(min-width:34rem)]:hidden"> · {categoryLine(tx)}</span>
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="hidden py-3 [@container(min-width:28rem)]:table-cell">{month ? weekdayAndDay(tx.date) : formatDayMonth(tx.date, { withYear: true })}</td>
                    <td className="hidden py-3 pr-3 [@container(min-width:34rem)]:table-cell"><span className="flex flex-wrap gap-1">{categoryOf(tx)}</span></td>
                    <td className="py-3 text-right">{amountOf(tx)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            // A day only holds together while the list is in date order.
            (filter.sort === 'newest' || filter.sort === 'oldest' ? paymentDays(rows, ledgerAmounts, drawn) : [{ date: '', rows: visible, spent: 0 }]).map(day => (
              <section key={day.date} className={cn(CARD, 'px-4 py-3')} aria-label={day.date ? longDay(day.date, true) : 'Payments'}>
                {day.date && (
                  <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
                    <h3 className="font-bold">{longDay(day.date, !month)}</h3>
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
                        <span className="font-bold">{amountOf(tx)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}

          {(drawn < rows.length || elsewhere > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>{drawn < rows.length && `Showing ${drawn} of ${rows.length.toLocaleString('en-GB')}`}</span>
              <span className="flex flex-wrap gap-2">
                {elsewhere > 0 && <Button type="button" variant="outline" className="h-11" onClick={() => change({ from: null, to: null })}>{elsewhere} more in other months</Button>}
                {drawn < rows.length && <Button type="button" variant="outline" className="h-11" onClick={() => setShown(drawn + PAGE)}>Show more</Button>}
              </span>
            </div>
          )}
        </div>

        {roomy && (
          <aside aria-label="Payment" className={cn(CARD, 'tx-inspector-pane p-6')}>
            {panel || <p className="text-sm text-muted-foreground">Pick a payment to see it here. J and K move, R accepts a guess, X selects.</p>}
          </aside>
        )}
      </div>

      {!roomy && (
        <Drawer open={sheetOpen} onOpenChange={next => { if (!next) closeSheet(); }}>
          <DrawerContent aria-describedby={undefined} className="mx-auto max-h-[90dvh] sm:max-w-xl" onCloseAutoFocus={e => { e.preventDefault(); returnFocus(); }}>
            <div className="flex shrink-0 items-center justify-between gap-2 pl-4 pr-2">
              <DrawerTitle className="text-sm">Payment</DrawerTitle>
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={() => closeSheet()} aria-label="Close"><X aria-hidden="true" /></Button>
            </div>
            <div className="app-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-6">{panel}</div>
          </DrawerContent>
        </Drawer>
      )}

      {splitPayment && (
        <SplitSheet
          key={splitting.key}
          payment={splitPayment}
          saved={storedSplits.filter(part => part.transactionId === splitPayment.id)}
          categories={categories}
          open={splitting.open}
          onOpenChange={next => setSplitting(s => ({ ...s, open: next }))}
          onSave={parts => savePaymentSplit(splitPayment.id, parts)}
        />
      )}
      <AddPaymentSheet
        key={adding.key}
        open={adding.open}
        onOpenChange={next => setAdding(a => ({ ...a, open: next }))}
        onAdd={payment => { onUpdateTransactions([payment, ...transactions]); change(monthRange(payment.date.slice(0, 7))); open(payment.id); }}
        categories={categories}
        bankAccounts={bankAccounts}
        goals={goals}
      />
      <StatementImportDialog open={importing} onOpenChange={setImporting} transactions={transactions} bankAccounts={bankAccounts} formatGBP={formatGBP} onImport={onUpdateTransactions} />
      <MerchantDossierDialog merchantName={history} onOpenChange={next => { if (!next) setHistory(null); }} transactions={transactions} bankAccounts={bankAccounts} />
      <CategoryRulesDialog
        open={rule !== null}
        onOpenChange={next => { if (!next) setRule(null); }}
        rules={categoryRules}
        onSaveRule={saveCategoryRule}
        onDeleteRule={deleteCategoryRule}
        transactions={transactions}
        allCategoryOptions={categories.map(c => ({ id: c.name, ...c }))}
        initialRule={rule}
      />
      {deleteDialog}
    </div>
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
