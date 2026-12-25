import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { epochDay, isoOfEpochDay } from '@/lib/finance/dates';
import { monthWeeks } from '@/lib/finance/money-calendar';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { PRESS, ThingFace, ThingName } from '../links/pieces';
import { ThingDetails } from '../links/ThingCard';
import { addMonths, dayKey, keyOf, monthName } from '../links/things';
import { dayLabel } from '../today/today-model';
import { CARD, FIGURE, LINK } from '../ui';
import { cellOf, comingUp, dayWords, isWeekend, monthTotal, PAY, payOf, shadeDays, type ComingRow, type DayCell } from './calendar-model';
import { DayFace, DayMarks, HeadButton, Key, MonthHead, SQUARE, STEP, Swatch, WeekDays } from './parts';

const AHEAD = 11;
const GBP = { style: 'currency', currency: 'GBP' } as const;
const LOOK: Record<NonNullable<DayCell['figure']>['look'], string> = {
  spent: 'font-bold text-foreground', due: 'text-muted-foreground', late: 'font-bold text-destructive', in: 'font-bold text-positive', expected: 'text-muted-foreground',
};

/**
 * A month of money: what went each day, what is due, when pay comes and which days are off. What is coming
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
  const cells = own.map(d => cellOf(d, today, only));
  const cards = useMemo(() => new Set(allRecurrings.filter(bill => bill.paysAccountId).map(bill => bill.id)), [allRecurrings]);
  const total = monthTotal(own, month, today, only, cards);

  const page = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  /** The day the arrow keys have reached. */
  const [cursor, setCursor] = useState<string | null>(null);
  useEffect(() => {
    if (cursor) page.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, month]);

  /** A day, or a month with none picked. `at` is where the arrow keys are, if they are what moved it. */
  const go = (to: string, next: string | null, at: string | null = null) => {
    setCursor(at);
    setShown(to);
    if (next !== picked) setParams(now => { if (next) now.set('day', next); else now.delete('day'); return now; }, { replace: true, preventScrollReset: true });
  };
  /** Beside the calendar the day fills the panel. Under it, that would be out of sight, so its card opens instead. */
  const beside = () => side.current !== null && side.current.getBoundingClientRect().left > page.current!.getBoundingClientRect().right;
  const press = (date: string) => {
    if (beside()) go(month, date); else openThing(dayKey(date));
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
    const back = page.current?.querySelector<HTMLElement>(`[data-day="${picked}"]`);
    go(month, null);
    back?.focus({ preventScroll: true });
  };
  const tabStop = (cursor?.startsWith(month) ? cursor : picked) ?? (month === thisMonth ? today : `${month}-01`);

  const has = (look: keyof typeof LOOK) => cells.some(c => c.figure?.look === look);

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
      <div className={cn('grid grid-cols-1 gap-4 lg:gap-6', !only && '[@container(min-width:56rem)]:grid-cols-[minmax(0,1fr)_20rem] [@container(min-width:56rem)]:gap-8')}>
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <MonthHead title={<ThingName thing={keyOf('month', month)}>{monthName(month, today)}</ThingName>} onStep={by => go(addMonths(month, by), null)} ends={[month <= first, month >= last]}>
              {month !== thisMonth && <HeadButton onClick={() => go(thisMonth, null, today)}>Today</HeadButton>}
            </MonthHead>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <AnimatedNumber value={total.amount} format={GBP} className={cn(FIGURE, 'text-2xl')} />
              <span aria-live="polite" className="text-sm text-muted-foreground">{total.words}</span>
            </p>
          </div>

          <div ref={page} role="grid" aria-label={`${monthName(month, today)}, day by day`} className="-mx-2">
            <WeekDays />
            {weeks.map((week, row) => (
              <div key={row} role="row" className="grid grid-cols-7">
                {week.map((day, col) => {
                  if (!day.date.startsWith(month)) return <span key={col} role="gridcell" />;
                  const cell = cellOf(day, today, only);
                  const look = shade.get(day.date) ?? null;
                  // A run stops at the end of the month, where the next one takes it up.
                  const like = (by: number) => { const other = week[col + by]; return look !== null && other !== undefined && other.date.startsWith(month) && look !== 'half' && shade.get(other.date) === look; };
                  const pay = payOf(day);
                  return (
                    <button
                      key={col}
                      type="button"
                      role="gridcell"
                      data-day={day.date}
                      aria-selected={day.date === picked}
                      aria-current={day.date === today ? 'date' : undefined}
                      aria-label={dayWords(day, today, only)}
                      tabIndex={day.date === tabStop ? 0 : -1}
                      onClick={() => press(day.date)}
                      onKeyDown={e => move(e, day.date, col)}
                      className={cn(SQUARE, 'min-h-[4.5rem] justify-start pb-2')}
                    >
                      <DayFace
                        number={Number(day.date.slice(8))}
                        look={look}
                        joins={[like(-1), like(1)]}
                        picked={day.date === picked ? [false, false] : null}
                        today={day.date === today}
                        quiet={isWeekend(day.date) || day.bankHoliday !== null}
                      />
                      {cell.figure && <span aria-hidden="true" className={cn('whitespace-nowrap text-xs leading-4 tabular-nums', LOOK[cell.figure.look])}>{cell.figure.text}</span>}
                      <DayMarks
                        marks={cell.marks}
                        fades={day.pay?.landed === false ? pay : null}
                        late={cell.late ? cell.marks.find(thing => thing !== pay) : undefined}
                        done={cell.done}
                      />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <Key
              entries={[
                [only ? 'paid' : 'spent', has('spent'), <span className={LOOK.spent}>£</span>],
                ['due', has('due'), <span className={LOOK.due}>£</span>],
                ['late', has('late'), <span className={LOOK.late}>£</span>],
                ['in', has('in'), <span className={LOOK.in}>+£</span>],
                ['bill paid', cells.some(c => c.done), <Check className="size-3 text-positive" strokeWidth={3} />, 'hidden [@container(min-width:40rem)]:flex'],
                ['pay', !only && own.some(d => d.pay?.landed), <ThingFace thing={PAY} className="size-5" />],
                ['pay expected', !only && own.some(d => d.pay?.landed === false), <ThingFace thing={PAY} className="size-5 opacity-50" />],
                ['day off', own.some(d => shade.get(d.date) === 'off'), <Swatch look="off" />],
                ['half day off', own.some(d => shade.get(d.date) === 'half'), <Swatch look="half" />],
                ['sick', own.some(d => shade.get(d.date) === 'sick'), <Swatch look="sick" />],
              ]}
            />
            {!only && <Link to={pathForTab('forecast')} className={LINK}>60-day forecast →</Link>}
          </div>
        </div>

        {(!only || month !== thisMonth) && (
          <div ref={side} className="min-w-0 border-t border-border pt-4 [@container(min-width:56rem)]:border-l [@container(min-width:56rem)]:border-t-0 [@container(min-width:56rem)]:pl-8 [@container(min-width:56rem)]:pt-1">
            {picked
              ? <DayPanel key={picked} date={picked} today={today} onClose={close} />
              : <Coming rows={comingUp(own, month, today, only)} month={month} today={today} />}
          </div>
        )}
      </div>
    </section>
  );
}

const ROW_NOTE: Record<ComingRow['look'], string> = { pay: '', expected: ', expected', due: '', paid: '', late: ', late' };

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
                <span className="truncate font-medium">{look === 'pay' || look === 'expected' ? 'Pay' : links().brief(thing!)?.name ?? 'Bill'}</span>
                <span className={cn('truncate text-xs', look === 'late' ? 'text-destructive' : 'text-muted-foreground')}>{date === today ? 'Today' : dayLabel(date)}{ROW_NOTE[look]}</span>
              </span>
              <span className={cn('shrink-0 font-bold tabular-nums', look === 'pay' && 'text-positive')}>{(look === 'pay' || look === 'expected') && '+'}{formatGBP(amount)}</span>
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
