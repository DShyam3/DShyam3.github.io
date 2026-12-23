/** What the days-off calendar draws and what a press on it picks. Pure; dates are `YYYY-MM-DD`. */
import type { UserHoliday } from '@/lib/finance';
import { daysLabel, fmtDays, offLabel, type BreakRow, type CalendarDay, type CalendarMonth } from './leave-model';

export interface AgendaItem {
  key: string;
  start: string;
  end: string;
  label: string;
  /** What it costs and gives, in a few words. */
  detail: string;
  kind: 'booked' | 'open' | 'sick' | 'bank';
  row?: BreakRow;
}

export interface Pick {
  start: string;
  end: string;
  /** The booking or suggestion picked. Without one it is a new stretch of days. */
  key?: string;
}

const covers = (item: { start: string; end: string }, iso: string) => iso >= item.start && iso <= item.end;
export const daysOf = (months: readonly CalendarMonth[]): CalendarDay[] => months.flatMap(m => m.days);

/** "4 days of leave and your birthday, 9 off". The birthday day is not taken from the allowance, and each year pays for its own days. */
const costLabel = (row: BreakRow, birthday: number): string => {
  const own = row.leave - birthday;
  const other = row.nextYearLeave ? `${fmtDays(row.nextYearLeave)} from next year` : row.lastYearLeave ? `${fmtDays(row.lastYearLeave)} from last year` : '';
  const cost = [own > 0 && `${daysLabel(own)} of leave`, birthday > 0 && 'your birthday day'].filter(Boolean).join(' and ');
  return `${[cost, other].filter(Boolean).join(', ')}, ${offLabel(row.off, row.extra)}`;
};

/** A year of breaks, sick days and the bank holidays that stand alone, in order. */
export function buildAgenda(rows: readonly BreakRow[], entries: readonly UserHoliday[], months: readonly CalendarMonth[]): AgendaItem[] {
  const breaks = rows.map((row): AgendaItem => ({
    key: row.key,
    start: row.start,
    end: row.end,
    label: row.label,
    detail: costLabel(row, row.bridge ? Number(row.bridge.usesBirthdayDay) : entries.filter(h => h.type === 'birthday' && covers(row, h.startDate)).length),
    kind: row.state,
    row,
  }));
  const booked = breaks.filter(b => b.kind === 'booked');
  // Anything booked that no break covers would otherwise be missing.
  const others = entries
    .filter(h => h.type === 'sick' || !booked.some(b => covers(b, h.startDate)))
    .map((h): AgendaItem => ({
      key: `entry-${h.id}`, start: h.startDate, end: h.endDate, label: h.occasion || 'Leave',
      detail: h.type === 'sick' ? `${daysLabel(h.count)} sick` : h.halfDay ? `½ day of leave, ${h.halfDay === 'pm' ? 'afternoon' : 'morning'}` : `${daysLabel(h.count)} of leave`,
      kind: h.type === 'sick' ? 'sick' : 'booked',
    }));
  const bank = daysOf(months.filter(m => !m.boundary))
    .filter(d => d.bank && !breaks.some(b => covers(b, d.iso)))
    .map((d): AgendaItem => ({ key: `bank-${d.iso}`, start: d.iso, end: d.iso, label: d.bank!, detail: 'Bank holiday', kind: 'bank' }));
  return [...breaks, ...others, ...bank].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** What a day belongs to: something booked or recorded before something suggested. */
export const itemOn = (items: readonly AgendaItem[], iso: string): (AgendaItem & { kind: 'booked' | 'open' | 'sick' }) | undefined => {
  const here = items.filter((item): item is AgendaItem & { kind: 'booked' | 'open' | 'sick' } => item.kind !== 'bank' && covers(item, iso));
  return here.find(item => item.kind === 'sick') ?? here.find(item => item.kind === 'booked') ?? here[0];
};

/** One strip of colour behind days that belong together. */
export interface Band { run: string; look: 'off' | 'half' | 'open' | 'sick' }

/** The strip each day sits on. */
export function buildBands(days: readonly CalendarDay[], items: readonly AgendaItem[]): Map<string, Band> {
  const bands = new Map<string, Band>();
  // The end of a break that belongs to the year beside this one is in no item, so its own days say what it is.
  let beside: CalendarDay[] = [];
  const close = () => {
    const first = beside[0];
    if (!first) return;
    const band: Band = { run: `beside-${first.iso}`, look: beside.some(d => d.kind === 'leave' || d.kind === 'half' || d.kind === 'birthday') ? 'off' : 'open' };
    for (const d of beside) bands.set(d.iso, band);
    beside = [];
  };
  for (const day of days) {
    const item = itemOn(items, day.iso);
    if (item || day.kind === 'sick' || (day.kind === 'free' && !day.around)) {
      close();
      if (item) bands.set(day.iso, { run: item.key, look: item.kind === 'booked' ? 'off' : item.kind });
      else if (day.kind === 'sick') bands.set(day.iso, { run: 'sick', look: 'sick' });
      else if (day.bank) bands.set(day.iso, { run: 'bank', look: 'off' });
    } else beside.push(day);
  }
  close();
  // Half a day is a lighter one of its own, in a break or not.
  for (const day of days) if (day.kind === 'half') bands.set(day.iso, { run: `half-${day.iso}`, look: 'half' });
  return bands;
}

/** The next choice after a press on a day. A booking or suggestion is taken whole; one free day then another is the stretch between. */
export function pressDay(now: Pick | null, iso: string, items: readonly AgendaItem[]): Pick | null {
  if (now && !now.key && now.start === now.end) {
    if (iso === now.start) return null;
    return stretch(now.start, iso);
  }
  const item = itemOn(items, iso);
  // A second press inside the same one means the day itself, so part of a suggestion can be picked on its own.
  return item && item.key !== now?.key ? { start: item.start, end: item.end, key: item.key } : { start: iso, end: iso };
}

export const stretch = (a: string, b: string): Pick => (a <= b ? { start: a, end: b } : { start: b, end: a });

export interface PickedDays {
  /** The unbroken run of days off once these are booked. */
  off: { start: string; end: string; days: number };
  /** Days already booked or recorded as sick, which a new booking would count twice. */
  taken: number;
}

/** What booking a stretch would join up with. Null when it runs past the days on the page. */
export function pickedDays(days: readonly CalendarDay[], { start, end }: Pick): PickedDays | null {
  const from = days.findIndex(d => d.iso === start);
  const to = days.findIndex(d => d.iso === end);
  if (from < 0 || to < from) return null;
  // A half day still has work in it, and a suggestion is not booked yet.
  const off = (d: CalendarDay | undefined) => Boolean(d && (d.weekend || d.bank || d.kind === 'leave' || d.kind === 'birthday'));
  let first = from;
  let last = to;
  while (off(days[first - 1])) first -= 1;
  while (off(days[last + 1])) last += 1;
  return {
    off: { start: days[first]!.iso, end: days[last]!.iso, days: last - first + 1 },
    taken: days.slice(from, to + 1).filter(d => d.kind !== 'free' && d.kind !== 'planned').length,
  };
}

/** "3 days of leave" for a small month's label, and what is suggested in it. */
export const monthLine = (m: CalendarMonth): string => {
  const planned = m.days.filter(d => d.kind === 'planned').length;
  return [m.used > 0 && `${daysLabel(m.used)} booked`, planned > 0 && `${fmtDays(planned)} suggested`].filter(Boolean).join(', ');
};
