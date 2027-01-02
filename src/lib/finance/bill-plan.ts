/**
 * What the owner typed about a bill as a subscription (`BillPlan`): reading it back from the database, and the
 * price it charges on a day. Pure: every date is a `YYYY-MM-DD` the caller passes in.
 */
import { epochDay, getDaysInMonth, isoOfEpochDay } from './dates';
import { recurringPeriodDue } from './recurring-detection';
import type { BillPlan, RecurringBill, TicketBatch } from './types';

const READINGS_KEPT = 36;
const BATCHES_KEPT = 4;
const TICKETS_MOST = 24;
const EXTRAS_KEPT = 12;

const day = (value: unknown): string | undefined => (typeof value === 'string' && epochDay(value) !== undefined ? value : undefined);
const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : undefined);
const above = (value: unknown, least: number): number | undefined => (typeof value === 'number' && Number.isFinite(value) && value >= least ? value : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A stored or edited plan with only the parts that make sense, always in this order, so an unchanged one saves nothing. */
export const asBillPlan = (value: unknown): BillPlan | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const next = (raw.next ?? {}) as Record<string, unknown>;
  const [amount, from] = [above(next.amount, 0.01), day(next.from)];
  const tickets = list(raw.tickets).flatMap((one): TicketBatch[] => {
    const { left, of, until } = (one ?? {}) as Record<string, unknown>;
    const whole = (count: unknown) => Number.isInteger(count) && (count as number) >= 0 && (count as number) <= TICKETS_MOST;
    return whole(left) && whole(of) && day(until) ? [{ left: left as number, of: Math.max(of as number, left as number), until: until as string }] : [];
  }).sort((a, b) => a.until.localeCompare(b.until)).slice(-BATCHES_KEPT);
  const extra = list(raw.extra).flatMap(one => text(one) ?? []).slice(0, EXTRAS_KEPT);
  const readings = new Map(list(raw.readings).flatMap(one => {
    const { on, gb } = (one ?? {}) as Record<string, unknown>;
    return day(on) && above(gb, 0) !== undefined ? [[on as string, gb as number] as const] : [];
  }));
  const plan: BillPlan = {
    id: text(raw.id),
    company: text(raw.company),
    next: amount !== undefined && from ? { amount, from } : undefined,
    pick: text(raw.pick),
    tickets: tickets.length ? tickets : undefined,
    extra: extra.length ? extra : undefined,
    sizeGb: above(raw.sizeGb, 1),
    readings: readings.size ? [...readings].sort(([a], [b]) => a.localeCompare(b)).slice(-READINGS_KEPT).map(([on, gb]) => ({ on, gb })) : undefined,
    out: raw.out === true || undefined,
  };
  for (const key of Object.keys(plan) as (keyof BillPlan)[]) if (plan[key] === undefined) delete plan[key];
  return plan;
};

/** What a payment on `date` costs, with a price change that has started by then. */
export const priceOn = (bill: Pick<RecurringBill, 'amount' | 'plan'>, date: string): number =>
  (bill.plan?.next && date >= bill.plan.next.from ? bill.plan.next.amount : bill.amount);

/** A new price that started by `date` becomes the bill's own. Pass the month's first day to keep this month's payment at the price it was. */
export const settlePrice = (bill: RecurringBill, date: string): RecurringBill => {
  const { next, ...plan } = bill.plan ?? {};
  return next && date >= next.from ? { ...bill, amount: next.amount, plan } : bill;
};

/**
 * Each bill at the price of the payment due this month, for adding a month up.
 * shortcut: a weekly bill whose price changes mid-month counts every week at one price, until weeks are added up by date.
 */
export const atThisMonthsPrice = (bills: readonly RecurringBill[], today: string): RecurringBill[] => {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const monthEnd = `${today.slice(0, 8)}${getDaysInMonth(year, month - 1)}`;
  return bills.map(bill => (bill.plan?.next ? { ...bill, amount: priceOn(bill, recurringPeriodDue(bill, monthEnd) ?? today) } : bill));
};

/** Readings this far apart say how fast something fills; closer ones are mostly noise. */
const ENOUGH_DAYS = 28;

/** The day storage runs out at the pace between the first and last reading, or null when that cannot be said. */
export const fullOn = (readings: BillPlan['readings'], sizeGb: number | undefined): string | null => {
  const [first, last] = [readings?.[0], readings?.[readings.length - 1]];
  if (!first || !last || !sizeGb) return null;
  const days = epochDay(last.on)! - epochDay(first.on)!;
  const grown = last.gb - first.gb;
  if (days < ENOUGH_DAYS || grown <= 0) return null;
  const ahead = Math.max(0, Math.ceil((sizeGb - last.gb) / (grown / days)));
  // Past fifty years the date says nothing.
  return ahead > 365 * 50 ? null : isoOfEpochDay(epochDay(last.on)! + ahead);
};
