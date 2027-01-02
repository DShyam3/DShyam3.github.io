/** What the money calendar shows: a square, the total over it, the lists beside it and the bubble over a day. Pure. */
import { bankMark, logoKey, payeeMark } from '@/lib/finance';
import { dayHeadline, dueOn, expectedOn, type DayBill, type DayExpected, type DayHeadline, type MoneyDay } from '@/lib/finance/money-calendar';
import { payerLogo, type EmployerOrg } from '../../employer-logo';
import type { MockTransaction } from '../../finance-types';
import { bundledMerchantLogo } from '../../merchant-logo-assets';
import { formatGBP } from '../../utils/calculations';
import { axisMoney } from '../income/overview-model';
import { keyOf, monthName, repeatKey, splitKey, type ThingKey } from '../links/things';
import { shopSlug } from '../spending/activity-model';
import { dayLabel } from '../today/today-model';

export interface DayCell {
  /** What lands on the day: pay, then late, due and paid bills, then what usually comes. */
  marks: ThingKey[];
  /** The marks that are only expected. */
  fades: ThingKey[];
  /** Everything marked here has been settled. */
  done: boolean;
  /** The marks that are late. */
  late: ThingKey[];
  figure: { text: string; look: 'spent' | 'due' | 'late' | 'in' | 'expected' } | null;
}

/** Any payslip key draws the pay sign, for pay with no payslip to open. */
export const PAY: ThingKey = keyOf('payslip', '');
const payOf = (day: MoneyDay): ThingKey | null => (day.pay ? (day.pay.payslipId ? keyOf('payslip', day.pay.payslipId) : PAY) : null);
const sum = (rows: readonly { amount: number | null }[]): number => rows.reduce((all, row) => all + Math.round((row.amount ?? 0) * 100), 0) / 100;

/** £42, £1.2k or £12k: a square on a phone is 48px wide. */
const short = (amount: number): string =>
  amount > 0 && amount < 0.5 ? '<£1' : amount >= 10_000 ? `£${Math.round(amount / 1000)}k` : axisMoney(amount);

const LOOKS: Record<Exclude<DayHeadline['kind'], 'pay'>, NonNullable<DayCell['figure']>['look']> = { late: 'late', due: 'due', spent: 'spent', expected: 'expected', card: 'expected', in: 'in' };

export function cellOf(day: MoneyDay, today: string, only?: 'bills'): DayCell {
  const due = dueOn(day);
  const keys = (bills: readonly DayBill[]) => [...new Set(bills.map(b => keyOf('bill', b.billId)))];
  const late = keys(day.bills.filter(b => b.state === 'late'));
  const bills = keys(day.bills);
  const pay = only ? null : payOf(day);
  const repeats = [...new Set(day.expected.map(repeatKey))];
  const fadedRepeats = [...new Set(day.expected.filter(item => item.cardBasis !== 'statement').map(repeatKey))];
  const marks = [...(pay ? [pay] : []), ...bills, ...repeats];
  const head = dayHeadline(only ? { ...day, pay: null, in: 0, out: sum(day.bills.filter(b => b.state === 'paid')) } : day);
  return {
    marks,
    fades: [...(pay && !day.pay!.landed ? [pay] : []), ...fadedRepeats],
    done: marks.length > 0 && repeats.length === 0 && due === 0 && day.date <= today && (!pay || day.pay!.landed),
    late,
    figure: head && {
      text: `${head.kind === 'pay' || head.kind === 'in' ? '+' : ''}${short(head.amount)}`,
      look: head.kind === 'pay' ? (day.pay!.landed ? 'in' : 'expected') : LOOKS[head.kind],
    },
  };
}

/** Which logo a name has, by the steps `MerchantAvatar` takes to draw one. Null for a name with none. */
// shortcut: a saved logo that fails to load still counts as known, until MerchantAvatar can say which ones failed.
export function logoOf({ name, ownMoney, bank }: { name: string | null; ownMoney?: boolean; bank?: string }, saved: ReadonlyMap<string, string>, orgs: readonly EmployerOrg[]): string | null {
  const payee = payeeMark(name ?? '', ownMoney);
  const toBank = !name || ['transfer', 'savings', 'interest', 'card'].includes(payee.kind);
  const mark = bank && toBank ? bankMark(bank) : payee;
  if (mark.kind === 'brand') return bundledMerchantLogo(mark.slug) ?? saved.get(logoKey(mark)) ?? null;
  return mark.kind === 'initials' ? saved.get(logoKey(mark)) ?? payerLogo(mark.label, orgs) ?? null : null;
}

/**
 * The pictures under a number, three at most: pay, what is late and what has a logo, or the first thing alone where
 * none has. Then the logos of what was bought, one for each shop.
 */
export function stackOf({ marks, late }: Pick<DayCell, 'marks' | 'late'>, logo: (thing: ThingKey) => string | null, bought: readonly ThingKey[] = []): ThingKey[] {
  const seen = marks.filter(thing => splitKey(thing)?.kind === 'payslip' || late.includes(thing) || logo(thing) !== null);
  const stack = (seen.length > 0 ? seen : marks.slice(0, 1)).slice(0, 3);
  const drawn = new Set(stack.map(logo));
  for (const thing of bought) {
    if (stack.length === 3) break;
    const own = logo(thing);
    if (own !== null && !drawn.has(own)) { drawn.add(own); stack.push(thing); }
  }
  return stack;
}

/**
 * The one figure over a month: what is left to pay in it, bills and what usually goes, or what it came to. `days` are that month's alone.
 * `cards` are the bills that pay off a card, named because the month's money leaves them out.
 */
export function monthTotal(days: readonly MoneyDay[], month: string, today: string, only?: 'bills', cards: ReadonlySet<string> = new Set()): { amount: number; words: string } {
  const name = monthName(month, today);
  const add = (of: (day: MoneyDay) => number) => days.reduce((all, day) => all + Math.round(of(day) * 100), 0) / 100;
  if (month < today.slice(0, 7)) {
    return only ? { amount: add(d => sum(d.bills) - dueOn(d)), words: `paid in ${name}` } : { amount: add(d => d.out), words: `spent in ${name}` };
  }
  const toCards = add(d => sum(d.bills.filter(b => b.state !== 'paid' && cards.has(b.billId))));
  const now = month === today.slice(0, 7);
  const [due, usual] = [add(dueOn), add(expectedOn)];
  const words = `${now ? 'still ' : ''}${usual === 0 ? (now ? 'to pay' : 'due') : due === 0 ? 'expected' : 'due or expected'} in ${name}`;
  const more = add(d => sum(d.expected.filter(item => item.cardId !== undefined)));
  return {
    amount: sum([{ amount: due }, { amount: usual }]),
    // What a card is owed was counted when it was spent, so a repayment nobody made a bill of is beside the sum, not in it.
    words: [words, toCards > 0 && `${formatGBP(toCards)} of it to cards`, more > 0 && `and ${formatGBP(more)}${toCards > 0 ? ' more' : ''} to cards`].filter(Boolean).join(', '),
  };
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
  /** Null for pay with no payslip: its day opens instead. */
  thing: ThingKey | null;
  /** Its own name, where that is not the thing's. */
  name?: string;
  /** Null when nobody can say yet. */
  amount: number | null;
  /** `pay` and `expected` come in. `repeat`, `back`, `card` and `statement` are what usually goes, what is given back, an estimated card payment, and a known card statement due. */
  look: 'pay' | 'expected' | 'late' | 'due' | 'paid' | 'repeat' | 'back' | 'card' | 'statement';
}

type Paid = Pick<MockTransaction, 'id' | 'date' | 'amount' | 'name' | 'merchant'>;
const payRow = ({ date, pay }: MoneyDay): ComingRow[] =>
  (pay ? [{ key: `pay-${date}`, date, thing: pay.payslipId ? keyOf('payslip', pay.payslipId) : null, amount: pay.amount, look: pay.landed ? 'pay' : 'expected' }] : []);
const billRow = (date: string) => (bill: DayBill, i: number): ComingRow =>
  ({ key: `${bill.billId}-${date}-${i}`, date, thing: keyOf('bill', bill.billId), amount: bill.amount, look: bill.state });
const repeatRow = (date: string) => (item: DayExpected): ComingRow =>
  ({ key: `${item.id}-${date}`, date, thing: repeatKey(item), name: item.name, amount: item.amount, look: item.cardId !== undefined ? (item.cardBasis === 'statement' ? 'statement' : 'card') : item.comesBack ? 'back' : 'repeat' });
const paymentRow = ({ id, date, amount }: Paid): ComingRow =>
  ({ key: id, date: date.slice(0, 10), thing: keyOf('payment', id), amount: Math.abs(amount), look: amount < 0 ? 'pay' : 'paid' });

/** What stays on show of what is to come: every late one, and those on the next date. The rest may be folded. */
export function dueNext(coming: readonly ComingRow[]): Record<'next' | 'later', ComingRow[]> {
  const date = coming.find(row => row.look !== 'late')?.date;
  const shows = (row: ComingRow) => row.look === 'late' || row.date === date;
  return { next: coming.filter(shows), later: coming.filter(row => !shows(row)) };
}

/**
 * A month in short lists: what is still to come, then the pay, bills and subscriptions that have been, soonest first,
 * and the largest payments that are none of those. A month that is over has nothing to come. No payment is in two lists.
 */
export function monthLists(days: readonly MoneyDay[], month: string, today: string, { ledger, repeated, only }: {
  /** Payments with transfers, savings and refunds taken off. */
  ledger: readonly Paid[];
  /** The payments of subscriptions, and of what else repeats, for those with no bill. */
  repeated: ReadonlySet<string>;
  only?: 'bills';
}): Record<'coming' | 'been' | 'largest', ComingRow[]> {
  const over = month < today.slice(0, 7);
  const rows = days.flatMap(day => [...(only ? [] : payRow(day)), ...day.bills.map(billRow(day.date)), ...day.expected.map(repeatRow(day.date))]);
  const settled = ({ look }: ComingRow) => over || look === 'pay' || look === 'paid';
  const billed = new Set(days.flatMap(day => day.bills.map(bill => bill.paymentId)));
  const rest = ledger.filter(tx => tx.amount > 0 && tx.date.startsWith(month) && tx.date.slice(0, 10) <= today && !billed.has(tx.id));
  const subscribed = (tx: Paid) => repeated.has(tx.id);
  return {
    coming: rows.filter(row => !settled(row)),
    been: [...rows.filter(settled), ...rest.filter(subscribed).map(paymentRow)].sort((a, b) => a.date.localeCompare(b.date)),
    largest: only ? [] : rest.filter(tx => !subscribed(tx)).sort((a, b) => b.amount - a.amount).map(paymentRow),
  };
}

/** What a day's bubble lists: pay, bills the bank does not show, what usually comes, then payments, largest first. */
export function dayRows(day: MoneyDay, paymentOf: (id: string) => Paid | undefined): ComingRow[] {
  const { pay } = day;
  const payments = day.payments.flatMap(id => paymentOf(id) ?? []);
  const came = payments.filter(tx => tx.amount < 0);
  const one = pay && came.find(tx => tx.amount === -pay.amount);
  // Two pays on one day are one sum in `pay`.
  const banked = one ? [one] : pay && Math.round(sum(came) * 100) === -Math.round(pay.amount * 100) ? came : [];
  return [
    // Pay the bank shows is one line, not two: the payslip where there is one, else the payment.
    ...(pay?.payslipId || banked.length === 0 ? payRow(day) : []),
    ...day.bills.filter(bill => !bill.paymentId).map(billRow(day.date)),
    ...day.expected.map(repeatRow(day.date)),
    ...payments.filter(tx => !(pay?.payslipId && banked.includes(tx))).map(paymentRow),
  ];
}

/** The bubble against the ring round its day, all in ring radiuses: how far off it hangs, the curve of the neck, and its corners. */
const GAP = 0.4;
const CURVE = 0.6;
const CORNER = 1.1;

/** Where a bubble goes: over its day, or under it when that is where the room is, and never past the sides of the calendar. */
export function bubblePlace(
  ring: { x: number; y: number; r: number },
  sides: { left: number; right: number },
  view: { top: number; bottom: number },
  size: { w: number; h: number },
) {
  const off = ring.r * (1 + GAP);
  const [above, below] = [ring.y - off - view.top, view.bottom - ring.y - off];
  const up = above >= size.h || above >= below;
  const h = Math.min(size.h, up ? above : below);
  const left = Math.max(sides.left, Math.min(ring.x - size.w / 2, sides.right - size.w));
  return { up, w: size.w, h, r: ring.r, left, top: up ? ring.y - off - h : ring.y + off, x: ring.x - left, y: up ? h + off : -off };
}

/** A bubble over its day as one line: the box, the neck, and the ring round the day `x` along it. */
export function bubblePath(w: number, h: number, x: number, r: number): string {
  const [corner, curve, cy] = [CORNER * r, CURVE * r, h + r * (1 + GAP)];
  // The neck's curve touches both the box and the ring, and these are where.
  const rise = r + GAP * r - curve;
  const reach = Math.sqrt((r + curve) ** 2 - rise ** 2);
  const [inX, inY] = [(reach * r) / (r + curve), cy - (rise * r) / (r + curve)];
  // Too near a side for a corner and a neck, that side runs straight into the ring.
  const fits = (room: number) => room >= reach + corner;
  const pull = (corner + GAP * r + r) * 0.55;
  const right = fits(w - x)
    ? `V${h - corner}A${corner} ${corner} 0 0 1 ${w - corner} ${h}H${x + reach}A${curve} ${curve} 0 0 0 ${x + inX} ${inY}`
    : `V${h - corner}C${w} ${h - corner + pull} ${x + r} ${cy - pull} ${x + r} ${cy}`;
  const left = fits(x)
    ? `A${r} ${r} 0 1 1 ${x - inX} ${inY}A${curve} ${curve} 0 0 0 ${x - reach} ${h}H${corner}A${corner} ${corner} 0 0 1 0 ${h - corner}`
    : `A${r} ${r} 0 1 1 ${x - r} ${cy}C${x - r} ${cy - pull} 0 ${h - corner + pull} 0 ${h - corner}`;
  return `M${corner} 0H${w - corner}A${corner} ${corner} 0 0 1 ${w} ${corner}${right}${left}V${corner}A${corner} ${corner} 0 0 1 ${corner} 0Z`;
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
    day.expected.length > 0 && `${day.expected.length} ${day.expected.length === 1 ? 'payment' : 'payments'} expected${expectedOn(day) > 0 ? `, ${formatGBP(expectedOn(day))}` : ''}`,
  ].filter(Boolean);
  return `${dayLabel(day.date, today)}: ${facts.length > 0 ? facts.join(', ') : 'nothing'}`;
}
