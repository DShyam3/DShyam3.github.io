import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { UserHoliday } from '@/lib/finance';
import type { OptimalHolidayBridge } from '@/lib/finance/holiday-planner';
import { cn } from '@/lib/utils';
import { PRESS, ThingLink } from '../links/pieces';
import { dayKey } from '../links/things';
import { CARD } from '../ui';
import { buildAgenda, buildBands, daysOf, monthLine, pickedDays, pressDay, stretch, type AgendaItem, type Band, type Pick } from './leave-days';
import {
  bookingPreview, buildBooking, canEditEntry, daysLabel, shortDate, shortWeekday,
  type BookingDraft, type BreakRow, type CalendarDay, type CalendarMonth,
} from './leave-model';
import { useBookLeave, type LeaveLock } from './useBookLeave';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const keyOf = (month: CalendarMonth) => month.days[0]!.iso.slice(0, 7);
const spanLabel = ({ start, end }: { start: string; end: string }) =>
  start === end ? shortWeekday(start) : `${shortWeekday(start)} to ${shortWeekday(end)}`;

const TINT: Record<Band['look'], string> = {
  picked: 'bg-primary',
  booked: 'bg-chart-1/20',
  open: 'border-y border-dashed border-chart-1',
  sick: 'bg-chart-5/25',
};

/** Round only where the run begins and ends. */
function DayFace({ day, band, before, after, small }: { day: CalendarDay; band: Band | null; before: boolean; after: boolean; small?: boolean }) {
  const picked = band?.look === 'picked';
  return (
    <>
      {band && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute inset-x-0', small ? 'inset-y-px' : 'inset-y-1', TINT[band.look],
            !before && cn('rounded-l-full', band.look === 'open' && 'border-l'),
            !after && cn('rounded-r-full', band.look === 'open' && 'border-r'),
          )}
        />
      )}
      {/* A day that costs leave is darker than the weekends and bank holidays it joins up. */}
      {!picked && (day.kind === 'leave' || day.kind === 'half' || day.kind === 'birthday') && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute rounded-full', small ? 'inset-x-0 inset-y-px' : 'inset-x-px inset-y-1',
            day.kind === 'birthday' ? 'bg-chart-4/35' : day.kind === 'leave' ? 'bg-chart-1/35'
              : day.halfDay === 'pm' ? 'bg-gradient-to-r from-transparent from-50% to-chart-1/35 to-50%' : 'bg-gradient-to-l from-transparent from-50% to-chart-1/35 to-50%',
          )}
        />
      )}
      <span
        className={cn(
          'relative grid place-items-center rounded-full tabular-nums', small ? 'h-5 min-w-5 text-xs' : 'size-8 text-sm',
          picked ? 'font-bold text-primary-foreground' : day.kind !== 'free' ? 'font-bold' : day.bank && small ? 'font-bold text-chart-2' : (day.weekend || day.bank) && 'text-muted-foreground',
          day.today && 'ring-2', day.today && (picked ? 'ring-primary-foreground' : 'ring-foreground'),
        )}
      >
        {day.day}
      </span>
      {day.bank && !small && <span aria-hidden="true" className={cn('absolute bottom-2 size-1 rounded-full', picked ? 'bg-primary-foreground' : 'bg-chart-2')} />}
    </>
  );
}

const weeksOf = (month: CalendarMonth): (CalendarDay | null)[][] => {
  const cells: (CalendarDay | null)[] = [...Array.from({ length: month.pad }, () => null), ...month.days];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
};

/**
 * Days off as a calendar to use rather than read: one month open, with what is coming under it and the whole year beside it.
 * Press a day, press another for the stretch between, or drag across. What it would cost and give shows at once.
 */
export function LeaveYear({ asked, paydays, months, rows, entries, remaining, today, lock, onYear, onOptions, onBookBridge, onEdit, onRemove }: {
  /** The day to open on, picked. */
  asked: string | null;
  paydays: ReadonlySet<string>;
  months: CalendarMonth[];
  rows: readonly BreakRow[];
  entries: readonly UserHoliday[];
  /** Days of leave left this year. */
  remaining: number;
  today: string;
  lock: LeaveLock;
  /** A step past either end of the year opens the one beside it. */
  onYear: (by: 1 | -1) => void;
  onOptions: (draft: Partial<BookingDraft>) => void;
  onBookBridge: (bridge: OptimalHolidayBridge) => void;
  onEdit: (entry: UserHoliday) => void;
  onRemove: (id: string) => void;
}) {
  const items = useMemo(() => buildAgenda(rows, entries, months), [rows, entries, months]);
  const days = useMemo(() => daysOf(months), [months]);
  const own = useMemo(() => months.filter(m => !m.boundary), [months]);
  const [wanted, setWanted] = useState((asked ?? today).slice(0, 7));
  const at = Math.max(own.findIndex(m => keyOf(m) === wanted), 0);
  const month = own[at]!;
  const [pick, setPick] = useState<Pick | null>(asked ? { start: asked, end: asked } : null);
  const [view, setView] = useState<'month' | 'year'>('month');
  // A booking edited, removed or just made is no longer the thing that was picked.
  const item = pick?.key ? items.find(i => i.key === pick.key) : undefined;
  const chosen = pick && (!pick.key || item) ? pick : null;

  const whole = useRef<HTMLElement>(null);
  const cameTo = useRef<string | null>(null);
  useEffect(() => {
    // Once: looking at another year and back is not asking for the day again.
    if (!asked || cameTo.current === asked) return;
    // A frame later, because opening a page first sends it to the top.
    const frame = requestAnimationFrame(() => {
      cameTo.current = asked;
      whole.current?.querySelector('[data-pick-bar]')?.scrollIntoView({ block: 'end' });
    });
    return () => cancelAnimationFrame(frame);
  }, [asked]);
  /** The bar goes with the pick, so focus inside it goes to the day it was about. A newer pick stays. */
  const clear = (was: Pick) => {
    const held = document.activeElement;
    if (!held || held === document.body || held.closest('[data-pick-bar]')) {
      const day = whole.current?.querySelector<HTMLElement>(`[data-day="${was.start}"]`) ?? whole.current?.querySelector<HTMLElement>('[data-day][tabindex="0"]');
      day?.focus({ preventScroll: true });
    }
    setPick(now => (now === was ? null : now));
  };

  const bandOn = useMemo(() => buildBands(days, items), [days, items]);
  const band = (day: CalendarDay | null | undefined): Band | null =>
    !day ? null : chosen && day.iso >= chosen.start && day.iso <= chosen.end ? { run: 'picked', look: 'picked' } : bandOn.get(day.iso) ?? null;

  const goTo = (key: string) => {
    setWanted(key);
    if (own.some(m => keyOf(m) === key)) return;
    onYear(key < keyOf(own[0]!) ? -1 : 1);
  };
  const beside = (by: 1 | -1) => {
    const all = months.map(keyOf);
    return all[all.indexOf(keyOf(month)) + by];
  };

  return (
    <section ref={whole} aria-label="Calendar" className={cn(CARD, 'p-4 [container-type:inline-size] sm:p-6')}>
      <div className="grid gap-6 [@container(min-width:56rem)]:grid-cols-[minmax(20rem,25rem)_minmax(0,1fr)] [@container(min-width:56rem)]:gap-10">
        <div className={cn('min-w-0 flex-col gap-4', view === 'year' ? 'hidden [@container(min-width:56rem)]:flex' : 'flex')}>
          <MonthPane
            month={month}
            days={days}
            band={band}
            pick={chosen}
            onPick={setPick}
            onPress={iso => setPick(pressDay(chosen, iso, items))}
            onStep={by => { const key = beside(by); if (key) goTo(key); }}
            onDay={iso => goTo(iso.slice(0, 7))}
            today={today}
            paydays={paydays}
            onYear={() => setView('year')}
          />
          <Key days={month.days} paydays={paydays} />
          <div aria-live="polite">
            {chosen && (item
              ? <PickedItem key={chosen.key} item={item} entries={entries} busy={lock[0]} onClear={() => clear(chosen)} onBookBridge={onBookBridge} onEdit={onEdit} onRemove={onRemove} />
              : <PickedStretch pick={chosen} days={days} remaining={entriesYearHas(own, chosen) ? remaining : null} lock={lock} onClear={() => clear(chosen)} onOptions={onOptions} />)}
          </div>
          <Agenda items={items} from={month.days[0]!.iso} picked={chosen?.key} onPick={next => { setPick(next.kind === 'bank' ? null : { start: next.start, end: next.end, key: next.key }); goTo(next.start < keyOf(own[0]!) ? keyOf(own[0]!) : next.start.slice(0, 7)); }} />
        </div>
        <div className={cn('min-w-0 content-start gap-4', view === 'month' ? 'hidden [@container(min-width:56rem)]:grid' : 'grid')}>
          <div className="grid grid-cols-2 gap-2 [@container(min-width:36rem)]:grid-cols-3 [@container(min-width:80rem)]:grid-cols-4">
            {own.map(m => (
              <SmallMonth key={m.name} month={m} open={m === month} band={band} onOpen={() => { setWanted(keyOf(m)); setView('month'); }} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** The days left are this year's, so they say nothing about a stretch in the next. */
const entriesYearHas = (own: readonly CalendarMonth[], pick: Pick) => pick.start >= own[0]!.days[0]!.iso && pick.end.slice(0, 7) <= keyOf(own[own.length - 1]!);

function MonthPane({ month, days, band, pick, onPick, onPress, onStep, onDay, today, paydays, onYear }: {
  month: CalendarMonth;
  days: readonly CalendarDay[];
  band: (day: CalendarDay | null | undefined) => Band | null;
  pick: Pick | null;
  onPick: (pick: Pick | null) => void;
  onPress: (iso: string) => void;
  onStep: (by: 1 | -1) => void;
  /** Opens the month a day is in. */
  onDay: (iso: string) => void;
  today: string;
  paydays: ReadonlySet<string>;
  /** Where there is only room for one: from the month to the year. */
  onYear: () => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState(today);
  const inMonth = (iso: string) => month.days.some(d => d.iso === iso);
  const tabStop = inMonth(cursor) ? cursor : pick && inMonth(pick.start) ? pick.start : inMonth(today) ? today : month.days[0]!.iso;
  const byKey = useRef(false);
  useEffect(() => {
    if (!byKey.current) return;
    byKey.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, month]);

  // The day before or after, in the next month too: a run cut off by the end of the month is not over.
  const beside = (day: CalendarDay, by: number) => days[days.indexOf(day) + by];

  const move = (e: KeyboardEvent<HTMLElement>, iso: string) => {
    const from = days.findIndex(d => d.iso === iso);
    const weekday = (month.pad + month.days.findIndex(d => d.iso === iso)) % 7;
    const by = STEP[e.key] ?? (e.key === 'Home' ? -weekday : e.key === 'End' ? 6 - weekday : null);
    const page = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1 : 0;
    if (e.key === 'Escape' && pick) { e.stopPropagation(); onPick(null); return; }
    if (by === null && page === 0) return;
    e.preventDefault();
    const target = page !== 0
      ? days.filter(d => d.iso.slice(0, 7) === shiftMonth(iso, page)).find((d, _, list) => d.day === Math.min(Number(iso.slice(8)), list.length))
      : days[from + by!];
    if (!target) return;
    byKey.current = true;
    setCursor(target.iso);
    if (e.shiftKey && page === 0) {
      // Grows from the end the cursor is not on.
      const fixed = !pick || pick.key ? iso : pick.start === iso ? pick.end : pick.end === iso ? pick.start : iso;
      onPick(stretch(fixed, target.iso));
    }
    if (target.iso.slice(0, 7) !== iso.slice(0, 7)) onDay(target.iso);
  };

  // Pressed, and dragged to another day since. A press is left to the click, so keys and screen readers do the same thing.
  const drag = useRef<{ from: string; to: string; moved: boolean } | null>(null);
  const dragTo = (e: PointerEvent) => {
    if (!drag.current || e.buttons === 0) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-day]')?.dataset.day;
    if (!over || over === drag.current.to) return;
    drag.current = { from: drag.current.from, to: over, moved: true };
    onPick(stretch(drag.current.from, over));
  };
  // Let go anywhere, or a later press of Enter would still count as part of the drag.
  useEffect(() => {
    // After the click that a press ends with, which has to know whether this was a drag.
    const end = () => { window.setTimeout(() => { drag.current = null; }); };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 aria-live="polite" className="text-xl font-bold tracking-tight">{month.name}</h2>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onYear} className={cn('min-h-11 rounded-full px-4 text-sm font-medium text-muted-foreground', PRESS, '[@container(min-width:56rem)]:hidden')}>Year</button>
          <button type="button" aria-label="Previous month" onClick={() => onStep(-1)} className={cn('grid size-11 place-items-center rounded-full', PRESS)}><ChevronLeft className="size-5" aria-hidden="true" /></button>
          <button type="button" aria-label="Next month" onClick={() => onStep(1)} className={cn('grid size-11 place-items-center rounded-full', PRESS)}><ChevronRight className="size-5" aria-hidden="true" /></button>
        </div>
      </div>
      <div
        ref={grid}
        role="grid"
        aria-label={`${month.name}. Press a day, or drag across several`}
        aria-multiselectable="true"
        // Sideways drags pick days; up and down still scrolls the page.
        className="touch-pan-y touch-pinch-zoom select-none"
        onPointerMove={dragTo}
      >
        <div role="row" className="grid grid-cols-7 text-center text-xs text-muted-foreground">
          {WEEK.map(w => <span key={w} role="columnheader" className="py-1">{w}</span>)}
        </div>
        <div key={month.name} role="rowgroup" className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
          {weeksOf(month).map((week, i) => (
            <div key={i} role="row" className="grid grid-cols-7">
              {week.map((day, col) => {
                if (!day) return <span key={col} role="gridcell" />;
                const here = band(day);
                return (
                  <button
                    key={day.iso}
                    type="button"
                    role="gridcell"
                    data-day={day.iso}
                    aria-label={paydays.has(day.iso) ? `${day.label}, payday` : day.label}
                    aria-selected={here?.look === 'picked'}
                    tabIndex={day.iso === tabStop ? 0 : -1}
                    onKeyDown={e => move(e, day.iso)}
                    onPointerDown={e => {
                      if (e.button !== 0) return;
                      drag.current = { from: day.iso, to: day.iso, moved: false };
                      // A finger holds on to the day it landed on; let go so the days under it can be read.
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
                    }}
                    onClick={() => {
                      if (drag.current?.moved) return;
                      setCursor(day.iso);
                      onPress(day.iso);
                    }}
                    className={cn('group relative grid h-12 !min-w-0 place-items-center rounded-full outline-none focus-visible:z-10', !here && '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted')}
                  >
                    <DayFace day={day} band={here} before={col > 0 && band(beside(day, -1))?.run === here?.run} after={col < 6 && band(beside(day, 1))?.run === here?.run} />
                    {paydays.has(day.iso) && <span aria-hidden="true" className="absolute right-1/2 top-1 size-2 translate-x-4 rounded-full bg-chart-3 ring-2 ring-card" />}
                    {/* On top of the band, which would cover a ring on the button itself. */}
                    <span aria-hidden="true" className="absolute inset-1 rounded-full ring-ring ring-offset-2 ring-offset-card group-focus-visible:ring-2" />
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const shiftMonth = (iso: string, by: number): string => {
  const [year, month] = iso.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + by, 1)).toISOString().slice(0, 7);
};

/** A month at a glance. Pressing it opens it. */
function SmallMonth({ month, open, band, onOpen }: { month: CalendarMonth; open: boolean; band: (day: CalendarDay | null | undefined) => Band | null; onOpen: () => void }) {
  const line = monthLine(month);
  return (
    <button type="button" aria-pressed={open} aria-label={line ? `${month.name}, ${line}` : month.name} onClick={onOpen} className={cn('flex min-w-0 flex-col gap-2 rounded-xl p-3', PRESS, open && 'bg-well')}>
      <span className="flex w-full items-baseline justify-between gap-2">
        <b className={cn('truncate text-sm', !open && 'font-medium')}>{month.name}</b>
        {month.used > 0 && <span className="shrink-0 text-xs text-muted-foreground">{daysLabel(month.used)}</span>}
      </span>
      <span aria-hidden="true" className="grid w-full grid-cols-7 text-center">
        {weeksOf(month).flat().map((day, i) => {
          if (!day) return <span key={i} />;
          const here = band(day);
          const col = i % 7;
          const cells = month.days;
          return (
            <span key={i} className="relative grid h-6 place-items-center">
              <DayFace small day={day} band={here} before={col > 0 && band(cells[day.day - 2])?.run === here?.run} after={col < 6 && band(cells[day.day])?.run === here?.run} />
            </span>
          );
        })}
      </span>
    </button>
  );
}

const KEY: { name: string; dot: string; shows: (day: CalendarDay) => boolean }[] = [
  { name: 'Leave', dot: 'bg-chart-1/50', shows: d => d.kind === 'leave' || d.kind === 'half' },
  { name: 'Suggested', dot: 'border border-dashed border-chart-1', shows: d => d.kind === 'planned' },
  { name: 'Bank holiday', dot: 'bg-chart-2', shows: d => Boolean(d.bank) },
  { name: 'Birthday', dot: 'bg-chart-4/50', shows: d => d.kind === 'birthday' },
  { name: 'Sick', dot: 'bg-chart-5/50', shows: d => d.kind === 'sick' },
];

/** What the colours in the open month mean, and only those. */
function Key({ days, paydays }: { days: readonly CalendarDay[]; paydays: ReadonlySet<string> }) {
  const shown = [...KEY.filter(k => days.some(k.shows)), ...(days.some(d => paydays.has(d.iso)) ? [{ name: 'Payday', dot: 'bg-chart-3' }] : [])];
  if (shown.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {shown.map(k => <span key={k.name} className="flex items-center gap-2"><span aria-hidden="true" className={cn('size-2 rounded-full', k.dot)} />{k.name}</span>)}
    </p>
  );
}

const BAR: Record<AgendaItem['kind'], string> = { booked: 'bg-chart-1', open: 'border border-dashed border-chart-1', sick: 'bg-chart-5', bank: 'bg-chart-2' };
const STATE: Record<AgendaItem['kind'], string | null> = { booked: null, open: 'Suggested', sick: null, bank: null };

/** What is off from this month on. Pressing one shows it in the calendar. */
function Agenda({ items, from, picked, onPick }: { items: readonly AgendaItem[]; from: string; picked: string | undefined; onPick: (item: AgendaItem) => void }) {
  const ahead = items.filter(item => item.end >= from);
  if (ahead.length === 0) return <p className="border-t border-border pt-4 text-sm text-muted-foreground">Nothing booked from here on. Pick some days above.</p>;
  return (
    <ul aria-label="Coming up" className="app-scroll -mx-2 flex max-h-96 flex-col overflow-y-auto border-t border-border pt-2">
      {ahead.map(item => (
        <li key={item.key}>
          <button type="button" aria-pressed={item.key === picked} onClick={() => onPick(item)} className={cn('flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2', PRESS, 'focus-visible:ring-inset', item.key === picked && 'bg-well')}>
            <span className="w-14 shrink-0 whitespace-nowrap text-xs leading-tight text-muted-foreground"><b className="block text-sm text-foreground">{shortDate(item.start)}</b>{shortWeekday(item.start).split(' ')[0]}</span>
            <span aria-hidden="true" className={cn('h-9 w-1 shrink-0 rounded-full', BAR[item.kind])} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{item.label}</span>
              <span className="truncate text-xs text-muted-foreground">{item.detail}</span>
            </span>
            {STATE[item.kind] && <span className="shrink-0 text-xs text-muted-foreground">{STATE[item.kind]}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Bar({ title, onClear, children }: { title: string; onClear: () => void; children: ReactNode }) {
  return (
    <div data-pick-bar className="flex flex-col gap-3 rounded-2xl bg-well p-4">
      <div className="flex items-start justify-between gap-2">
        <b className="min-w-0 [overflow-wrap:anywhere]">{title}</b>
        <button type="button" aria-label="Clear" onClick={onClear} className={cn('-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground', PRESS)}><X className="size-4" aria-hidden="true" /></button>
      </div>
      {children}
    </div>
  );
}

/** New days: what they cost, what they join up to, and booking them. */
function PickedStretch({ pick, days, remaining, lock, onClear, onOptions }: {
  pick: Pick;
  days: readonly CalendarDay[];
  remaining: number | null;
  lock: LeaveLock;
  onClear: () => void;
  onOptions: (draft: Partial<BookingDraft>) => void;
}) {
  const { ctx, save } = useBookLeave(lock);
  const [saving] = lock;
  const draft: BookingDraft = { kind: 'holiday', start: pick.start, end: pick.end, halfDay: 'am', occasion: '', useBirthday: false };
  const preview = bookingPreview(draft, ctx);
  const refused = buildBooking(draft, ctx, 0);
  const found = pickedDays(days, pick);
  const no = preview.workingDays === 0 ? 'Already off'
    : found && found.taken > 0 ? (pick.start === pick.end ? 'Already booked' : `${found.taken === 1 ? 'One of these days is' : `${found.taken} of these days are`} already booked`)
    : 'title' in refused ? refused.description : null;
  return (
    <Bar title={spanLabel(pick)} onClear={onClear}>
      <p className="-mt-2 text-sm text-muted-foreground">
        {no ?? `${daysLabel(preview.charged)} of leave${found ? `, ${found.off.days} ${found.off.days === 1 ? 'day' : 'days'} off${found.off.days > 1 ? ' in a row' : ''}` : ''}`}
        {!no && remaining !== null && <span className="block">{daysLabel(remaining - preview.charged)} left after</span>}
      </p>
      {pick.start === pick.end && <ThingLink thing={dayKey(pick.start)} className="bg-card" />}
      {preview.workingDays > 0 && (
        <div className="flex gap-2">
          {!no && <Button className="flex-1" disabled={saving} onClick={() => { void save(draft).then(saved => { if (saved) onClear(); }); }}>Book</Button>}
          <Button variant="secondary" className="flex-1 bg-card" disabled={saving} onClick={() => onOptions({ start: pick.start, end: pick.end })}>Options</Button>
        </div>
      )}
    </Bar>
  );
}

/** Something booked, recorded or suggested, and what can be done with it. */
function PickedItem({ item, entries, busy, onClear, onBookBridge, onEdit, onRemove }: {
  item: AgendaItem;
  entries: readonly UserHoliday[];
  busy: boolean;
  onClear: () => void;
  onBookBridge: (bridge: OptimalHolidayBridge) => void;
  onEdit: (entry: UserHoliday) => void;
  onRemove: (id: string) => void;
}) {
  const { row } = item;
  const mine = item.kind === 'open' ? [] : entries.filter(h =>
    (item.key === `entry-${h.id}`) || (row && h.type !== 'sick' && h.startDate <= item.end && h.endDate >= item.start));
  return (
    <Bar title={item.label} onClear={onClear}>
      <p className="-mt-2 text-sm text-muted-foreground">
        {spanLabel(item)}{row && `, back ${row.back}`}
        <span className="block">{item.detail}</span>
      </p>
      {row?.needs && <p className="text-xs text-muted-foreground">Needs {row.needs} booked too.</p>}
      {row?.nearbyTip && <p className="text-xs text-muted-foreground">{row.nearbyTip.reason} ({shortDate(row.nearbyTip.breakStartDate)} – {shortDate(row.nearbyTip.breakEndDate)}).</p>}
      {row?.bridge && <Button disabled={busy} onClick={() => onBookBridge(row.bridge!)}>Book</Button>}
      {row?.altBridge && <Button variant="secondary" className="h-auto min-h-11 whitespace-normal bg-card py-2" disabled={busy} onClick={() => onBookBridge(row.altBridge!)}>Or book {row.alt}</Button>}
      {mine.map(h => (
        <div key={h.id} className="flex flex-wrap items-center gap-2">
          {mine.length > 1 && <span className="min-w-0 flex-1 basis-full text-sm"><span className="[overflow-wrap:anywhere]">{h.occasion || 'Leave'}</span> <span className="text-xs text-muted-foreground">{spanLabel({ start: h.startDate, end: h.endDate })}</span></span>}
          {canEditEntry(h) && <Button variant="secondary" className="flex-1 bg-card" disabled={busy} onClick={() => onEdit(h)}>Edit<span className="sr-only"> {h.occasion || 'leave'}</span></Button>}
          <Button variant="secondary" className="flex-1 bg-card" disabled={busy} onClick={() => onRemove(h.id)}>Remove<span className="sr-only"> {h.occasion || 'leave'}</span></Button>
        </div>
      ))}
    </Bar>
  );
}
