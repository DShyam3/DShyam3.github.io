import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { epochDay, isoOfEpochDay } from '@/lib/finance/dates';
import { monthWeeks, type MoneyDay } from '@/lib/finance/money-calendar';
import { cn } from '@/lib/utils';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { PRESS, ThingFace, ThingName } from '../links/pieces';
import { ThingDetails } from '../links/ThingCard';
import { addMonths, dayKey, keyOf, monthName } from '../links/things';
import { dayLabel } from '../today/today-model';
import { CARD, FIGURE, LINK } from '../ui';
import { cellOf, comingUp, dayWords, monthTotal, PAY, payOf, type ComingRow, type DayCell } from './calendar-model';
import { copyPage, turnPage } from './page-turn';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const AHEAD = 11;
const RINGS = 21;
/** What a square stands on. Its logos and number are edged in the same colour, so none of them shows a rim. */
const GROUND = {
  plain: '[--ground:hsl(var(--card))]',
  picked: '[--ground:hsl(var(--well))]',
  off: '[--ground:color-mix(in_srgb,hsl(var(--chart-1))_20%,hsl(var(--card)))]',
  sick: '[--ground:color-mix(in_srgb,hsl(var(--chart-5))_20%,hsl(var(--card)))]',
};
const GBP = { style: 'currency', currency: 'GBP' } as const;
const LOOK: Record<NonNullable<DayCell['figure']>['look'], string> = {
  spent: 'font-bold text-foreground', due: 'text-muted-foreground', late: 'font-bold text-destructive', in: 'font-bold text-positive',
};

/**
 * A wall calendar of money: what went each day, what is due, when pay comes and which days are off. What is coming
 * is listed beside it until a day is pressed, and then what is in that day.
 * The day is in the address, so it can be linked to, and Back comes back to it.
 */
export function MoneyCalendar({ today, only, unavailable }: {
  today: string;
  /** Draws the bills and nothing else. */
  only?: 'bills';
  unavailable?: string | null;
}) {
  const { links, openThing } = useThings();
  const { mockTransactions, allRecurrings } = useFinanceData();
  const [params, setParams] = useSearchParams();
  const asked = params.get('day');
  const thisMonth = today.slice(0, 7);
  const [shown, setShown] = useState(thisMonth);
  const first = useMemo(() => mockTransactions.reduce((min, tx) => (tx.date.slice(0, 7) < min ? tx.date.slice(0, 7) : min), thisMonth), [mockTransactions, thisMonth]);
  const last = addMonths(thisMonth, AHEAD);
  const inReach = (to: string) => to >= first && to <= last;
  const day = asked && epochDay(asked) !== undefined && inReach(asked.slice(0, 7)) ? asked : null;
  const month = day ? day.slice(0, 7) : shown;

  const weeks = useMemo(() => {
    const dates = monthWeeks(month);
    const days = links().days(dates[0]![0]!, dates[5]![6]!);
    return dates.map((_, week) => days.slice(week * 7, week * 7 + 7));
  }, [links, month]);
  const own = useMemo(() => weeks.flat().filter(d => d.date.startsWith(month)), [weeks, month]);
  const cards = useMemo(() => new Set(allRecurrings.filter(bill => bill.paysAccountId).map(bill => bill.id)), [allRecurrings]);
  const total = monthTotal(own, month, today, only, cards);

  const page = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const turning = useRef<{ was: HTMLElement; from: string } | null>(null);
  useLayoutEffect(() => {
    const now = turning.current;
    turning.current = null;
    if (now && now.from !== month && page.current && stage.current) turnPage(stage.current, now.was, page.current, month > now.from);
  }, [month]);
  /** The day the arrow keys have reached. */
  const [cursor, setCursor] = useState<string | null>(null);
  useEffect(() => {
    if (cursor) page.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, month]);

  /** A day, or a month with none picked. `at` is where the arrow keys are, if they are what moved it. */
  const go = (to: string, picked: string | null, at: string | null = null) => {
    setCursor(at);
    if (to !== month && page.current) turning.current = { was: copyPage(page.current), from: month };
    setShown(to);
    if (picked !== day) setParams(now => { if (picked) now.set('day', picked); else now.delete('day'); return now; }, { replace: true, preventScrollReset: true });
  };
  /** Beside the calendar the day fills the panel. Under it, that would be out of sight, so its card opens instead. */
  const beside = () => side.current !== null && side.current.getBoundingClientRect().left > page.current!.getBoundingClientRect().right;
  const press = (date: string) => {
    const to = date.slice(0, 7);
    // In the month it turns to, the pressed day is another square, so focus has to follow it.
    if (beside() && inReach(to)) go(to, date, to === month ? null : date); else openThing(dayKey(date));
  };
  const move = (e: KeyboardEvent<HTMLElement>, date: string, col: number) => {
    const turn = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1 : 0;
    const by = STEP[e.key] ?? (e.key === 'Home' ? -col : e.key === 'End' ? 6 - col : null);
    if (by === null && turn === 0) return;
    e.preventDefault();
    const target = turn ? `${addMonths(date.slice(0, 7), turn)}-01` : isoOfEpochDay(epochDay(date)! + by!);
    if (!inReach(target.slice(0, 7))) return;
    go(target.slice(0, 7), beside() ? target : null, target);
  };
  const close = () => {
    const back = page.current?.querySelector<HTMLElement>(`[data-day="${day}"]`);
    go(month, null);
    back?.focus({ preventScroll: true });
  };
  const tabStop = (cursor?.startsWith(month) ? cursor : day) ?? (month === thisMonth ? today : `${month}-01`);

  if (unavailable) {
    return (
      <section aria-label="Calendar" className={cn(CARD, 'flex flex-col gap-1 p-5 sm:p-6')}>
        <h2 className="text-base font-bold">Calendar</h2>
        <p className="text-sm text-muted-foreground">{unavailable}, so there is nothing to trust here yet.</p>
      </section>
    );
  }

  return (
    // Narrow, the page and the list are cards of their own, so no width goes on a card round a card.
    // The side padding is room for the page's shadow, which the clip would cut.
    <section aria-label="Calendar" className="isolate -mx-4 min-w-0 overflow-x-clip px-4 [container-type:inline-size]">
      <div className={cn('grid gap-6 [@container(min-width:40rem)]:rounded-2xl [@container(min-width:40rem)]:bg-card [@container(min-width:40rem)]:p-6 [@container(min-width:40rem)]:shadow-card', !only && '[@container(min-width:56rem)]:grid-cols-[minmax(0,1fr)_20rem] [@container(min-width:56rem)]:gap-8')}>
        <div className="flex min-w-0 flex-col gap-4">
          <p className="flex flex-col items-center pt-2 text-center">
            <AnimatedNumber value={total.amount} format={GBP} className={cn(FIGURE, 'text-4xl leading-none', '[@container(min-width:40rem)]:text-5xl')} />
            <span aria-live="polite" className="text-balance text-sm text-muted-foreground">{total.words}</span>
          </p>

          <div className="relative mt-2">
            <div ref={page} className="rounded-2xl bg-card shadow-raised">
              <div data-strip className="flex items-center justify-between gap-2 rounded-t-2xl bg-card px-2 pt-4">
                <h2 className="min-w-0 pl-2 text-lg font-bold tracking-tight">
                  <ThingName thing={keyOf('month', month)}>{monthName(month, today)}</ThingName>
                </h2>
                <div className="flex items-center">
                  {month !== thisMonth && <button type="button" onClick={() => go(thisMonth, null, today)} className={cn('min-h-11 rounded-full px-4 text-sm font-medium text-muted-foreground', PRESS)}>Today</button>}
                  {([[-1, 'Previous month', ChevronLeft, month <= first], [1, 'Next month', ChevronRight, month >= last]] as const).map(([by, label, Icon, end]) => (
                    <button key={label} type="button" aria-label={label} aria-disabled={end} onClick={() => { if (!end) go(addMonths(month, by), null); }} className={cn('grid size-11 place-items-center rounded-full aria-disabled:opacity-40', PRESS)}>
                      <Icon className="size-5" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
              <div role="grid" aria-label={`${monthName(month, today)}, day by day`}>
                <div data-strip role="row" className="grid grid-cols-7 bg-card px-1 pb-1 text-center text-xs text-muted-foreground sm:px-2">
                  {WEEK.map(name => <span key={name} role="columnheader">{name}</span>)}
                </div>
                {weeks.map((week, row) => (
                  <div key={row} data-strip role="row" className={cn('grid grid-cols-7 bg-card px-1 pb-1 sm:px-2', row === 5 && 'rounded-b-2xl pb-2')}>
                    {week.map((here, col) => (
                      <DaySquare
                        key={col}
                        day={here}
                        words={dayWords(here, today, only)}
                        cell={cellOf(here, today, only)}
                        off={only ? null : here.off}
                        joins={[col > 0 && week[col - 1]!.off !== null, col < 6 && week[col + 1]!.off !== null]}
                        today={today}
                        inMonth={here.date.startsWith(month)}
                        picked={here.date === day}
                        tabStop={here.date === tabStop}
                        onPick={() => press(here.date)}
                        onKeyDown={e => move(e, here.date, col)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <span aria-hidden="true" className="absolute inset-x-6 -top-2 flex justify-between">
              {Array.from({ length: RINGS }, (_, i) => (
                <span key={i} className={cn('flex-col items-center', i % 2 ? 'hidden [@container(min-width:40rem)]:flex' : 'flex')}>
                  <span className="z-10 h-4 w-1.5 rounded-full bg-gradient-to-r from-muted-foreground/70 via-muted to-muted-foreground/80" />
                  <span className="-mt-1 size-2 rounded-full bg-muted-foreground/40" />
                </span>
              ))}
            </span>
            <div ref={stage} aria-hidden="true" {...{ inert: '' }} className="pointer-events-none absolute inset-0 z-20" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1">
            <Key days={own} today={today} only={only} />
            {!only && <Link to={pathForTab('forecast')} className={LINK}>60-day forecast →</Link>}
          </div>
        </div>

        {(!only || month !== thisMonth) && (
          <div ref={side} className="min-w-0 rounded-2xl bg-card p-4 shadow-card [@container(min-width:40rem)]:rounded-none [@container(min-width:40rem)]:border-t [@container(min-width:40rem)]:border-border [@container(min-width:40rem)]:p-0 [@container(min-width:40rem)]:pt-4 [@container(min-width:40rem)]:shadow-none [@container(min-width:56rem)]:border-l [@container(min-width:56rem)]:border-t-0 [@container(min-width:56rem)]:pl-8 [@container(min-width:56rem)]:pt-1">
            {day
              ? <DayPanel key={day} date={day} today={today} onClose={close} />
              : <Coming rows={comingUp(own, month, today, only)} month={month} today={today} />}
          </div>
        )}
      </div>
    </section>
  );
}

function DaySquare({ day, words, cell, off, joins, today, inMonth, picked, tabStop, onPick, onKeyDown }: {
  day: MoneyDay;
  words: string;
  cell: DayCell;
  off: MoneyDay['off'];
  /** Whether the days beside it in the row are off too. */
  joins: [boolean, boolean];
  today: string;
  inMonth: boolean;
  picked: boolean;
  tabStop: boolean;
  onPick: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}) {
  const { marks, done, late, figure } = cell;
  const isToday = day.date === today;
  const number = Number(day.date.slice(8));
  const many = marks.length > 1;
  const firstBill = marks.find(thing => thing !== payOf(day));
  return (
    <button
      type="button"
      role="gridcell"
      data-day={day.date}
      aria-selected={picked}
      aria-current={isToday ? 'date' : undefined}
      aria-label={words}
      tabIndex={tabStop ? 0 : -1}
      onClick={onPick}
      onKeyDown={onKeyDown}
      className={cn('relative flex h-16 !min-w-0 flex-col items-center gap-1 pt-1 text-center focus-visible:z-10', PRESS, GROUND[off ? (off.sick ? 'sick' : 'off') : picked ? 'picked' : 'plain'], off || picked ? 'bg-[--ground]' : '', !(off && joins[0]) && 'rounded-l-xl', off && joins[1] ? 'shadow-[1px_0_0_var(--ground)]' : 'rounded-r-xl', picked && 'ring-2 ring-inset ring-primary', '[@container(min-width:40rem)]:h-20 [@container(min-width:40rem)]:gap-2')}
    >
      <span aria-hidden="true" className={cn('relative flex h-8 items-center', many && 'flex-col justify-between [@container(min-width:40rem)]:flex-row', '[@container(min-width:40rem)]:h-9')}>
        {marks.length === 0 ? (
          <span className={cn('grid size-8 place-items-center rounded-full text-sm tabular-nums', isToday ? 'bg-primary font-bold text-primary-foreground' : inMonth ? 'font-medium' : 'text-muted-foreground')}>{number}</span>
        ) : (
          <>
            <span className={cn('flex items-center', many && 'gap-px [@container(min-width:40rem)]:gap-1')}>
              {marks.slice(0, marks.length > 2 ? 1 : 2).map(thing => (
                <span key={thing} className={cn(MARK_SHAPE, 'bg-[--ground]', late && thing === firstBill && 'ring-2 ring-destructive')}>
                  <ThingFace thing={thing} className={cn('text-xs', !inMonth && 'opacity-40', many ? 'size-5 [@container(min-width:40rem)]:size-8' : 'size-8 [@container(min-width:40rem)]:size-9')} />
                </span>
              ))}
              {marks.length > 2 && <span className={cn(MARK_SHAPE, 'grid size-5 place-items-center bg-muted text-xs font-medium [@container(min-width:40rem)]:size-8')}>+{marks.length - 1}</span>}
            </span>
            {/* On a phone two logos leave no corner free, so the number goes under them. */}
            <span className={cn('z-20 flex min-w-4 items-center justify-center rounded-full px-1 text-xs font-bold leading-none tabular-nums', many ? 'h-3 [@container(min-width:40rem)]:absolute [@container(min-width:40rem)]:-bottom-1 [@container(min-width:40rem)]:-right-2 [@container(min-width:40rem)]:h-4' : 'absolute -bottom-1 -right-2 h-4', isToday ? 'bg-primary text-primary-foreground' : inMonth ? 'bg-[--ground] text-foreground' : 'bg-[--ground] font-normal text-muted-foreground')}>
              {done && <Check className="hidden size-3 text-positive [@container(min-width:40rem)]:block" strokeWidth={3} />}{number}
            </span>
          </>
        )}
        {day.bankHoliday && <span className="absolute -right-1 -top-1 z-20 size-2 rounded-full bg-chart-2 ring-2 ring-[--ground]" />}
      </span>
      {figure && (
        <span aria-hidden="true" className={cn('whitespace-nowrap text-xs leading-4 tabular-nums', LOOK[figure.look], !inMonth && 'font-normal text-muted-foreground')}>
          {figure.text}
        </span>
      )}
    </button>
  );
}

/** What the marks in this month mean, and only those. */
function Key({ days, today, only }: { days: readonly MoneyDay[]; today: string; only?: 'bills' }) {
  const cells = days.map(d => cellOf(d, today, only));
  const looks = new Set(cells.map(c => c.figure?.look));
  const pound = (look: keyof typeof LOOK, text = '£') => <span className={LOOK[look]}>{text}</span>;
  const entries: [string, boolean, ReactNode][] = [
    [only ? 'paid' : 'spent', looks.has('spent'), pound('spent')],
    ['due', looks.has('due'), pound('due')],
    ['late', looks.has('late'), pound('late')],
    ['in', looks.has('in'), pound('in', '+£')],
    ['bill paid', cells.some(c => c.done), <Check className="size-3 text-positive" strokeWidth={3} />],
    ['pay', !only && days.some(d => d.pay), <ThingFace thing={PAY} className="size-5" />],
    ['day off', !only && days.some(d => d.off && !d.off.sick), <span className="h-4 w-6 rounded-full bg-chart-1/20" />],
    ['sick', !only && days.some(d => d.off?.sick), <span className="h-4 w-6 rounded-full bg-chart-5/20" />],
    ['bank holiday', days.some(d => d.bankHoliday), <span className="size-2 rounded-full bg-chart-2" />],
  ];
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {entries.filter(([, here]) => here).map(([name, , mark]) => (
        <span key={name} className={cn('min-h-5 items-center gap-2', name === 'bill paid' ? 'hidden [@container(min-width:40rem)]:flex' : 'flex')}><span aria-hidden="true" className="flex">{mark}</span>{name}</span>
      ))}
    </p>
  );
}

const ROW_NOTE: Record<ComingRow['look'], string> = { pay: '', due: '', paid: '', late: ', late' };

/** Bills and pay in the order they land. */
function Coming({ rows, month, today }: { rows: readonly ComingRow[]; month: string; today: string }) {
  const { links, openThing } = useThings();
  const over = month < today.slice(0, 7);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-base font-bold">{over ? 'Bills and pay' : 'Coming up'}</h3>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{over ? 'No bills or pay seen.' : 'Nothing left to pay or land.'}</p>}
      <ul className="app-scroll -mx-2 flex flex-col [@container(min-width:56rem)]:max-h-[32rem] [@container(min-width:56rem)]:overflow-y-auto">
        {rows.map(({ key, date, thing, amount, look }) => (
          <li key={key}>
            <button type="button" onClick={() => openThing(thing ?? dayKey(date))} className={cn('flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-sm', PRESS, 'focus-visible:ring-inset')}>
              <ThingFace thing={thing ?? PAY} className="size-9" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{look === 'pay' ? 'Pay' : links().brief(thing!)?.name ?? 'Bill'}</span>
                <span className={cn('truncate text-xs', look === 'late' ? 'text-destructive' : 'text-muted-foreground')}>{date === today ? 'Today' : dayLabel(date)}{ROW_NOTE[look]}</span>
              </span>
              <span className={cn('shrink-0 font-bold tabular-nums', look === 'pay' && 'text-positive')}>{look === 'pay' && '+'}{formatGBP(amount)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The picked day, as its card shows it. */
function DayPanel({ date, today, onClose }: { date: string; today: string; onClose: () => void }) {
  const { links } = useThings();
  const thing = dayKey(date);
  const view = links().view(thing);
  if (!view) return null;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div aria-live="polite" className="flex min-w-0 flex-col">
          <h3 className="text-base font-bold">{date === today ? 'Today' : view.name}</h3>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className={cn(FIGURE, 'text-2xl')}>{view.figure}</span>
            <span className="text-sm text-muted-foreground">{view.note}</span>
          </p>
        </div>
        <button type="button" aria-label="Back to what is coming up" onClick={onClose} className={cn('-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground', PRESS)}><X className="size-4" aria-hidden="true" /></button>
      </div>
      <ThingDetails thing={thing} view={view} today={today} />
    </div>
  );
}
