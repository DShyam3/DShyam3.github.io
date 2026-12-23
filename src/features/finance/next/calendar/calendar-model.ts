/** What the money calendar shows: a square, the total over it, and the list beside it. Pure. */
import { dueOn, type DayBill, type MoneyDay } from '@/lib/finance/money-calendar';
import { formatGBP } from '../../utils/calculations';
import { axisMoney } from '../income/overview-model';
import { keyOf, monthName, type ThingKey } from '../links/things';
import { dayLabel } from '../today/today-model';

export interface DayCell {
  /** Logos that take the number's place: pay, then late, due and paid bills. */
  marks: ThingKey[];
  /** Everything marked here has been settled. */
  done: boolean;
  late: boolean;
  figure: { text: string; look: 'spent' | 'due' | 'late' | 'in' | 'expected' } | null;
}

/** Any payslip key draws the pay sign, for pay with no payslip to open. */
export const PAY: ThingKey = keyOf('payslip', '');
export const payOf = (day: MoneyDay): ThingKey | null => (day.pay ? (day.pay.payslipId ? keyOf('payslip', day.pay.payslipId) : PAY) : null);
const sum = (bills: readonly DayBill[]): number => bills.reduce((all, b) => all + Math.round(b.amount * 100), 0) / 100;

/** £42, £1.2k or £12k: a square on a phone is 48px wide. */
const short = (amount: number): string =>
  amount > 0 && amount < 0.5 ? '<£1' : amount >= 10_000 ? `£${Math.round(amount / 1000)}k` : axisMoney(amount);

export function cellOf(day: MoneyDay, today: string, only?: 'bills'): DayCell {
  const due = dueOn(day);
  const late = day.bills.some(b => b.state === 'late');
  const bills = [...new Set(day.bills.map(b => keyOf('bill', b.billId)))];
  const marks = only || !day.pay ? bills : [payOf(day)!, ...bills];
  const gone = only ? sum(day.bills) - due : day.out;
  return {
    marks,
    done: marks.length > 0 && due === 0 && day.date <= today && (only !== undefined || !day.pay || day.pay.landed),
    late,
    figure: late ? { text: short(due), look: 'late' }
      : day.pay && !only ? { text: `+${short(day.pay.amount)}`, look: day.pay.landed ? 'in' : 'expected' }
      : due > 0 ? { text: short(due), look: 'due' }
      : gone > 0 ? { text: short(gone), look: 'spent' }
      : day.in > 0 && !only ? { text: `+${short(day.in)}`, look: 'in' } : null,
  };
}

/**
 * The one figure over a month: what is left to pay in it, or what it came to. `days` are that month's alone.
 * `cards` are the bills that pay off a card, named because the month's money leaves them out.
 */
export function monthTotal(days: readonly MoneyDay[], month: string, today: string, only?: 'bills', cards: ReadonlySet<string> = new Set()): { amount: number; words: string } {
  const name = monthName(month, today);
  const add = (of: (day: MoneyDay) => number) => days.reduce((all, day) => all + Math.round(of(day) * 100), 0) / 100;
  if (month < today.slice(0, 7)) {
    return only ? { amount: add(d => sum(d.bills) - dueOn(d)), words: `paid in ${name}` } : { amount: add(d => d.out), words: `spent in ${name}` };
  }
  const toCards = add(d => sum(d.bills.filter(b => b.state !== 'paid' && cards.has(b.billId))));
  const words = month === today.slice(0, 7) ? `still to pay in ${name}` : `due in ${name}`;
  return { amount: add(dueOn), words: toCards > 0 ? `${words}, ${formatGBP(toCards)} of it to cards` : words };
}

export const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

/** The days to shade, as the Leave calendar has them: leave with the weekends and bank holidays it runs into, bank holidays, and sick days. */
export function shadeDays(days: readonly MoneyDay[]): Map<string, 'off' | 'half' | 'sick'> {
  const shade = new Map<string, 'off' | 'half' | 'sick'>();
  const idle = (day: MoneyDay) => !day.off && (day.bankHoliday !== null || isWeekend(day.date));
  // Half a day at work, or a day ill, does not stretch into the weekend beside it.
  const leave = (day: MoneyDay | undefined) => Boolean(day?.off && !day.off.sick && !day.off.half);
  for (let from = 0; from < days.length;) {
    let to = from;
    while (to < days.length && idle(days[to]!)) to += 1;
    const joins = leave(days[from - 1]) || leave(days[to]);
    for (const day of days.slice(from, to)) if (joins || day.bankHoliday) shade.set(day.date, 'off');
    const next = days[to];
    if (next?.off) shade.set(next.date, next.off.sick ? 'sick' : next.off.half ? 'half' : 'off');
    from = to + 1;
  }
  return shade;
}

export interface ComingRow {
  key: string;
  date: string;
  /** Null for pay with no payslip yet: its day opens instead. */
  thing: ThingKey | null;
  amount: number;
  look: 'pay' | 'expected' | 'late' | 'due' | 'paid';
}

/** Pay and bills still to come in a month, soonest first, or what came and went in one that is over. */
export function comingUp(days: readonly MoneyDay[], month: string, today: string, only?: 'bills'): ComingRow[] {
  const over = month < today.slice(0, 7);
  return days.flatMap(day => [
    ...(day.pay && !only && (over || !day.pay.landed)
      ? [{ key: `pay-${day.date}`, date: day.date, thing: day.pay.payslipId ? keyOf('payslip', day.pay.payslipId) : null, amount: day.pay.amount, look: day.pay.landed ? 'pay' as const : 'expected' as const }] : []),
    ...day.bills.filter(b => over || b.state !== 'paid')
      .map((b, i) => ({ key: `${b.billId}-${day.date}-${i}`, date: day.date, thing: keyOf('bill', b.billId), amount: b.amount, look: b.state })),
  ]);
}

/** A square in words. */
export function dayWords(day: MoneyDay, today: string, only?: 'bills'): string {
  const due = dueOn(day);
  const waiting = day.bills.filter(b => b.state !== 'paid').length;
  const paid = day.bills.length - waiting;
  const bills = (n: number) => `${n} ${n === 1 ? 'bill' : 'bills'}`;
  const facts = [
    day.bankHoliday,
    ...(only ? [] : [
      day.off?.label,
      day.pay && `pay ${formatGBP(day.pay.amount)}${day.pay.landed ? '' : ' expected'}`,
      day.out > 0 && `${formatGBP(day.out)} spent`,
      day.in > 0 && !day.pay && `${formatGBP(day.in)} in`,
    ]),
    waiting > 0 && `${bills(waiting)} ${day.bills.some(b => b.state === 'late') ? 'late' : 'due'}, ${formatGBP(due)}`,
    paid > 0 && `${bills(paid)} paid`,
  ].filter(Boolean);
  return `${dayLabel(day.date, today)}: ${facts.length > 0 ? facts.join(', ') : 'nothing'}`;
}
