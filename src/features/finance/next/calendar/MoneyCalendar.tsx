import { useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { Check } from 'lucide-react';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useChoice } from '@/hooks/useChoice';
import { addMonths, epochDay, isoOfEpochDay } from '@/lib/finance/dates';
import { monthWeeks } from '@/lib/finance/money-calendar';
import { withoutSavings } from '@/lib/finance/savings-payments';
import { detectSubscriptionLifecycles, subscriptionPayments } from '@/lib/finance/subscription-lifecycle';
import { cn } from '@/lib/utils';
import { EmployerOrgsContext } from '../../employer-logo';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { useMerchantLogos } from '../../useMerchantLogos';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { PRESS, ThingFace, ThingName } from '../links/pieces';
import { dayKey, keyOf, monthName, splitKey, type ThingKey } from '../links/things';
import { dayLabel } from '../today/today-model';
import { CARD, FIGURE, Leading, LINK, OpenRow, Press, TitleLink } from '../ui';
import { cellOf, dayWords, dueNext, isWeekend, logoOf, monthLists, monthTotal, PAY, shadeDays, stackOf, type ComingRow, type DayCell } from './calendar-model';
import { CalendarFeed } from './CalendarFeed';
import { DayBubble, Dim } from './DayBubble';
import { DayFace, DayMarks, HeadButton, Key, MoneyRow, MonthHead, ROW_NOTE, SQUARE, STEP, Swatch, WeekDays } from './parts';

const AHEAD = 11;
/** How many of the biggest purchases may be listed. The first is the usual one; the choice stays on this device. */
const TOPS = ['5', '10', '20', '50'];
const TOP_KEY = 'finance:biggest-purchases';
const storedTop = () => {
  try { return TOPS.find(top => top === localStorage.getItem(TOP_KEY)) ?? TOPS[0]!; } catch { return TOPS[0]!; }
};
const GBP = { style: 'currency', currency: 'GBP' } as const;
const LOOK: Record<NonNullable<DayCell['figure']>['look'], string> = {
  spent: 'font-bold text-foreground', due: 'text-muted-foreground', late: 'font-bold text-destructive', in: 'font-bold text-positive', expected: 'text-muted-foreground',
};

/**
 * A month of money: what went each day, what is due, when pay comes and which days are off, with what is due next
 * beside it, and the month's other bills, pay and largest payments folded to a line each (listed in full with `only`). A pressed day opens as a bubble over the month.
 * The day is in the address, so it can be linked to, and Back closes it.
 */
export function MoneyCalendar({ today, only, unavailable }: {
  today: string;
  /** Draws the bills and nothing else. */
  only?: 'bills';
  unavailable?: string | null;
}) {
  const { links, openThing } = useThings();
  const { mockTransactions, allRecurrings, spendingLedger, budgetCategories } = useFinanceData();
  const logos = useMerchantLogos();
  const orgs = useContext(EmployerOrgsContext);
  const [params, setParams] = useSearchParams();
  const asked = params.get('day');
  const thisMonth = today.slice(0, 7);
  const [shown, setShown] = useState(thisMonth);
  const first = useMemo(() => mockTransactions.reduce((min, tx) => (tx.date.slice(0, 7) < min ? tx.date.slice(0, 7) : min), thisMonth), [mockTransactions, thisMonth]);
  const last = addMonths(thisMonth, AHEAD);
  const inReach = (to: string) => to >= first && to <= last;
  const picked = asked && epochDay(asked) !== undefined && inReach(asked.slice(0, 7)) ? asked : null;
  const month = picked ? picked.slice(0, 7) : shown;

  const { weeks, own, shade } = useMemo(() => {
    const dates = monthWeeks(month);
    const days = links().days(dates[0]![0]!, dates[5]![6]!);
    return {
      weeks: dates.map((_, week) => days.slice(week * 7, week * 7 + 7)).filter(week => week.some(d => d.date.startsWith(month))),
      own: days.filter(d => d.date.startsWith(month)),
      // Worked out before the weeks outside the month go: leave starting on the 1st takes in the weekend before it.
      shade: only ? new Map<string, never>() : shadeDays(days),
    };
  }, [links, month, only]);
  const logo = (thing: ThingKey) => {
    const name = links().mark(thing);
    return logoOf(splitKey(thing)?.kind === 'account' ? { name: null, bank: name ?? undefined } : { name, ...links().money(thing) }, logos, orgs);
  };
  const cards = useMemo(() => new Set(allRecurrings.filter(bill => bill.paysAccountId).map(bill => bill.id)), [allRecurrings]);
  const total = monthTotal(own, month, today, only, cards);
  // What is still to pay is on Bills. What was spent is that month's payments. A month ahead has no page of its own.
  const totalTo = only || month > thisMonth ? undefined : month < thisMonth ? links().view(keyOf('month', month))?.page.to : pathForTab('recurrings');
  const paymentOf = useMemo(() => { const byId = new Map(spendingLedger.map(tx => [tx.id, tx])); return (id: string) => byId.get(id); }, [spendingLedger]);
  const cells = new Map(own.map(d => {
    const cell = cellOf(d, today, only);
    const bought = only ? [] : d.payments.filter(id => (paymentOf(id)?.amount ?? 0) > 0 && !d.bills.some(bill => bill.paymentId === id)).map(id => keyOf('payment', id));
    return [d.date, { ...cell, marks: stackOf(cell, logo, bought) }] as const;
  }));
  const everyday = useMemo(() => ({
    ledger: withoutSavings(spendingLedger, budgetCategories),
    repeated: new Set([
      ...detectSubscriptionLifecycles(subscriptionPayments(spendingLedger), today).subscriptions.flatMap(s => s.paymentIds),
      ...links().repeats().flatMap(repeat => repeat.candidate.payments.map(tx => tx.id)),
    ]),
  }), [links, spendingLedger, budgetCategories, today]);

  // A card already open, as after Back, keeps the focus until it closes. One opened from the bubble lies over it.
  const state = useLocation().state as { cards?: unknown[]; dayPressed?: boolean } | null;
  const covered = Boolean(state?.cards?.length);
  const navigate = useNavigate();
  const [up, setUp] = useState<string | null>(null);
  const open = covered && up !== picked ? null : picked;
  const openDay = own.find(d => d.date === open);

  const page = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);
  /** The way the month last moved, for the way it slides in. */
  const [turn, setTurn] = useState(0);
  /** The day the arrow keys have reached. */
  const [cursor, setCursor] = useState<string | null>(null);
  if (up !== open) {
    setUp(open);
    // Closed by Back too: the focus returns to its day, in the month that was open.
    if (up && !picked) { setCursor(up); setShown(up.slice(0, 7)); }
  }
  useEffect(() => {
    // Not while a bubble is open: it takes the focus back.
    if (cursor && !open) page.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, month, open]);

  /** A day, or a month with none picked. `at` is where the arrow keys are, if they are what moved it. */
  const go = (to: string, next: string | null, at: string | null = null) => {
    setCursor(at);
    setShown(to);
    if (to !== month) setTurn(to > month ? 1 : -1);
    if (next !== picked) {
      setParams(now => { if (next) now.set('day', next); else now.delete('day'); return now; }, {
        // The first day pressed is a step for Back to take. From one day to another is not.
        replace: picked !== null, preventScrollReset: true, state: { ...state, dayPressed: next !== null && (picked === null || state?.dayPressed) },
      });
    }
  };
  const move = (e: KeyboardEvent<HTMLElement>, date: string, col: number) => {
    const turn = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1 : 0;
    const by = STEP[e.key] ?? (e.key === 'Home' ? -col : e.key === 'End' ? 6 - col : null);
    if (by === null && turn === 0) return;
    e.preventDefault();
    const target = turn ? `${addMonths(date.slice(0, 7), turn)}-01` : isoOfEpochDay(epochDay(date)! + by!);
    if (!inReach(target.slice(0, 7))) return;
    go(target.slice(0, 7), null, target);
  };
  // A step back takes a moment, and a second one would leave the page.
  const leaving = useRef(false);
  useEffect(() => { leaving.current = false; }, [picked]);
  const close = () => {
    if (!state?.dayPressed) return go(month, null, picked);
    if (!leaving.current) navigate(-1);
    leaving.current = true;
  };
  /** The days and the buttons beside the month's name are under the dimmed page, so the one that was pressed is found by where it is. */
  const pressThrough = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
    const under = [...page.current!.closest('section')!.querySelectorAll<HTMLElement>('[data-day], h2 + div button')].find(el => {
      const at = el.getBoundingClientRect();
      return x >= at.left && x < at.right && y >= at.top && y < at.bottom;
    });
    const day = under?.dataset.day;
    byKey.current = false;
    if (day && day !== picked) go(month, day); else if (picked) close(); else if (!day) under?.click();
  };
  // The dimmed page still takes presses while it fades, with what it was given when it began to.
  const press = useRef(pressThrough);
  press.current = pressThrough;
  const tabStop = (cursor?.startsWith(month) ? cursor : picked) ?? (month === thisMonth ? today : `${month}-01`);

  const drawn = [...cells.values()];
  const has = (look: keyof typeof LOOK) => drawn.some(c => c.figure?.look === look);
  const faded = drawn.flatMap(c => c.fades.filter(thing => c.marks.includes(thing)));
  const usual = faded.find(thing => splitKey(thing)?.kind !== 'payslip');

  if (unavailable) {
    return (
      <section aria-label="Calendar" className={cn(CARD, 'flex flex-col gap-1 p-4 sm:p-6')}>
        <h2 className="text-base font-bold">Calendar</h2>
        <p className="text-sm text-muted-foreground">{unavailable}, so there is nothing to trust here yet.</p>
      </section>
    );
  }

  return (
    <section aria-label="Calendar" className={cn(CARD, 'min-w-0 p-4 [container-type:inline-size] sm:p-6')}>
      <div className={cn('grid grid-cols-1 gap-4 lg:gap-6', !only && '[@container(min-width:56rem)]:grid-cols-[minmax(0,1fr)_21rem] [@container(min-width:56rem)]:gap-8')}>
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <MonthHead title={<ThingName thing={keyOf('month', month)}>{monthName(month, today)}</ThingName>} onStep={by => go(addMonths(month, by), null)} ends={[month <= first, month >= last]}>
              {month !== thisMonth && <HeadButton onClick={() => go(thisMonth, null, today)} className="hidden [@container(min-width:14rem)]:block">Today</HeadButton>}
            </MonthHead>
            {/* On a phone the words have a line of their own, one long, so longer ones do not push the month down. */}
            <p className="flex flex-col items-start [@container(min-width:40rem)]:flex-row [@container(min-width:40rem)]:items-baseline [@container(min-width:40rem)]:gap-2">
              <Press to={totalTo} className={cn(LINK, 'mt-0 gap-1 text-foreground')}>
                <AnimatedNumber value={total.amount} format={GBP} className={cn(FIGURE, 'text-2xl')} />
                {totalTo && <><span className="sr-only">, open {month < thisMonth ? 'its payments' : 'Bills'}</span><Leading /></>}
              </Press>
              <span aria-live="polite" className="text-xs text-muted-foreground [@container(min-width:19rem)]:text-sm">{total.words}</span>
            </p>
          </div>

          <div ref={page} role="grid" aria-label={`${monthName(month, today)}, day by day`} className="-mx-2">
            <WeekDays />
            {/* One height for every month, so nothing under it moves when the month does. */}
            <div
              key={month}
              role="rowgroup"
              className={cn(
                'grid min-h-[30rem] auto-rows-fr [@container(min-width:40rem)]:min-h-[33rem]',
                turn !== 0 && ['animate-in fade-in-0 duration-150 ease-[var(--ease-out-strong)]', turn > 0 ? 'motion-safe:slide-in-from-right-6' : 'motion-safe:slide-in-from-left-6'],
              )}
            >
              {weeks.map((week, row) => (
                <div key={row} role="row" className="grid grid-cols-7">
                  {week.map((day, col) => {
                    if (!day.date.startsWith(month)) return <span key={col} role="gridcell" />;
                    const cell = cells.get(day.date)!;
                    const look = shade.get(day.date) ?? null;
                    // A run stops at the end of the month, where the next one takes it up.
                    const like = (by: number) => { const other = week[col + by]; return look !== null && other !== undefined && other.date.startsWith(month) && look !== 'half' && shade.get(other.date) === look; };
                    return (
                      <button
                        key={col}
                        type="button"
                        role="gridcell"
                        data-day={day.date}
                        aria-selected={day.date === picked}
                        aria-haspopup="dialog"
                        aria-current={day.date === today ? 'date' : undefined}
                        aria-label={dayWords(day, today, only)}
                        tabIndex={day.date === tabStop ? 0 : -1}
                        onClick={e => { byKey.current = e.detail === 0; go(month, day.date); }}
                        onKeyDown={e => move(e, day.date, col)}
                        // Six weeks fit the height of five with nothing between the lines.
                        className={cn(SQUARE, 'justify-start', weeks.length > 5 ? 'gap-0' : 'pb-2')}
                      >
                        <DayFace
                          number={Number(day.date.slice(8))}
                          look={look}
                          joins={[like(-1), like(1)]}
                          picked={null}
                          today={day.date === today}
                          quiet={isWeekend(day.date) || day.bankHoliday !== null}
                        />
                        {cell.figure && <span aria-hidden="true" className={cn('whitespace-nowrap text-xs leading-4 tabular-nums', LOOK[cell.figure.look])}>{cell.figure.text}</span>}
                        <DayMarks
                          marks={cell.marks}
                          fades={cell.fades}
                          late={cell.late}
                          done={cell.done}
                        />
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <Key
              entries={[
                [only ? 'paid' : 'spent', has('spent'), <span className={LOOK.spent}>£</span>],
                ['due', has('due'), <span className={LOOK.due}>£</span>],
                ['late', has('late'), <span className={LOOK.late}>£</span>],
                ['in', has('in'), <span className={LOOK.in}>+£</span>],
                ['bill paid', drawn.some(c => c.done), <Check className="size-3 text-positive" strokeWidth={3} />, 'hidden [@container(min-width:40rem)]:flex'],
                ['pay', !only && own.some(d => d.pay?.landed), <ThingFace thing={PAY} className="size-5" />],
                [usual ? 'expected' : 'pay expected', faded.length > 0, <ThingFace thing={usual ?? PAY} className="size-5 text-xs opacity-50" />],
                ['day off', own.some(d => shade.get(d.date) === 'off'), <Swatch look="off" />],
                ['half day off', own.some(d => shade.get(d.date) === 'half'), <Swatch look="half" />],
                ['sick', own.some(d => shade.get(d.date) === 'sick'), <Swatch look="sick" />],
              ]}
            />
            {!only && (
              <span className="flex flex-wrap gap-4">
                <CalendarFeed />
                <Link to={pathForTab('forecast')} className={LINK}>60-day forecast →</Link>
              </span>
            )}
          </div>
        </div>

        {(!only || month !== thisMonth) && <Lists rows={monthLists(own, month, today, { ...everyday, only })} month={month} today={today} bills={!only} />}
      </div>

      <AnimatePresence
        initial={false}
        // A day pressed while its bubble was leaving can lose the focus to it.
        onExitComplete={() => { if (cursor && !open && document.activeElement === document.body) page.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus(); }}
      >
        {openDay && <Dim key="dim" onPress={e => press.current(e)} />}
        {openDay && <DayBubble key={openDay.date} day={openDay} today={today} grid={page} byKey={byKey.current} paymentOf={paymentOf} onClose={close} />}
      </AnimatePresence>
    </section>
  );
}

/** A list that scrolls by itself beside the month. */
const SCROLLS = 'app-scroll min-w-0 [@container(min-width:56rem)]:-mx-2 [@container(min-width:56rem)]:overflow-y-auto [@container(min-width:56rem)]:px-2';

const FOLDS = /^[a-z,]+$/;

/** On Today, what is due next, and the rest of the month's bills, pay and largest payments a line each. Bills lists its bills in full. */
function Lists({ rows: { coming, been, largest }, month, today, bills }: { rows: ReturnType<typeof monthLists>; month: string; today: string; bills: boolean }) {
  const { links } = useThings();
  const [top, setTop] = useState(storedTop);
  const chooseTop = (next: string) => {
    setTop(next);
    try { localStorage.setItem(TOP_KEY, next); } catch { /* Storage may be off: kept for this visit only. */ }
  };
  const [shown, setShown] = useChoice<string>('show', FOLDS, '');
  const open = shown.split(',').filter(Boolean);
  const toggle = (key: string) => setShown((open.includes(key) ? open.filter(other => other !== key) : [...open, key]).join());
  const purchases = largest.slice(0, Number(top));
  const over = month < today.slice(0, 7);
  const all = links().view(keyOf('month', month))?.page.to;
  // Bills shows this month and the ones ahead, so a month gone by has nothing to open there.
  const billsPath = bills && !over ? pathForTab('recurrings') : undefined;
  const nothing = coming.length + been.length + largest.length === 0;
  const { next, later } = dueNext(coming);
  const beenTitle = over ? 'Bills and pay' : 'Paid so far';
  const fold = (key: string, title: string, count: number, children: ReactNode) => count > 0 && (
    <OpenRow
      open={open.includes(key)}
      onToggle={() => toggle(key)}
      face={<span className="flex items-baseline justify-between gap-3 text-sm"><span className="font-bold">{title}</span><span className="tabular-nums text-muted-foreground">{count}</span></span>}
    >
      {children}
    </OpenRow>
  );
  return (
    <div className="relative min-w-0 border-t border-border pt-4 [@container(min-width:56rem)]:border-l [@container(min-width:56rem)]:border-t-0">
      {/* Beside the month it is as tall as the month, and an opened list scrolls. */}
      <div className={cn(SCROLLS, 'flex flex-col gap-4 [@container(min-width:56rem)]:absolute [@container(min-width:56rem)]:inset-0 [@container(min-width:56rem)]:mx-0 [@container(min-width:56rem)]:pl-8')}>
        {nothing && <p className="text-sm text-muted-foreground">{over ? 'No bills or pay seen.' : 'Nothing left to pay or land.'}</p>}
        {!bills ? (
          <>
            <List title="Coming up" rows={coming} today={today} />
            <List title={beenTitle} rows={been} today={today} />
          </>
        ) : (
          <>
            <List title="Coming up" to={billsPath} opens="Bills" rows={next} today={today} />
            {later.length + been.length + purchases.length > 0 && (
              <ul className="shrink-0">
                {fold('coming', 'Later', later.length, <Rows rows={later} today={today} />)}
                {fold('been', beenTitle, been.length, (
                  <>
                    {billsPath && <Link to={billsPath} className={cn(LINK, 'my-0')}>Bills →</Link>}
                    <Rows rows={been} today={today} />
                  </>
                ))}
                {fold('largest', 'Biggest purchases', purchases.length, (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {all && <Link to={`${all}&kind=out&sort=largest`} className={cn(LINK, 'my-0')}>Every payment →</Link>}
                      {largest.length > Number(TOPS[0]) && (
                        <Select value={top} onValueChange={chooseTop}>
                          <SelectTrigger aria-label="How many to show" className="!min-h-11 w-auto shrink-0 gap-1 rounded-full border-transparent bg-transparent px-2 tabular-nums text-muted-foreground"><SelectValue /></SelectTrigger>
                          <SelectContent>{TOPS.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                        </Select>
                      )}
                    </div>
                    <Rows rows={purchases} today={today} />
                  </>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Rows({ rows, today }: { rows: readonly ComingRow[]; today: string }) {
  return (
    <ul className="-mx-2">
      {rows.map(row => (
        <li key={row.key}><MoneyRow row={row} line={[row.date === today ? 'Today' : dayLabel(row.date), ROW_NOTE[row.look]].filter(Boolean).join(', ')} /></li>
      ))}
    </ul>
  );
}

function List({ title, to, opens, rows, today }: { title: string; to?: string; opens?: string; rows: readonly ComingRow[]; today: string }) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={title} className="flex min-w-0 shrink-0 flex-col gap-2">
      <h3 className="text-base font-bold"><TitleLink to={to} opens={opens}>{title}</TitleLink></h3>
      <Rows rows={rows} today={today} />
    </section>
  );
}
