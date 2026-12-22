/**
 * Where a month's money goes: what came in and is still to come, against bills,
 * everyday spending and goals. Whole pence, no model.
 *
 * A bill the bank has taken is also a payment in the ledger, and both sit inside
 * the budget, so each pound is counted under bills and taken out of the other two.
 */
import type { BalanceForecast } from './balance-forecast';
import { recurringPayments } from './recurring-detection';
import type { Goal, MockTransaction, RecurringBill } from './types';

export interface MoneyPart {
  key: 'bills' | 'spending' | 'goals';
  /** Already left. */
  gone: number;
  /** Still expected to leave this month. */
  toCome: number;
}

export interface MonthMoney {
  /** Landed this month, and pay still due in it. */
  landed: number;
  expected: number;
  parts: MoneyPart[];
  /** What no part has a claim on. Below zero when the parts add up to more than comes in. */
  spare: number;
}

const pence = (pounds: number) => Math.round(pounds * 100);
const pounds = (p: number) => p / 100 + 0;

export interface BillPayment { billId: string; amount: number }

/** This month's payments that are bills, by payment id, each counted once however many bills it matches. */
export function billPaymentsIn(
  month: string,
  ledger: readonly MockTransaction[],
  bills: readonly RecurringBill[],
  today: string,
): Map<string, BillPayment> {
  const rows = ledger.filter(tx => tx.date.startsWith(month));
  return new Map(bills.flatMap(bill => recurringPayments(rows, bill, today).map(tx => [tx.id, { billId: bill.id, amount: tx.amount }] as const)));
}

/** What has gone on bills: what the bank took for each, or its usual amount for one ticked by hand that the bank has not shown. */
export function billsGone(payments: ReadonlyMap<string, BillPayment>, settled: readonly RecurringBill[]): number {
  const taken = new Map<string, number>();
  for (const { billId, amount } of payments.values()) taken.set(billId, (taken.get(billId) ?? 0) + pence(amount));
  for (const bill of settled) if (!taken.has(bill.id)) taken.set(bill.id, pence(bill.amount));
  return pounds([...taken.values()].reduce((sum, p) => sum + p, 0));
}

export function monthMoney({ today, forecast, landed, spent, billsSeen, bills, budget, goals }: {
  today: string;
  forecast: BalanceForecast;
  /** Money in so far this month. */
  landed: number;
  /** Everyday spending so far this month, the bills among it included. */
  spent: number;
  /** How much of `spent` was bills. */
  billsSeen: number;
  /** This month's bills: gone (`billsGone`), and still to pay. */
  bills: { gone: number; left: number };
  /** The needs and wants budget, bills included. Nought when none is set. */
  budget: number;
  goals: readonly Goal[];
}): MonthMoney {
  const month = today.slice(0, 7);
  const expected = forecast.available === true
    ? forecast.events.reduce((sum, e) => (e.kind === 'pay' && e.date.startsWith(month) ? sum + pence(e.amount) : sum), 0)
    : 0;
  const everyday = Math.max(0, pence(spent) - pence(billsSeen));
  const gone = pence(bills.gone);
  let goalsGone = 0;
  let goalsToCome = 0;
  for (const goal of goals) {
    if (goal.status === 'archived') continue;
    const put = goal.contributions.reduce((sum, c) => (c.date.startsWith(month) ? sum + pence(c.amount) : sum), 0);
    const short = Math.max(0, pence(goal.targetAmount) - pence(goal.currentAmount));
    goalsGone += put;
    goalsToCome += Math.min(short, Math.max(0, pence(goal.monthlyContribution ?? 0) - put));
  }
  const parts = [
    { key: 'bills' as const, gone, toCome: pence(bills.left) },
    { key: 'spending' as const, gone: everyday, toCome: Math.max(0, pence(budget) - everyday - gone - pence(bills.left)) },
    { key: 'goals' as const, gone: goalsGone, toCome: goalsToCome },
  ];
  const spare = pence(landed) + expected - parts.reduce((sum, p) => sum + p.gone + p.toCome, 0);
  return {
    landed: pounds(pence(landed)),
    expected: pounds(expected),
    parts: parts.map(p => ({ key: p.key, gone: pounds(p.gone), toCome: pounds(p.toCome) })),
    spare: pounds(spare),
  };
}

export interface ForecastDay {
  date: string;
  /** What the current accounts hold at the end of it. */
  balance: number;
  pay: boolean;
  billIds: string[];
}

/** The first days of the forecast, each with what lands on it, card bills included though they leave the balance alone. */
export function forecastDays(forecast: BalanceForecast, count: number): ForecastDay[] {
  if (forecast.available !== true) return [];
  return forecast.points.slice(0, count).map(({ date, balance }) => ({
    date,
    balance,
    pay: forecast.events.some(e => e.date === date && e.kind === 'pay'),
    billIds: [...new Set([
      ...forecast.events.flatMap(e => (e.date === date && e.billId ? [e.billId] : [])),
      ...forecast.excluded.flatMap(b => (b.date === date ? [b.billId] : [])),
    ])],
  }));
}

export interface BillAsk { billId: string; date: string; late: boolean }

/** The bills to ask about: late ones, oldest first, then today's. */
export function billsToAsk(forecast: BalanceForecast, today: string): BillAsk[] {
  if (forecast.available !== true) return [];
  const [now] = forecastDays(forecast, 1);
  return [
    ...[...forecast.overdue].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map(b => ({ billId: b.billId, date: b.date, late: true })),
    ...(now?.date === today ? now.billIds.map(billId => ({ billId, date: today, late: false })) : []),
  ];
}

/** What current accounts hold, as marks round a dial: taken by bills, taken by cards, left over, and any shortfall. They always fill it. */
export function dialMarks({ held, bills, cards }: { held: number; bills: number; cards: number }, marks: number) {
  const billsHeld = Math.min(bills, Math.max(0, held));
  const cardsHeld = Math.min(cards, Math.max(0, held - billsHeld));
  const left = held - bills - cards;
  const parts = [billsHeld, cardsHeld, Math.max(0, left), Math.max(0, -left)];
  const total = parts.reduce((sum, part) => sum + part, 0);
  // Rounded where each part ends, not one by one, so the four never come to more or less than the dial.
  let upTo = 0;
  let placed = 0;
  const [b, c, l, s] = parts.map(part => {
    upTo += part;
    const end = total === 0 ? 0 : Math.round((upTo / total) * marks);
    const size = end - placed;
    placed = end;
    return size;
  });
  return { bills: b!, cards: c!, left: l!, short: s! };
}
