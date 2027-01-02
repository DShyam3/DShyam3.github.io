import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { afterTyping } from '@/hooks/useChoice';
import { addMonths, toISODate } from '@/lib/finance/dates';
import { cardAccountIdsOf } from '@/lib/finance/people';
import { withoutSavings } from '@/lib/finance/savings-payments';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { useSpendingLedger } from '../../useSpendingLedger';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { categoryInk, MonthBars, NIGHT_BAR, PRESS, ShareBar, ThingFace, ThingName } from '../links/pieces';
import { categoryKey, keyOf, monthName } from '../links/things';
import { PageHead } from '../PageHead';
import { CARD, FIGURE, Leading, LINK, Press, Seg, STACK } from '../ui';
import { SEG_BOX } from '@/components/shared/segments';
import {
  ADDRESS_PARTS, filterAddress, filterPayments, guessedCategories, monthRange, paymentMonths, wholeMonth, wholeYear, yearRange,
  type PaymentFilter, type PaymentWords,
} from './activity-model';
import { yearBefore } from './cash-flow-model';
import { KINDS, PaymentList, SORTS } from './PaymentList';
import { regularsOf } from './regulars';
import { RegularsCard } from './RegularsCard';
import {
  carryText, categoryGroups, changeText, groupPick, justThis, leftText, samePick, spendingView, spends, spentByYear,
  type CategoryGroup, type CategoryPick, type Shop, type YearSpend,
} from './spending-model';

/** The parts of a link that are somebody's words. They are kept with the Back step, and taken out of the address. */
const WORD_PARTS = ['q', 'category', 'shop'];
type Words = PaymentWords;

const SHOPS = 6;
const MORE_SHOPS = 20;

/** Spending: months or years, categories, shops and payments, each narrowed by the others. */
export default function SpendingPage({ possibleTransfers, toReview }: {
  /** Payments Review asks about. */
  possibleTransfers: ReadonlySet<string>;
  /** How many things are waiting in Review. */
  toReview: number;
}) {
  const { mockTransactions: transactions, bankAccounts, spendingLedger, budgetCategories, budgets, paymentSplits, transferExcludedIds, profiles, profileId, dismissedSuggestions } = useFinanceData();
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
  const year = wholeYear(filter.from, filter.to);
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
  const regulars = useMemo(
    () => regularsOf({ ledger: withoutSavings(spendingLedger, budgetCategories), cardIds: cardAccountIdsOf(bankAccounts), dismissed: dismissedSuggestions, today }),
    [spendingLedger, budgetCategories, bankAccounts, dismissedSuggestions, today],
  );
  const firstMonth = months[months.length - 1] ?? thisMonth;
  const firstDay = useMemo(() => transactions.reduce((first, tx) => (tx.date < first ? tx.date : first), today), [transactions, today]);
  // A year still running is measured against the same days of the one before, and only when the records reach back over
  // all of them. A first payment within its first week will do.
  const against = useMemo(() => {
    if (!year) return null;
    const { from: first, to: last } = yearRange(year);
    const before = yearBefore(first, last < today ? last : today);
    if (firstDay > `${before.from.slice(0, 7)}-07`) return null;
    const than = last <= today ? `in ${before.from.slice(0, 4)}` : `by ${formatDayMonth(before.to)} ${before.to.slice(0, 4)}`;
    return changeText(view.total, spendingView(spent, { ...before, category, shop, within }).total, than);
  }, [year, today, firstDay, view.total, spent, category, shop, within]);
  const anySpent = useMemo(() => spent.some(row => !within || within.has(row.payment)), [spent, within]);

  // A budget is for everything in it, so a shop's or a search's share of it is not measured against it.
  const whole = shop === null && within === null;
  const budgeted = category && budgetCategories.find(c => samePick(category, { label: c.name, names: budgets.namesOf(c.id) }));
  /** All of Needs, and all of Wants. */
  const wholes = useMemo(() => (['needs', 'wants'] as const).map(key => groupPick(key, budgetCategories, budgets)).filter(pick => pick.names.length > 0), [budgetCategories, budgets]);
  const isGroup = category !== null && wholes.some(pick => pick.label === category.label && samePick(category, pick));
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
  const when = month ? `in ${monthName(month, today)}` : year ? `in ${year}` : from || to ? 'on the dates chosen' : 'in every month';
  const bills = links().view(keyOf('bills', 'all'))?.share;
  const pick = (next: CategoryPick | null) => change({ category: next });
  /** The button goes with what it lets go of, so focus moves to the figure that changed. */
  const showAll = () => { change({ category: null, shop: null }); figure.current?.focus({ preventScroll: true }); };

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
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div role="group" aria-label="Show by" className={SEG_BOX}>
                {/* Back to the newest month of the year being read. */}
                <Seg on={!year} onClick={() => { if (year) change(monthRange(months.find(m => m.startsWith(year) && m <= thisMonth) ?? latest)); }}>Months</Seg>
                <Seg on={year !== null} onClick={() => { if (!year) change(yearRange((month ?? latest).slice(0, 4))); }}>Years</Seg>
              </div>
              {month && links().brief(keyOf('month', month))
                ? <button type="button" onClick={() => openThing(keyOf('month', month))} className={cn(LINK, 'shrink-0')}>Month in review →</button>
                : <Link to={year ? `${pathForTab('cash-flow')}?range=${year}&show=review` : pathForTab('cash-flow')} className={cn(LINK, 'shrink-0')}>{year ? `${year} in review` : 'Cash flow'} →</Link>}
            </div>
            {/* Room for every line a budgeted month can have, so what is below does not move as the months are pressed. */}
            <div className={cn(measured && 'min-h-28 sm:min-h-24')} aria-live="polite">
              <h2 ref={figure} tabIndex={-1} className={cn(FIGURE, 'font-mono text-3xl outline-none')}>{formatGBP(view.total)}</h2>
              {/* One name to press, and room for a finger between it and a "Show all" that had to go below. */}
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground [overflow-wrap:anywhere] [@media(pointer:coarse)]:gap-y-6">
                <span>
                  {saved ? 'put away' : 'spent'}
                  {category && <> on {shop || isGroup ? <span className="font-medium text-foreground">{category.label}</span> : <ThingName thing={categoryKey(category.label)} className={NAME}>{category.label}</ThingName>}</>}
                  {shopName && <> at <ThingName thing={keyOf('shop', shop)} className={NAME}>{shopName}</ThingName></>} {/* One name to press on the line. */}
                  {month && !category && !shop ? <>in <ThingName thing={keyOf('month', month)} className={NAME}>{monthName(month, today)}</ThingName></> : when}
                </span>
                {(category || shop) && <button type="button" onClick={showAll} className={cn(LINK, '-my-3 underline')}>Show all</button>}
              </p>
              {against && <p className="text-sm font-medium tabular-nums">{against}</p>}
              {measured
                ? <p className={cn('text-sm font-medium tabular-nums', measured.spent > measured.total ? 'text-destructive' : 'text-positive')}>{leftText(measured.spent, measured)}</p>
                : !against && view.payments > 1 && <p className="text-sm tabular-nums text-muted-foreground">{formatGBP(view.total / view.payments)} a payment on average</p>}
              {why && <p className="text-xs tabular-nums text-muted-foreground">{why}</p>}
            </div>
            {year ? (
              <YearBars ink={saved ? 'bg-chart-1' : 'bg-chart-4'} what={saved ? 'Put away' : 'Spent'} years={spentByYear(view.months, firstMonth, thisMonth)} on={year} onPick={next => change(yearRange(next))} />
            ) : <MonthBars
              tall
              // As the month strip on Today: spending is gold, what is put away is teal.
              ink={saved ? 'bg-chart-1' : 'bg-chart-4'}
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
            />}
          </section>
        )}

        {anySpent && (
          <div className="grid min-w-0 gap-4 lg:gap-6 [@container(min-width:60rem)]:row-span-2">
            <Categories groups={groups} wholes={wholes} picked={category} onPick={pick} />
            <Shops shops={view.shops} total={view.shops.reduce((sum, s) => sum + s.amount, 0)} picked={shop} onPick={next => change({ shop: next })} />
            <RegularsCard {...regulars} />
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

/** A name in a line of text. It opens its card, and is tall enough to press without making the line taller. */
const NAME = '-my-3 font-medium text-foreground';

/** A bar for each year, with its amount and its usual month. Pressing one shows that year. */
function YearBars({ ink, what, years, on, onPick }: { ink: string; what: string; years: readonly YearSpend[]; on: string; onPick: (year: string) => void }) {
  const most = Math.max(...years.map(y => y.total));
  return (
    <ul aria-label={`${what} by year`} className="-mx-2 -mb-2">
      {years.map(({ year, total, aMonth }) => (
        <li key={year}>
          <button type="button" aria-pressed={year === on} onClick={() => onPick(year)} className={cn('flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl px-2 py-1 text-sm', PRESS)}>
            <span className={cn('w-9 shrink-0 tabular-nums', year === on && 'font-bold')}>{year}</span>
            <span aria-hidden="true" className="min-w-0 flex-1">
              <span className={cn('block h-5 min-w-1 rounded-r-md transition-colors duration-150', year === on ? 'bg-ribbon' : cn(ink, NIGHT_BAR))} style={{ width: `${most > 0 ? Math.max(0, (total / most) * 100) : 0}%` }} />
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <b className="block">{formatGBP(total)}</b>
              <span className="block text-xs text-muted-foreground">{formatGBP(aMonth)} a month</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const ROW = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-sm';
const Amount = ({ amount, share }: { amount: number; share: number | null }) => (
  <>
    <span className="shrink-0 font-bold tabular-nums">{formatGBP(amount)}</span>
    <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{share !== null && (share === 0 && amount > 0 ? '<1%' : `${share}%`)}</span>
  </>
);

function Categories({ groups, wholes, picked, onPick }: { groups: readonly CategoryGroup[]; wholes: readonly CategoryPick[]; picked: CategoryPick | null; onPick: (pick: CategoryPick | null) => void }) {
  const { links } = useThings();
  return (
    <section aria-label="Categories" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Categories</h2>
        <Link to={pathForTab('budget')} className={LINK}>Edit budgets →</Link>
      </div>
      {groups.length === 0 && <p className="text-sm text-muted-foreground">Nothing spent here.</p>}
      {groups.map(group => (
        <div key={group.key} className="-mx-2 flex min-w-0 flex-col">
          <h3 className="border-b border-border text-xs text-muted-foreground">
            <Group group={group} all={wholes.find(whole => whole.label === group.label)} picked={picked} onPick={onPick}>
              <span className="flex flex-1 items-center gap-1">{group.label}{group.key === 'savings' && <Leading />}</span>
              <Amount amount={group.spent} share={group.share} />
            </Group>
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
                        <ShareBar thin value={row.spent} of={row.budget.total} over={over} ink={categoryInk(links().brief(categoryKey(row.name))?.place)} />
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

/** A group's heading narrows the page to everything in it. What is put away is a goal's, so that heading opens Goals. */
function Group({ group, all, picked, onPick, children }: { group: CategoryGroup; all: CategoryPick | undefined; picked: CategoryPick | null; onPick: (pick: CategoryPick | null) => void; children: ReactNode }) {
  const look = cn('flex min-h-11 w-full items-center gap-3 rounded-xl px-2', PRESS);
  if (group.key === 'savings') return <Press to={pathForTab('goals')} className={look}>{children}</Press>;
  // Money with no budget is other names every month, so there is no one thing to pick.
  if (!all) return <span className="flex min-h-11 items-center gap-3 px-2">{children}</span>;
  const on = samePick(picked, all);
  return <button type="button" aria-pressed={on} onClick={() => onPick(on ? null : all)} className={cn(look, on && 'bg-muted text-foreground')}>{children}</button>;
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
