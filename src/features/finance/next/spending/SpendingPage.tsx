import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { afterTyping } from '@/hooks/useChoice';
import { toISODate } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { useSpendingLedger } from '../../useSpendingLedger';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { FOCUS, MonthBars, PRESS, ShareBar, ThingFace } from '../links/pieces';
import { addMonths, categoryKey, keyOf, monthName, type ThingKey } from '../links/things';
import { PageHead } from '../PageHead';
import { CARD, FIGURE, LINK, STACK } from '../ui';
import { ADDRESS_PARTS, filterAddress, filterPayments, guessedCategories, monthRange, paymentMonths, wholeMonth, type PaymentFilter } from './activity-model';
import { KINDS, PaymentList, SORTS } from './PaymentList';
import {
  carryText, categoryGroups, justThis, leftText, samePick, spendingView, spends,
  type CategoryGroup, type CategoryPick, type Shop,
} from './spending-model';

/** The parts of a link that are somebody's words. They are kept with the Back step, and taken out of the address. */
const WORD_PARTS = ['q', 'category', 'shop'];
type Words = Pick<PaymentFilter, 'query' | 'category' | 'shop'> & { profile: string | null };

const SHOPS = 6;
const MORE_SHOPS = 20;

/** Spending: months, categories, shops and payments, each narrowed by the others. */
export default function SpendingPage({ possibleTransfers, toReview }: {
  /** Payments Review asks about. */
  possibleTransfers: ReadonlySet<string>;
  /** How many things are waiting in Review. */
  toReview: number;
}) {
  const { mockTransactions: transactions, bankAccounts, spendingLedger, budgetCategories, budgets, paymentSplits, transferExcludedIds, profiles, profileId } = useFinanceData();
  const { categoryLedger, exclusionsUnreliable } = useSpendingLedger();
  const { links, openThing } = useThings();
  const today = toISODate(new Date());
  const thisMonth = today.slice(0, 7);
  const guesses = useMemo(() => guessedCategories(transactions, spendingLedger), [transactions, spendingLedger]);

  const figure = useRef<HTMLHeadingElement>(null);

  /* ---- What is picked ---- */
  const months = useMemo(() => paymentMonths(transactions), [transactions]);
  // The month the page opened on. A payment added in a newer one does not move a list being read.
  const [latest] = useState(() => months.find(month => month <= thisMonth) ?? thisMonth);
  const start: PaymentFilter = { query: '', category: null, shop: null, account: null, kind: 'all', sort: 'newest', ...monthRange(latest) };
  const navigate = useNavigate();
  const { key, search, state } = useLocation();
  const byBack = useNavigationType() === 'POP';
  const { words: wrote, by } = (state ?? {}) as { words?: Words; by?: number };
  /** Marks the addresses this page wrote itself. */
  const me = useRef(Math.random());
  const params = new URLSearchParams(search);
  const askedView = (): PaymentFilter => {
    // One person's shop is not looked for in another's payments.
    const words = wrote?.profile === profileId ? wrote : undefined;
    const group = budgetCategories.find(c => c.id === params.get('group'));
    const category = params.get('category');
    const account = params.get('account');
    const kind = KINDS.find(option => option.value === params.get('kind'))?.value ?? 'all';
    const everywhere = params.has('q') || params.has('shop') || kind !== 'all';
    return {
      ...start,
      query: params.get('q') ?? words?.query ?? '',
      category: group ? { label: group.name, names: budgets.namesOf(group.id) } : category ? justThis(category) : words?.category ?? null,
      shop: params.get('shop') ?? words?.shop ?? null,
      // One remembered from another profile, or since removed, would leave nothing to show.
      account: bankAccounts.some(a => a.id === account) || transactions.some(tx => tx.accountId === account) ? account : null,
      kind,
      sort: SORTS.find(option => option.value === params.get('sort'))?.value ?? start.sort,
      ...(params.has('from') || params.has('to') ? { from: params.get('from') || null, to: params.get('to') || null } : everywhere ? { from: null, to: null } : null),
    };
  };
  const [filter, setFilter] = useState<PaymentFilter>(askedView);
  const putInAddress = (view: PaymentFilter) => {
    const next = new URLSearchParams(window.location.search);
    // Another view starts from its first rows.
    for (const part of [...ADDRESS_PARTS, ...WORD_PARTS, 'show']) next.delete(part);
    const { query, category, shop } = view;
    const group = budgetCategories.find(c => samePick(category, { label: c.name, names: budgets.namesOf(c.id) }))?.id;
    for (const [part, value] of Object.entries(filterAddress(view, start, group))) next.set(part, value);
    const words: Words = { query, category: group ? null : category, shop, profile: profileId };
    navigate({ search: next.toString() }, { replace: true, state: { by: me.current, ...((query || words.category || shop) && { words }) } });
  };
  const typing = useRef<(() => void) | undefined>();
  useEffect(() => () => typing.current?.(), []);
  const change = (next: Partial<PaymentFilter>) => {
    const view = { ...filter, ...next };
    setFilter(view);
    typing.current?.();
    if (next.query) typing.current = afterTyping(() => putInAddress(view), 250);
    else putInAddress(view);
  };
  const oldReviewLink = params.has('status');
  useEffect(() => {
    // Its own arrives after the page has moved on, and would take back what was typed since.
    if (oldReviewLink || (by === me.current && !byBack)) return;
    // Back, the tab pressed again, or a card opened over this page that links to it with another view.
    const asked = askedView();
    setFilter(now => (JSON.stringify(now) === JSON.stringify(asked) ? now : asked));
    if (WORD_PARTS.some(part => params.has(part))) putInAddress(asked);
    // Only a new address is a new view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  /* ---- What it comes to ---- */
  const month = wholeMonth(filter.from, filter.to);
  // Typing runs ahead of the sums.
  const query = useDeferredValue(filter.query);
  const { category, shop, account, kind, from, to } = filter;
  const narrowed = Boolean(query.trim() || account || kind !== 'all');
  const matched = useMemo(
    () => (narrowed
      ? filterPayments(transactions, { query, account, kind, category: null, shop: null, from: null, to: null, sort: 'newest' }, paymentSplits, transferExcludedIds, guesses)
      : transactions),
    [narrowed, transactions, query, account, kind, paymentSplits, transferExcludedIds, guesses],
  );
  const within = useMemo(() => (narrowed ? new Set(matched.map(tx => tx.id)) : null), [narrowed, matched]);
  const spent = useMemo(() => spends(categoryLedger, budgets, today), [categoryLedger, budgets, today]);
  const view = useMemo(() => spendingView(spent, { from, to, category, shop, within }), [spent, from, to, category, shop, within]);
  const anySpent = useMemo(() => spent.some(row => !within || within.has(row.payment)), [spent, within]);

  // A budget is for everything in it, so a shop's or a search's share of it is not measured against it.
  const whole = shop === null && within === null;
  const budgeted = category && budgetCategories.find(c => samePick(category, { label: c.name, names: budgets.namesOf(c.id) }));
  const budgetIn = !whole ? null : !category ? budgets.spending
    : budgeted && !budgets.isSavings(budgeted.id) ? (m: string) => ({ ...budgets.of(budgeted.id, m), spent: budgets.spent(budgeted.id, m) }) : null;
  const budget = month ? budgetIn?.(month) : undefined;
  const measured = budget && budget.amount > 0 ? budget : null;
  const outside = measured ? Math.round((view.total - measured.spent) * 100) / 100 : 0;
  const why = measured ? [carryText(measured), outside > 0 && `${formatGBP(outside)} spent had no budget`].filter(Boolean).join(' · ') : '';
  const groups = useMemo(() => categoryGroups(view, budgetCategories, budgets, whole ? month : null), [view, budgetCategories, budgets, whole, month]);

  if (oldReviewLink) return <Navigate to={pathForTab('review')} replace />;

  // A month before the last twelve is shown with the months either side of it.
  const end = month && month < addMonths(thisMonth, -11) ? addMonths(month, 5) : thisMonth;
  const saved = budgeted !== null && budgeted !== undefined && budgets.isSavings(budgeted.id);
  const shopName = shop && (links().brief(keyOf('shop', shop))?.name ?? 'one shop');
  const what = `${saved ? 'put away' : 'spent'}${category ? ` on ${category.label}` : ''}${shopName ? ` at ${shopName}` : ''}`;
  const when = month ? `in ${monthName(month, today)}` : from || to ? 'on the dates chosen' : 'in every month';
  const bills = links().view(keyOf('bills', 'all'))?.share;
  const pick = (next: CategoryPick | null) => change({ category: next });
  /** The cross goes with what it removes, so focus moves to the figure that changed. */
  const letGo = (next: Partial<PaymentFilter>) => { change(next); figure.current?.focus({ preventScroll: true }); };

  return (
    <div className={STACK}>
      <PageHead subtitle={null}>
        <Pill to={pathForTab('review')} label="Review" note={toReview > 0 && toReview.toLocaleString('en-GB')} />
        <Pill to={pathForTab('recurrings')} label="Bills" note={bills && bills.of > bills.value && <>{formatGBP(bills.of - bills.value)}<span className="max-sm:sr-only"> to pay</span></>} />
      </PageHead>

      {exclusionsUnreliable && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">Transfers did not load, so own money moved counts as spending.</p>}

      <div className={cn('grid grid-cols-1 min-w-0 items-start gap-4 lg:gap-6', anySpent && '[@container(min-width:60rem)]:grid-cols-[minmax(0,1fr)_22rem] [@container(min-width:60rem)]:grid-rows-[auto_1fr]')}>
        {anySpent && (
          <section aria-label="Spent" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
            {/* Room for all three lines whichever show, so what is below does not move as it is pressed. */}
            <div className="min-h-28 sm:min-h-24" aria-live="polite">
              <div className="flex flex-wrap items-start justify-between gap-x-3">
                <h2 ref={figure} tabIndex={-1} className={cn(FIGURE, 'text-3xl outline-none')}>{formatGBP(view.total)}</h2>
                <Link to={pathForTab('cash-flow')} className={cn(LINK, 'shrink-0')}>Cash flow →</Link>
              </div>
              <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{what} {when}</p>
              {measured
                ? <p className={cn('text-sm font-medium tabular-nums', measured.spent > measured.total ? 'text-destructive' : 'text-positive')}>{leftText(measured.spent, measured)}</p>
                : view.payments > 1 && <p className="text-sm tabular-nums text-muted-foreground">{formatGBP(view.total / view.payments)} a payment on average</p>}
              {why && <p className="text-xs tabular-nums text-muted-foreground">{why}</p>}
            </div>
            <MonthBars
              tall
              bars={{
                what: saved ? 'Put away' : 'Spent',
                on: month ?? '',
                months: Array.from({ length: 12 }, (_, i) => addMonths(end, i - 11)).map(m => {
                  const limit = budgetIn?.(m);
                  return { month: m, value: view.months.get(m) ?? 0, ...(limit && limit.amount > 0 && { limit: limit.total, over: limit.spent > limit.total }) };
                }),
              }}
              first={months[months.length - 1]}
              today={today}
              // The month already picked lets go of it, for every month at once.
              onPick={next => change(next === month ? { from: null, to: null } : monthRange(next))}
            />
          </section>
        )}

        {anySpent && (
          <div className="grid min-w-0 gap-4 lg:gap-6 [@container(min-width:60rem)]:row-span-2">
            <Categories groups={groups} picked={category} onPick={pick} />
            <Shops shops={view.shops} total={view.shops.reduce((sum, s) => sum + s.amount, 0)} picked={shop} onPick={next => change({ shop: next })} />
            {profiles.length > 1 && <Link to={pathForTab('transfers')} className={cn(LINK, 'px-4 sm:px-6')}>Money between profiles →</Link>}
          </div>
        )}

        <PaymentList
          transactions={matched}
          filter={filter}
          start={start}
          months={months}
          guesses={guesses}
          possibleTransfers={possibleTransfers}
          onChange={change}
        />
      </div>
      {(category || shop) && (
        // Beside the Add button on a phone.
        <div role="group" aria-label="Showing only" className="pointer-events-none sticky bottom-5 z-20 flex flex-wrap gap-2 max-lg:pr-16 lg:justify-center">
          {category && <Picked label={category.label} thing={categoryKey(category.label)} onOpen={openThing} onRemove={() => letGo({ category: null })} />}
          {shop && <Picked label={shopName} thing={keyOf('shop', shop)} onOpen={openThing} onRemove={() => letGo({ shop: null })} />}
        </div>
      )}
    </div>
  );
}

function Pill({ to, label, note }: { to: string; label: string; note?: ReactNode }) {
  return (
    <Button asChild variant="outline" className="h-11 whitespace-nowrap border-transparent bg-card shadow-card max-sm:px-3">
      <Link to={to}>{label}{note && <span className="tabular-nums text-muted-foreground">{note}</span>}</Link>
    </Button>
  );
}

/** Something the page is narrowed to: its name opens its card, the cross lets go of it. */
function Picked({ label, thing, onOpen, onRemove }: { label: string; thing: ThingKey; onOpen: (thing: ThingKey) => void; onRemove: () => void }) {
  return (
    <span className="pointer-events-auto flex min-w-0 max-w-full items-center rounded-full bg-primary text-sm font-medium text-primary-foreground shadow-raised">
      <button type="button" onClick={() => onOpen(thing)} className={cn('min-h-11 min-w-0 truncate rounded-l-full pl-4 pr-1', FOCUS)}>{label}</button>
      <button type="button" onClick={onRemove} aria-label={`Show more than ${label}`} className={cn('grid size-11 shrink-0 place-items-center rounded-full', FOCUS)}><X className="size-4" aria-hidden="true" /></button>
    </span>
  );
}

const ROW = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-sm';
const Amount = ({ amount, share }: { amount: number; share: number | null }) => (
  <>
    <span className="shrink-0 font-bold tabular-nums">{formatGBP(amount)}</span>
    <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{share !== null && `${share}%`}</span>
  </>
);

function Categories({ groups, picked, onPick }: { groups: readonly CategoryGroup[]; picked: CategoryPick | null; onPick: (pick: CategoryPick | null) => void }) {
  return (
    <section aria-label="Categories" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Categories</h2>
        <Link to={pathForTab('budget')} className={LINK}>Edit budgets →</Link>
      </div>
      {groups.length === 0 && <p className="text-sm text-muted-foreground">Nothing spent here.</p>}
      {groups.map(group => (
        <div key={group.key} className="-mx-2 flex min-w-0 flex-col">
          <h3 className="flex items-center gap-3 border-b border-border px-2 pb-1 text-xs text-muted-foreground">
            <span className="flex-1">{group.label}</span>
            <Amount amount={group.spent} share={group.share} />
          </h3>
          <ul>
            {group.rows.map(row => {
              const on = samePick(picked, row.pick);
              const open = on || row.lines.some(line => samePick(picked, line.pick));
              const over = row.budget !== null && group.key !== 'savings' && row.spent > row.budget.total;
              return (
                <li key={row.name}>
                  <button type="button" aria-pressed={on} onClick={() => onPick(on ? null : row.pick)} className={cn('flex w-full min-w-0 flex-col gap-2 rounded-xl px-2 py-2', PRESS, on && 'bg-muted')}>
                    <span className="flex min-h-8 w-full min-w-0 items-center gap-3 text-sm">
                      <ThingFace thing={categoryKey(row.name)} className="size-8" />
                      <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                      <Amount amount={row.spent} share={row.share} />
                    </span>
                    {row.budget && (
                      <span className="flex w-full flex-col gap-1 pl-11">
                        <ShareBar thin value={row.spent} of={row.budget.total} over={over} />
                        <span className={cn('text-xs tabular-nums', over ? 'text-destructive' : 'text-muted-foreground')}>
                          {group.key === 'savings' ? `of ${formatGBP(row.budget.total)} planned` : leftText(row.spent, row.budget)}
                        </span>
                      </span>
                    )}
                  </button>
                  {open && row.lines.length > 0 && (
                    <ul className="pl-9">
                      {row.lines.map(line => {
                        const lineOn = samePick(picked, line.pick);
                        return (
                          <li key={line.name}>
                            <button type="button" aria-pressed={lineOn} onClick={() => onPick(lineOn ? null : line.pick)} className={cn(ROW, PRESS, lineOn && 'bg-muted')}>
                              <span className="min-w-0 flex-1 truncate">{line.name}</span>
                              <Amount amount={line.spent} share={line.share} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Shops({ shops, total, picked, onPick }: { shops: readonly Shop[]; total: number; picked: string | null; onPick: (slug: string | null) => void }) {
  const [shown, setShown] = useState(SHOPS);
  // The one picked is always listed, however little went there.
  const rows = shops.filter((shop, i) => i < shown || shop.slug === picked);
  return (
    <section aria-label="Shops" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Shops</h2>
        <Link to={pathForTab('merchants')} className={LINK}>By year →</Link>
      </div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing spent here.</p>}
      <ul className="-mx-2">
        {rows.map(shop => (
          <li key={shop.slug}>
            <button type="button" aria-pressed={shop.slug === picked} onClick={() => onPick(shop.slug === picked ? null : shop.slug)} className={cn(ROW, 'py-1', PRESS, shop.slug === picked && 'bg-muted')}>
              <ThingFace thing={keyOf('shop', shop.slug)} className="size-8" />
              <span className="min-w-0 flex-1 truncate font-medium">{shop.name}</span>
              <Amount amount={shop.amount} share={total > 0 ? Math.round((shop.amount / total) * 100) : null} />
            </button>
          </li>
        ))}
      </ul>
      {shown < shops.length && <Button type="button" variant="outline" className="h-11" onClick={() => setShown(shown + MORE_SHOPS)}>{Math.min(MORE_SHOPS, shops.length - shown)} more</Button>}
    </section>
  );
}
