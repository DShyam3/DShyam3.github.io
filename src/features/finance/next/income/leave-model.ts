/**
 * The Leave sub tab's arithmetic: what each calendar day is, what a booking
 * charges, what the plan headline says and how a booking is saved. Pure; the
 * components only draw it. Dates are `YYYY-MM-DD`, handled as UTC calendar days.
 */

import {
  HALF_DAY,
  adjustHolidayCountForBirthday,
  calculateWorkingDaysInRange,
  calendarDays,
  calendarParts,
  findBirthdayDayForHolidayRange,
  findHolidayCoveringDate,
  getLeaveYearBounds,
  hasBirthdaySickOverlap,
  isCountableLeaveRange,
  isHalfDay,
  isoOfEpochDay,
  normalizeLeavePolicy,
  planOptimalHolidays,
  removeHolidayWithBirthdayRestoration,
  resolveBankHolidaysForRange,
  resolveBankHolidaysForYear,
  suggestBetterNearbyDates,
  summariseLeaveRange,
  validateBirthdayLeaveBooking,
  type BirthdayDate,
  type BirthdayLeaveRule,
  type HalfDay,
  type NearbyDateSuggestion,
  type OptimalHolidayBridge,
  type UkHolidayRegion,
  type UserHoliday,
} from '@/lib/finance';
import { summarizeLeaveYear, type LeaveBreak, type LeaveInsightOptions, type LeaveIssue } from '@/lib/finance/leave-insights';
import { SPARE_EXTENSION, type BuyLeaveCostModel, type OptimalHolidayPlan, type OptimalLeaveObjective } from '@/lib/finance/holiday-planner';
import { plannerPrefs, type PlanPrefs } from './plan-prefs';

// --- Display ---------------------------------------------------------------

/** Half days read "½", never "0½": 20.5 is "20½", 0.5 is "½". */
export const fmtDays = (n: number): string => {
  const r = Math.round(n * 2) / 2;
  if (r < 0) return `-${fmtDays(-r)}`;
  const whole = Math.floor(r);
  const half = r % 1 !== 0;
  return whole === 0 && half ? '½' : `${whole}${half ? '½' : ''}`;
};

/** "½ day", "1 day", "20½ days". */
export const daysLabel = (n: number): string => `${fmtDays(n)} ${n > 0 && n <= 1 ? 'day' : 'days'}`;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** 0 = Monday .. 6 = Sunday. */
const weekdayIndex = (iso: string): number => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;

/** "5 Apr". */
export const shortDate = (iso: string): string => {
  const p = calendarParts(iso);
  return p ? `${p.day} ${SHORT_MONTHS[p.month - 1]}` : '';
};

/** "Mon 5 Apr". */
export const shortWeekday = (iso: string): string =>
  calendarParts(iso) ? `${WEEKDAYS[weekdayIndex(iso)].slice(0, 3)} ${shortDate(iso)}` : '';

const dateSpan = (start: string, end: string): string =>
  start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`;

const ratio = (off: number, leave: number): string => (leave > 0 ? `${(off / leave).toFixed(1)}×` : '');

// --- Calendar --------------------------------------------------------------

export type DayKind = 'free' | 'leave' | 'half' | 'planned' | 'birthday' | 'sick';

export interface CalendarDay {
  iso: string;
  day: number;
  kind: DayKind;
  halfDay?: HalfDay;
  weekend: boolean;
  /** Bank holiday name, if it is one. */
  bank: string | null;
  /** A weekend or bank holiday inside a break, booked or suggested. */
  around: boolean;
  today: boolean;
  /** The date and what it is, for assistive tech and hover. */
  label: string;
}

export interface CalendarMonth {
  name: string;
  /** Empty cells before the 1st, Monday first. */
  pad: number;
  days: CalendarDay[];
  /** Leave charged in this month: a day is 1, a half day ½. */
  used: number;
  /** Set on the adjacent prev/next year peek months so the calendar can style them as context. */
  boundary?: 'prev' | 'next';
}

export interface CalendarInput {
  year: number;
  /** 1 = Jan–Dec, 4 = Apr–Mar (UK tax / NHS year), or any start month 1..12. */
  leaveYearStartMonth?: number;
  /** When true, prepend the previous month and append the next month as boundary context. */
  includeBoundaryMonths?: boolean;
  holidays: readonly UserHoliday[];
  /** Bank holiday date to name. */
  bankHolidays: Readonly<Record<string, string>>;
  /** Working days the plan suggests booking. */
  planned: ReadonlySet<string>;
  /** Every break, booked or suggested: the days off they join up. */
  windows: readonly { start: string; end: string }[];
  today: string;
}

const RANK: Record<DayKind, number> = { free: 0, planned: 0, leave: 1, half: 2, birthday: 3, sick: 4 };

const KIND_LABEL: Record<Exclude<DayKind, 'free'>, string> = {
  leave: 'annual leave',
  half: 'half day',
  planned: 'suggested leave',
  birthday: 'birthday day off',
  sick: 'sick day',
};

export function buildCalendar(input: CalendarInput): { months: CalendarMonth[] } {
  const { year, today } = input;
  const startMonth = input.leaveYearStartMonth ?? 1;
  const bounds = getLeaveYearBounds(year, startMonth);
  const bank = new Map(Object.entries(input.bankHolidays));

  type MonthSpec = { year: number; month: number; boundary?: 'prev' | 'next' };
  const monthSpecs: MonthSpec[] = bounds.months.map(m => ({ ...m }));
  if (input.includeBoundaryMonths) {
    const firstM = bounds.months[0];
    const prevMonth = firstM.month === 1 ? { year: firstM.year - 1, month: 12 } : { year: firstM.year, month: firstM.month - 1 };
    const lastM = bounds.months[bounds.months.length - 1];
    const nextMonth = lastM.month === 12 ? { year: lastM.year + 1, month: 1 } : { year: lastM.year, month: lastM.month + 1 };
    monthSpecs.unshift({ ...prevMonth, boundary: 'prev' });
    monthSpecs.push({ ...nextMonth, boundary: 'next' });
  }

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const firstSpec = monthSpecs[0];
  const lastSpec = monthSpecs[monthSpecs.length - 1];
  const lastDaysInMonth = new Date(Date.UTC(lastSpec.year, lastSpec.month, 0)).getUTCDate();
  const first = `${firstSpec.year}-${pad2(firstSpec.month)}-01`;
  const last = `${lastSpec.year}-${pad2(lastSpec.month)}-${pad2(lastDaysInMonth)}`;

  const marks = new Map<string, { kind: DayKind; halfDay?: HalfDay }>();
  for (const h of input.holidays) {
    const type = h.type ?? 'holiday';
    const kind: DayKind = type === 'sick' ? 'sick' : type === 'birthday' ? 'birthday' : isHalfDay(h) ? 'half' : 'leave';
    const start = h.startDate < first ? first : h.startDate;
    const end = h.endDate > last ? last : h.endDate;
    if (start > end) continue;
    for (const d of calendarDays(start, end)) {
      if (d.weekend || bank.has(d.iso)) continue;
      const current = marks.get(d.iso);
      if (!current || RANK[kind] > RANK[current.kind]) marks.set(d.iso, { kind, ...(kind === 'half' ? { halfDay: h.halfDay } : {}) });
    }
  }
  for (const iso of input.planned) if (iso >= first && iso <= last && !marks.has(iso)) marks.set(iso, { kind: 'planned' });

  const around = new Set<string>();
  for (const w of input.windows) {
    const s = calendarParts(w.start);
    const e = calendarParts(w.end);
    if (!s || !e) continue;
    for (let epoch = s.epoch; epoch <= e.epoch; epoch++) around.add(isoOfEpochDay(epoch));
  }

  const months = monthSpecs.map(({ year: my, month: mm, boundary }): CalendarMonth => {
    const mIdx = mm - 1;
    const baseName = MONTHS[mIdx];
    const name = my === year && !boundary ? baseName : `${baseName} ${my}`;
    const count = new Date(Date.UTC(my, mm, 0)).getUTCDate();
    const pad = weekdayIndex(`${my}-${pad2(mm)}-01`);
    let used = 0;
    const days: CalendarDay[] = [];
    for (let d = 1; d <= count; d++) {
      const iso = `${my}-${pad2(mm)}-${pad2(d)}`;
      const wd = (pad + d - 1) % 7;
      const weekend = wd >= 5;
      const mark = marks.get(iso);
      const kind = mark?.kind ?? 'free';
      const bankName = bank.get(iso) ?? null;
      const isAround = around.has(iso);
      if (kind === 'leave') used += 1;
      if (kind === 'half') used += HALF_DAY;
      const parts = [`${WEEKDAYS[wd]} ${d} ${name}`];
      if (kind !== 'free') {
        parts.push(kind === 'half' ? `${KIND_LABEL.half}, ${mark?.halfDay === 'pm' ? 'afternoon' : 'morning'}` : KIND_LABEL[kind]);
      }
      if (bankName) parts.push(`bank holiday, ${bankName}`);
      else if (weekend) parts.push('weekend');
      if (kind === 'free' && isAround && (weekend || bankName)) parts.push('day off within a break');
      if (iso === today) parts.push('today');
      days.push({ iso, day: d, kind, halfDay: mark?.halfDay, weekend, bank: bankName, around: isAround, today: iso === today, label: parts.join(', ') });
    }
    return { name, pad, days, used, ...(boundary ? { boundary } : {}) };
  });
  return { months };
}

// --- Plan your year --------------------------------------------------------

export interface PlanHeadlineInput {
  /** Breaks still to book. */
  openCount: number;
  /** Allowance days those breaks use from this leave year. */
  openLeave: number;
  /** Whether any of those breaks also uses the birthday day off. */
  openBirthday?: boolean;
  /** Allowance days those breaks borrow from next leave year. */
  openNextYearLeave?: number;
  /** Days off those breaks add to what is already booked. */
  openOff: number;
  /** Allowance not yet booked. */
  remaining: number;
  /** Spare days recommended to carry over into next leave year. */
  carryOver?: number;
}

const leaveDaysLabel = (n: number): string => `${fmtDays(n)} ${n > 0 && n <= 1 ? 'leave day' : 'leave days'}`;

export const planHeadline = ({
  openCount,
  openLeave,
  openBirthday = false,
  openNextYearLeave = 0,
  openOff,
  remaining,
  carryOver = 0,
}: PlanHeadlineInput): string => {
  if (openCount > 0) {
    const spare = Math.max(0, remaining - openLeave);
    const nextPart = openNextYearLeave > 0 ? ` (+ ${fmtDays(openNextYearLeave)} from next year)` : '';
    const spend =
      openLeave > 0
        ? `Use ${fmtDays(openLeave)} more ${openLeave === 1 ? 'leave day' : 'leave days'}${openBirthday ? ' + your birthday day' : ''}${nextPart}`
        : openBirthday
          ? `Use your birthday day${nextPart}`
          : `Use 0 leave days${nextPart}`;
    const tail =
      spare <= 0
        ? openLeave > 0
          ? ' — uses your full allowance.'
          : ' — your allowance is already fully booked.'
        : carryOver > 0
          ? spare > carryOver
            ? ` — ${fmtDays(carryOver)} to carry over and ${leaveDaysLabel(spare - carryOver)} still left.`
            : ` — ${leaveDaysLabel(spare)} left to carry over.`
          : ` — ${leaveDaysLabel(spare)} still left.`;
    return `${spend} for ${openOff} more ${openOff === 1 ? 'day' : 'days'} off${tail}`;
  }
  return remaining > 0 ? `All planned. ${leaveDaysLabel(remaining)} left to use as you like.` : 'Your allowance is fully booked.';
};

export interface BreakRow {
  key: string;
  label: string;
  start: string;
  end: string;
  dates: string;
  back: string;
  leave: number;
  /** Days drawn from next leave year when a break crosses the year boundary. */
  nextYearLeave?: number;
  /** Days a booked break that began last leave year took from that year. Its days off count there too. */
  lastYearLeave?: number;
  /** Days off. For an open row, only those no booked break or other open row already gives. */
  off: number;
  /** The open row joins days off that come from elsewhere, so `off` is extra. */
  extra?: boolean;
  /** The open breaks this row joins on to. Without them booked too, the dates shown do not hold. */
  needs?: string;
  ratio: string;
  state: 'booked' | 'open';
  /** The suggestion behind an open row. */
  bridge?: OptimalHolidayBridge;
  /** A cheaper or longer alternative in the same holiday cluster. */
  alt?: string;
  /** The bridge object for `alt`, so it can be booked directly. */
  altBridge?: OptimalHolidayBridge;
  /** For an upcoming booked break, a ±7-day shift that gives a better deal. */
  nearbyTip?: NearbyDateSuggestion;
}

/** "Geneva" and "Geneva (Birthday Day Off)" are one trip. */
const tripName = (occasions: readonly string[]): string =>
  [...new Set(occasions.map(o => o.replace(/\s*\([^)]*\)\s*$/, '').trim() || o))].join(' + ') || 'Leave';

const nextWorkingDay = (iso: string, isOff: (iso: string) => boolean): string => {
  let epoch = (calendarParts(iso)?.epoch ?? 0) + 1;
  while (isOff(isoOfEpochDay(epoch))) epoch++;
  return isoOfEpochDay(epoch);
};

export interface BreakRowsInput {
  breaks: readonly LeaveBreak[];
  /** Booked breaks from an earlier leave year that run into this one. */
  continuing?: readonly LeaveBreak[];
  /** Every candidate the planner weighed, recommended or not. */
  bridges: readonly OptimalHolidayBridge[];
  bankHolidays: Readonly<Record<string, string>>;
  /** Every booking, in this leave year or beside it. */
  existingHolidays: readonly UserHoliday[];
  /** So upcoming booked breaks can check ±7-day improvements. */
  region?: UkHolidayRegion;
  fetchedBankHolidays?: string[];
}

/** "3 off", or "3 more off" when the rest of the break is already counted elsewhere. */
export const offLabel = (off: number, extra = false): string => `${fmtDays(off)}${extra ? ' more' : ''} off`;

const altLabel = (a: OptimalHolidayBridge, off: number): string => {
  const nextYear = a.nextYearLeaveDays ? ` + ${fmtDays(a.nextYearLeaveDays)} next yr` : '';
  const leave = daysLabel(a.workingDaysBooked - (a.nextYearLeaveDays ?? 0));
  return `${dateSpan(a.breakStartDate, a.breakEndDate)}: ${leave}${nextYear} → ${offLabel(off, off < a.totalDaysOff)} (${ratio(off, a.workingDaysBooked)})`;
};

export function buildBreakRows({
  breaks,
  continuing = [],
  bridges,
  bankHolidays,
  existingHolidays,
  region,
  fetchedBankHolidays,
}: BreakRowsInput): BreakRow[] {
  const bank = new Map(Object.entries(bankHolidays));
  const isOff = (iso: string) => weekdayIndex(iso) >= 5 || bank.has(iso);
  const workingDays = (list: readonly UserHoliday[]) =>
    new Set(list.flatMap(h => [...calendarDays(h.startDate, h.endDate)].map(d => d.iso)).filter(iso => !isOff(iso)));
  const bookings = existingHolidays.filter(h => h.type !== 'sick');

  // One that takes no leave from this year has nothing to explain here.
  const carriedOn = new Set(continuing.filter(b => b.leaveDaysInYear > 0));
  const rows: BreakRow[] = [...carriedOn, ...breaks].map(b => {
    const otherYearLeave = b.leaveDays - b.leaveDaysInYear;
    const nearbyTip =
      b.status === 'upcoming' && b.leaveDays >= 1 && !carriedOn.has(b)
        ? suggestBetterNearbyDates({
            startDate: b.startDate,
            endDate: b.endDate,
            region,
            bankHolidays: fetchedBankHolidays,
            existingHolidays,
          }) ?? undefined
        : undefined;
    return {
      key: `booked-${b.startDate}`,
      label: tripName(b.occasions),
      start: b.startDate,
      end: b.endDate,
      dates: dateSpan(b.startDate, b.endDate),
      back: shortWeekday(nextWorkingDay(b.endDate, isOff)),
      leave: b.leaveDaysInYear,
      ...(otherYearLeave > 0 && (carriedOn.has(b) ? { lastYearLeave: otherYearLeave } : { nextYearLeave: otherYearLeave })),
      off: b.daysOff,
      ratio: ratio(b.daysOff, b.leaveDays),
      state: 'booked',
      ...(nearbyTip ? { nearbyTip } : {}),
    };
  });

  // The planner gives each suggestion the length of the whole break it joins. A row counts only the days off that
  // booking it adds, so the rows add up to the plan's headline and a one-day extension does not look like a week off.
  // As in the headline, a booked half day is not a day off.
  const bookedInFull = workingDays(bookings.filter(h => !isHalfDay(h)));
  /** Every day off in the breaks that `days` fall in, when `leave` and `days` are both booked. */
  const daysOffAround = (days: Iterable<string>, leave: ReadonlySet<string>): Set<string> => {
    const own = new Set(days);
    const off = new Set<string>();
    for (const day of own) {
      const epoch = calendarParts(day)?.epoch;
      if (epoch === undefined || off.has(day)) continue;
      off.add(day);
      for (const step of [-1, 1]) {
        for (let at = epoch + step; ; at += step) {
          const iso = isoOfEpochDay(at);
          if (!own.has(iso) && !leave.has(iso) && !isOff(iso)) break;
          off.add(iso);
        }
      }
    }
    return off;
  };
  /** Counts the days off a suggestion adds once `leave` is booked. */
  const gainOver = (leave: ReadonlySet<string>) => {
    const before = daysOffAround(leave, leave);
    return (b: OptimalHolidayBridge) => [...daysOffAround(b.datesToBook, leave)].filter(iso => !before.has(iso)).length;
  };

  const isExtension = (b: OptimalHolidayBridge) => b.tierLabel === SPARE_EXTENSION;
  /** Whether break `a` runs over days that `b` books. */
  const joins = (a: OptimalHolidayBridge, b: OptimalHolidayBridge) =>
    b.datesToBook.some(iso => iso >= a.breakStartDate && iso <= a.breakEndDate);
  const open = bridges.filter(b => b.recommended).sort((a, b) => Number(isExtension(a)) - Number(isExtension(b)));
  const leave = new Set(bookedInFull);
  open.forEach((b, index) => {
    const off = gainOver(leave)(b);
    for (const iso of b.datesToBook) leave.add(iso);
    const needs = open.slice(0, index).filter(o => joins(b, o)).map(o => o.label);

    // An alternative replaces this row, and any extension of it; the other open rows stay. A row that builds on
    // another suggestion offers none: the other ways to book around it are that suggestion's alternatives.
    const others = open.filter(o => o !== b);
    const taken = new Set(others.flatMap(o => o.datesToBook));
    const gain = gainOver(new Set([...bookedInFull, ...others.filter(o => !(isExtension(o) && joins(o, b))).flatMap(o => o.datesToBook)]));
    const overlapping = needs.length > 0 ? [] : bridges
      .filter(
        a =>
          !a.recommended &&
          a.workingDaysBooked > 0 &&
          a.breakStartDate <= b.breakEndDate &&
          a.breakEndDate >= b.breakStartDate &&
          !a.datesToBook.some(iso => taken.has(iso)),
      )
      .map(bridge => ({ bridge, off: gain(bridge) }));
    const value = (a: (typeof overlapping)[number]) => a.off / a.bridge.workingDaysBooked;
    const cheaper = overlapping
      .filter(a => a.bridge.workingDaysBooked < b.workingDaysBooked)
      .sort((x, y) => value(y) - value(x) || x.bridge.workingDaysBooked - y.bridge.workingDaysBooked)[0];
    const own = gain(b);
    const alt = cheaper ?? overlapping.filter(a => a.off > own).sort((x, y) => y.off - x.off || value(y) - value(x))[0];
    rows.push({
      key: `open-${b.id}`,
      label: b.usesBirthdayDay ? `${b.label} (uses your birthday day)` : b.label,
      start: b.breakStartDate,
      end: b.breakEndDate,
      dates: dateSpan(b.breakStartDate, b.breakEndDate),
      back: shortWeekday(b.returnToWorkDate),
      leave: b.leaveDaysRequired + (b.usesBirthdayDay ? 1 : 0),
      ...(b.nextYearLeaveDays && b.nextYearLeaveDays > 0 ? { nextYearLeave: b.nextYearLeaveDays } : {}),
      off,
      ...(off < b.totalDaysOff ? { extra: true } : {}),
      ...(needs.length > 0 ? { needs: needs.join(' and ') } : {}),
      ratio: ratio(off, b.workingDaysBooked),
      state: 'open',
      bridge: b,
      alt: alt ? altLabel(alt.bridge, alt.off) : undefined,
      ...(alt ? { altBridge: alt.bridge } : {}),
    });
  });
  return rows.sort((a, b) => a.start.localeCompare(b.start));
}

export interface CompareInput {
  bookedOff: number;
  bookedLeave: number;
  planOff: number;
  planLeave: number;
  lastOff: number;
  lastLeave: number;
}

export interface CompareBar {
  key: 'booked' | 'plan' | 'last';
  label: string;
  /** 0-100 of the longest bar. */
  pct: number;
  off: string;
  note: string;
}

export function compareBars(i: CompareInput): CompareBar[] {
  const rows: { bar: Omit<CompareBar, 'pct'>; n: number }[] = [
    { n: i.bookedOff, bar: { key: 'booked', label: 'Booked so far', off: `${i.bookedOff} days off`, note: `from ${daysLabel(i.bookedLeave)}` } },
  ];
  if (i.planLeave > i.bookedLeave) {
    rows.push({ n: i.planOff, bar: { key: 'plan', label: 'With this plan', off: `${i.planOff} days off`, note: `from ${daysLabel(i.planLeave)} (${ratio(i.planOff, i.planLeave)})` } });
  }
  if (i.lastLeave > 0) {
    rows.push({ n: i.lastOff, bar: { key: 'last', label: 'Last year', off: `${i.lastOff} days off`, note: `from ${daysLabel(i.lastLeave)} (${ratio(i.lastOff, i.lastLeave)})` } });
  }
  const max = Math.max(...rows.map(r => r.n), 1);
  return rows.map(r => ({ ...r.bar, pct: Math.round((r.n / max) * 100) }));
}

export const lastYearLine = (
  last: { leaveDays: number; daysOff: number; efficiency: number | null; best: { daysOff: number } | null } | null,
): string => {
  if (!last || last.leaveDays <= 0) return 'Last year: no leave booked.';
  const best = last.best ? ` The best plan for ${daysLabel(last.leaveDays)} gave ${last.best.daysOff}.` : '';
  return `Last year: ${daysLabel(last.leaveDays)} gave ${last.daysOff} days off (${last.efficiency?.toFixed(1)}×).${best}`;
};

export const bestValueLine = (breaks: readonly LeaveBreak[]): string | null => {
  const best = breaks.filter(b => b.leaveDays > 0).sort((a, b) => b.efficiency - a.efficiency)[0];
  return best ? `Best value so far: ${tripName(best.occasions)}, ${best.efficiency.toFixed(1)}×.` : null;
};

export const checksLine = (issues: readonly LeaveIssue[]): string => {
  if (issues.length === 0) return 'Checks: nothing counts twice; no dates end before they start.';
  const text = issues.map(i =>
    i.kind === 'duplicate' ? `${i.occasions.join(' and ')} overlap by ${daysLabel(i.days)}`
      : i.kind === 'invalid-range' ? `${i.occasions.join(', ')} end${i.occasions.length === 1 ? 's' : ''} before it starts`
        : `${daysLabel(i.over)} over your allowance`);
  return `Checks: ${text.join('; ')}.`;
};

// --- Booking ---------------------------------------------------------------

export type BookingKind = 'holiday' | 'half' | 'sick' | 'birthday';

export interface BookingDraft {
  kind: BookingKind;
  start: string;
  end: string;
  halfDay: HalfDay;
  occasion: string;
  useBirthday: boolean;
}

export interface BookingContext {
  existing: readonly UserHoliday[];
  region: UkHolidayRegion;
  fetchedBankHolidays: string[];
  birthdayEnabled: boolean;
  birthdayRule: BirthdayLeaveRule;
  birthday: BirthdayDate | null;
}

/** Bank holidays for the range and for the year it starts in. */
const bankFor = (start: string, end: string, ctx: BookingContext): string[] => {
  const year = calendarParts(start)?.year;
  return [...new Set([
    ...resolveBankHolidaysForRange(start, end, ctx.region, ctx.fetchedBankHolidays),
    ...(year ? resolveBankHolidaysForYear(year, ctx.region, ctx.fetchedBankHolidays).dates : []),
  ])];
};

export interface BookingPreview {
  valid: boolean;
  workingDays: number;
  weekendDays: number;
  bankHolidayDates: string[];
  /** The birthday day this range could carry, if any. */
  eligibleBirthday: string | null;
  /** A birthday entry already inside the range: it is kept, and not charged twice. */
  coveredBirthday: UserHoliday | undefined;
  attachBirthday: boolean;
  /** Days taken from the allowance. */
  charged: number;
}

export function bookingPreview(draft: BookingDraft, ctx: BookingContext): BookingPreview {
  const end = draft.kind === 'holiday' || draft.kind === 'sick' ? draft.end : draft.start;
  const valid = isCountableLeaveRange(draft.start, end);
  const bank = valid ? bankFor(draft.start, end, ctx) : [];
  const summary = summariseLeaveRange(valid ? draft.start : '', valid ? end : '', bank);
  const wd = summary.workingDays;
  const year = calendarParts(draft.start)?.year ?? 0;
  const eligibleBirthday = valid && ctx.birthdayEnabled && draft.kind === 'holiday' && wd > 1
    ? findBirthdayDayForHolidayRange(draft.start, end, year, ctx.birthdayRule, ctx.birthday, bank)
    : null;
  const coveredBirthday = valid && draft.kind === 'holiday'
    ? ctx.existing.find(h => h.type === 'birthday' && h.startDate >= draft.start && h.startDate <= end)
    : undefined;
  const attachBirthday = draft.useBirthday && !!eligibleBirthday && !coveredBirthday;
  const charged =
    draft.kind === 'half' ? HALF_DAY
      : draft.kind !== 'holiday' ? 0
        : coveredBirthday ? Math.max(0, wd - coveredBirthday.count)
          : attachBirthday ? wd - 1 : wd;
  return { valid, workingDays: wd, weekendDays: summary.weekendDays, bankHolidayDates: summary.bankHolidayDates, eligibleBirthday, coveredBirthday, attachBirthday, charged };
}

/** "6 working days, skipping 2 weekend days and 1 bank holiday (31 May)." */
export function describeRange(p: Pick<BookingPreview, 'workingDays' | 'weekendDays' | 'bankHolidayDates'>): string {
  const skipped: string[] = [];
  if (p.weekendDays > 0) skipped.push(`${p.weekendDays} weekend ${p.weekendDays === 1 ? 'day' : 'days'}`);
  const bh = p.bankHolidayDates.length;
  if (bh > 0) skipped.push(`${bh} bank ${bh === 1 ? 'holiday' : 'holidays'} (${p.bankHolidayDates.map(shortDate).join(', ')})`);
  return `${p.workingDays} working ${p.workingDays === 1 ? 'day' : 'days'}${skipped.length ? `, skipping ${skipped.join(' and ')}` : ''}.`;
}

export type BookingResult =
  | { ok: true; holidays: UserHoliday[]; occasion: string; note: string }
  | { ok: false; title: string; description: string };

const fail = (title: string, description: string): BookingResult => ({ ok: false, title, description });

/**
 * Days carried into a leave year from the one before, as that year's own page
 * counts them: up to the policy's cap, and only once the year before used some
 * of its allowance.
 */
export const carryInFrom = (before: { allowanceUsed: number; remaining: number } | null, maxCarryOverDays: number): number =>
  !before || maxCarryOverDays <= 0 || before.allowanceUsed <= 0 ? 0 : Math.min(maxCarryOverDays, Math.max(0, before.remaining));

/** Bank holidays a leave year's page uses: the years it spans and one either side. */
export function bankHolidaysAround(
  year: number,
  endYear: number,
  region: UkHolidayRegion,
  fetchedDates?: string[],
  fetchedMap?: Record<string, string>,
): { dates: string[]; map: Record<string, string> } {
  const map: Record<string, string> = {};
  const dates: string[] = [];
  for (const y of new Set([year - 1, year, endYear, endYear + 1])) {
    const resolved = resolveBankHolidaysForYear(y, region, fetchedDates, fetchedMap);
    for (const d of resolved.dates) {
      if (!map[d]) dates.push(d);
      map[d] = resolved.map[d] || 'Bank Holiday';
    }
  }
  dates.sort();
  return { dates, map };
}

/** Everything a leave year's plan depends on apart from the year itself. */
export interface LeavePlanInputs extends Omit<LeaveInsightOptions, 'year' | 'carriedInDays' | 'bankHolidays' | 'bankHolidaysMap' | 'region' | 'holidays'> {
  region: UkHolidayRegion;
  holidays: UserHoliday[];
  /** The leave year holding today: it plans from today, and years before it are not planned. */
  thisLeaveYear: number;
  optimizeFor: OptimalLeaveObjective;
  buyLeaveCost?: BuyLeaveCostModel;
  prefsFor: (year: number) => PlanPrefs;
}

/**
 * A leave year's plan, as its own page draws it: that year's preferences, the
 * days carried in from the year before and its bank holidays. The months shown
 * either side of a year come from this same call, so they always agree with
 * the neighbouring year's page.
 */
export function planLeaveYear(year: number, inputs: LeavePlanInputs): OptimalHolidayPlan {
  const { thisLeaveYear, optimizeFor, buyLeaveCost, prefsFor, ...summaryOptions } = inputs;
  const policy = normalizeLeavePolicy(inputs.policy);
  const { endYear } = getLeaveYearBounds(year, policy.leaveYearStartMonth);
  const bank = bankHolidaysAround(year, endYear, inputs.region, inputs.fetchedBankHolidays, inputs.fetchedBankHolidaysMap);
  return planOptimalHolidays({
    year, region: inputs.region, annualAllowance: inputs.allowance, bankHolidays: bank.dates, bankHolidaysMap: bank.map,
    existingHolidays: inputs.holidays, birthdayLeaveEnabled: inputs.birthdayLeaveEnabled,
    birthdayLeaveRule: inputs.birthdayLeaveRule, birthday: inputs.birthday,
    asOfDate: year === thisLeaveYear ? inputs.asOf : undefined,
    policy, carriedInDays: carryInFrom(summarizeLeaveYear({ ...summaryOptions, year: year - 1 }), policy.maxCarryOverDays),
    buyLeaveCost, optimizeFor, ...plannerPrefs(prefsFor(year)),
  });
}

/** The recommended breaks of the leave years either side of `year`, for drawing their dates near its edges. */
export function neighbourBreaks(year: number, inputs: LeavePlanInputs): OptimalHolidayBridge[] {
  const recommended = (y: number) => planLeaveYear(y, inputs).bridges.filter(b => b.recommended);
  return [...(year - 1 >= inputs.thisLeaveYear ? recommended(year - 1) : []), ...recommended(year + 1)];
}

/**
 * Whether the booking form can change this entry without losing anything. It
 * books a half day only as annual leave, so a half-day sick or birthday entry
 * would come back as a full day: those are removed and booked again instead.
 */
export const canEditEntry = (h: UserHoliday): boolean => !h.halfDay || (h.type ?? 'holiday') === 'holiday';

/** The form for a booked entry, so editing starts from what is booked. */
export const draftFromHoliday = (h: UserHoliday): BookingDraft => ({
  kind: h.type === 'sick' ? 'sick' : h.type === 'birthday' ? 'birthday' : h.halfDay ? 'half' : 'holiday',
  start: h.startDate,
  end: h.endDate,
  halfDay: h.halfDay ?? 'am',
  occasion: h.occasion,
  useBirthday: false,
});

/**
 * The booking context for editing an entry: the entry is taken out, so it
 * neither clashes with nor counts against itself, and a birthday day off it
 * held goes back to its leave as a removal would.
 */
export const contextWithout = (ctx: BookingContext, id: string): BookingContext => ({
  ...ctx,
  existing: removeHolidayWithBirthdayRestoration([...ctx.existing], id),
});

/**
 * buildBooking for an edit, against `contextWithout`: the entry is saved again
 * under its own id. With its dates and kind unchanged it keeps the count it was
 * stored with, so renaming an older entry does not recount it. Moving leave off
 * a birthday day off it held is refused, rather than leaving that day behind.
 */
export function rebuildBooking(draft: BookingDraft, ctx: BookingContext, idSeed: number, editing: UserHoliday): BookingResult {
  const end = draft.kind === 'holiday' || draft.kind === 'sick' ? draft.end : draft.start;
  // Only annual leave hosts a birthday day off.
  const stranded = (editing.type ?? 'holiday') === 'holiday' && ctx.existing.find(h =>
    h.type === 'birthday' && h.id !== editing.id
    && h.startDate >= editing.startDate && h.startDate <= editing.endDate
    && !(h.startDate >= draft.start && h.startDate <= end));
  if (stranded) {
    return fail('Birthday day off inside this leave', `Your birthday day off on ${shortDate(stranded.startDate)} is inside this leave. Move or remove it first.`);
  }
  const was = draftFromHoliday(editing);
  const same = draft.kind === was.kind && draft.start === was.start && end === was.end && (draft.kind !== 'half' || draft.halfDay === was.halfDay);
  const result = buildBooking(draft, ctx, idSeed, same);
  if (!result.ok) return result;
  return {
    ...result,
    holidays: result.holidays.map(h => (h.id === `hol_${idSeed}` ? { ...h, id: editing.id, ...(same ? { count: editing.count } : {}) } : h)),
  };
}

/** The saved list for a new booking: every existing entry kept, the booking
 *  added in the shape the old tracker saves, a birthday attached the same way. */
const bookingDaysBetween = (start: string, end: string, ctx: BookingContext): number =>
  calculateWorkingDaysInRange(start, end, bankFor(start, end, ctx));

/** `sameDays`: an entry keeping its days, which may already overlap another and must still take a new name. */
export function buildBooking(draft: BookingDraft, ctx: BookingContext, idSeed: number, sameDays = false): BookingResult {
  const { kind, start } = draft;
  const end = kind === 'holiday' || kind === 'sick' ? draft.end : start;
  if (!start || !end) return fail('Missing dates', 'Start and end dates are required.');
  if (end < start) return fail('Last day is before the first', 'Pick a last day on or after the first day.');
  if (!isCountableLeaveRange(start, end)) return fail('Check the dates', 'Pick dates from 1900 onwards, no more than two years apart.');

  const p = bookingPreview(draft, ctx);
  const existing = [...ctx.existing];
  if (p.workingDays === 0) return fail('No working days', 'That range is all weekend and bank holidays, so there is nothing to book.');
  const year = calendarParts(start)!.year;
  const type = kind === 'half' ? 'holiday' : kind;
  const halfDay = kind === 'half' ? draft.halfDay : undefined;

  // Two halves of one day are two bookings; anything else on the same working day would be counted twice.
  const twice = kind === 'birthday' || sameDays ? undefined : existing.find(h =>
    h.type !== 'birthday' && (h.type === 'sick') === (kind === 'sick')
    && !(halfDay && h.halfDay && h.halfDay !== halfDay)
    && h.startDate <= end && h.endDate >= start
    && bookingDaysBetween(h.startDate > start ? h.startDate : start, h.endDate < end ? h.endDate : end, ctx) > 0);
  if (twice) return fail(kind === 'sick' ? 'Already recorded' : 'Already booked', `"${twice.occasion}" is on ${dateSpan(twice.startDate, twice.endDate)}. Edit or remove it, or pick other days.`);

  if (kind === 'birthday') {
    const taken = existing.find(h => h.type === 'birthday' && calendarParts(h.startDate)?.year === year);
    if (taken) return fail('Birthday day off already booked', `You already have a birthday day off on ${shortDate(taken.startDate)} for ${year}.`);
    const v = validateBirthdayLeaveBooking(start, end, year, ctx.birthdayRule, ctx.birthday, bankFor(start, end, ctx));
    if (!v.valid) return fail('Outside birthday window', v.reason || 'Choose an eligible working day for your birthday day off.');
  }
  if (p.coveredBirthday && p.workingDays < 2) {
    return fail('Birthday day off already booked', `${shortDate(p.coveredBirthday.startDate)} is already your birthday day off. Choose at least two working days.`);
  }
  const host = kind === 'birthday' ? findHolidayCoveringDate(existing, start) : undefined;
  if (host && calculateWorkingDaysInRange(host.startDate, host.endDate, bankFor(host.startDate, host.endDate, ctx)) < 2) {
    return fail('Day already booked as leave', `"${host.occasion}" is a single day of annual leave on that date. Edit or remove it first.`);
  }

  const count = halfDay ? HALF_DAY : kind === 'birthday' ? 1 : kind === 'sick' ? p.workingDays : p.charged;
  const occasion = draft.occasion.trim() || (kind === 'sick' ? 'Sick Leave' : kind === 'birthday' ? 'Birthday Day Off' : 'Leave');
  const saved: UserHoliday = { id: `hol_${idSeed}`, startDate: start, endDate: end, occasion, count, type, ...(halfDay ? { halfDay } : {}) };
  const attached: UserHoliday | undefined = p.attachBirthday && p.eligibleBirthday
    ? { id: `hol_bday_${idSeed}_1`, startDate: p.eligibleBirthday, endDate: p.eligibleBirthday, occasion: `${occasion} (Birthday Day Off)`, count: 1, type: 'birthday' }
    : undefined;

  if (hasBirthdaySickOverlap(existing, saved)) return fail('Birthday and sick leave overlap', 'Choose a different day or half day, or edit the existing entry first.');
  if (attached && hasBirthdaySickOverlap(existing, attached)) return fail('Day already recorded as sick leave', 'Turn off the birthday option or edit the sick entry first.');

  let list = [...existing, saved];
  let note = '';
  if (host) {
    const hostCount = adjustHolidayCountForBirthday(host.count, count, true);
    if (hostCount === null) return fail('Check the leave count', 'Not enough annual leave to attach this birthday.');
    list = list.map(h => (h.id === host.id ? { ...h, count: hostCount } : h));
    note = ` Attached to "${host.occasion}", which now uses ${fmtDays(hostCount)}d annual leave.`;
  }
  if (p.coveredBirthday) note = ` Kept your birthday day off on ${shortDate(p.coveredBirthday.startDate)}.`;
  if (attached) list.push(attached);
  return { ok: true, holidays: list, occasion, note };
}
