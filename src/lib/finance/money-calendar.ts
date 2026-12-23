/**
 * What each day holds: money that moved, bills due, pay, and days off.
 * Rules over rows, in whole pence. Nothing here is stored.
 *
 * A day that has been goes by the bank: a bill sits on the day it was taken, and pay on the day it came. A
 * day to come goes by the schedule. A bill or a payday is on one of the two, never both.
 */
import type { BalanceForecast } from './balance-forecast';
import { scheduleBills, type BillEvidence } from './bill-schedule';
import { epochDay, isoOfEpochDay } from './dates';
import { payslipsUnseen, type ReceivedPay } from './pay-received';
import { paydaysAwaited } from './payday';
import { recurringPayments } from './recurring-detection';
import type { UserHoliday } from './holiday-core';
import type { FinanceSettings, MockTransaction, RecurringBill } from './types';

export interface DayBill {
  billId: string;
  amount: number;
  /** paid: the bank took it, or the owner ticked it. late: missed. due: today or later. */
  state: 'paid' | 'late' | 'due';
  /** The payment that is this bill, once the bank shows one. */
  paymentId?: string;
}

export interface MoneyDay {
  date: string;
  /** Left that day, bills included. Transfers and refunded money are not in it. */
  out: number;
  in: number;
  /** The payments behind `out` and `in`, largest first. */
  payments: string[];
  /** Late, then due, then paid. */
  bills: DayBill[];
  /** Pay the bank had that day. Where the bank shows none, what a payslip or the schedule says. */
  pay: { amount: number; /** It has come: the bank shows it, or its payslip's day is over. */ landed: boolean; payslipId?: string } | null;
  /** What the current accounts hold after it, before any spending that is not a bill. Null for a day that has been, or too far off to say. */
  left: number | null;
  off: { label: string; sick: boolean; half?: true } | null;
  bankHoliday: string | null;
}

export interface MoneyCalendarInput {
  today: string;
  /** Payments with transfers and refunds taken off. */
  ledger: readonly MockTransaction[];
  bills: readonly RecurringBill[];
  evidence: BillEvidence;
  payslips: readonly { id: string; payDate: string; net: number }[];
  received: readonly ReceivedPay[];
  paySchedule: FinanceSettings['paydaySchedule'];
  /** Has to reach the last day asked for, or its pay is missing. */
  forecast: BalanceForecast;
  daysOff: readonly UserHoliday[];
  /** Bank holiday date to name. */
  bankHolidays: Readonly<Record<string, string>>;
}

/** As the forecast: a bill missed longer ago than a month is not news. */
const LATE_DAYS = 31;
/** Beyond this, what is left says more about spending nobody has modelled than about bills. */
const LEFT_DAYS = 60;
const ORDER = { late: 0, due: 1, paid: 2 } as const;

const pence = (pounds: number) => Math.round(pounds * 100);
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Every day from `from` to `to`, both included. Empty for dates that are not dates. */
export function moneyDays(from: string, to: string, input: MoneyCalendarInput): MoneyDay[] {
  const { today, evidence, forecast } = input;
  const [first, last, now] = [epochDay(from), epochDay(to), epochDay(today)];
  if (first === undefined || last === undefined || now === undefined || first > last) return [];

  const days = new Map<string, MoneyDay>();
  for (let day = first; day <= last; day += 1) {
    const date = isoOfEpochDay(day);
    days.set(date, { date, out: 0, in: 0, payments: [], bills: [], pay: null, left: null, off: null, bankHoliday: input.bankHolidays[date] ?? null });
  }

  const rows = input.ledger.filter(tx => {
    const date = tx.date.slice(0, 10);
    return date >= from && date <= to && date <= today && Number.isFinite(tx.amount) && tx.amount !== 0;
  });
  for (const tx of [...rows].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || byName(a.id, b.id))) {
    const day = days.get(tx.date.slice(0, 10));
    if (!day) continue;
    if (tx.amount > 0) day.out += pence(tx.amount); else day.in += pence(-tx.amount);
    day.payments.push(tx.id);
  }

  const taken = new Set<string>();
  for (const bill of input.bills) {
    for (const tx of recurringPayments(rows, bill, today)) {
      if (taken.has(tx.id)) continue;
      taken.add(tx.id);
      days.get(tx.date.slice(0, 10))?.bills.push({ billId: bill.id, amount: tx.amount, state: 'paid', paymentId: tx.id });
    }
  }
  const month = `${today.slice(0, 7)}-01`;
  const lateFrom = isoOfEpochDay(now - LATE_DAYS);
  const priced = input.bills.filter(bill => Number.isFinite(bill.amount));
  for (const { billId, amount, date, status, banked } of scheduleBills(priced, from, to, today, evidence).occurrences) {
    // Ticked by hand, with nothing from the bank to put on another day.
    const ticked = status === 'paid' && date >= month && !banked;
    const state = status === 'due' ? 'due' : status === 'overdue' && date >= lateFrom ? 'late' : ticked ? 'paid' : null;
    if (state) days.get(date)?.bills.push({ billId, amount, state });
  }

  const expected = new Map(forecast.events.flatMap(event => (event.kind === 'pay' ? [[event.date, event.amount] as const] : [])));
  const addPay = (date: string, amount: number, landed: boolean, payslip?: string) => {
    const day = days.get(date);
    if (!day) return;
    const payslipId = day.pay?.payslipId ?? payslip;
    day.pay = { amount: (pence(day.pay?.amount ?? 0) + pence(amount)) / 100, landed: landed && day.pay?.landed !== false, ...(payslipId && { payslipId }) };
  };
  const slips = payslipsUnseen(input.payslips, input.received, input.paySchedule);
  for (const pay of input.received) addPay(pay.date, pay.amount, true, pay.payslip?.id);
  for (const slip of slips) addPay(slip.payDate.slice(0, 10), slip.net, slip.payDate < today, slip.id);
  for (const date of paydaysAwaited([...expected.keys()], slips.map(slip => slip.payDate), input.paySchedule)) addPay(date, expected.get(date)!, false);
  for (const { date, balance } of forecast.points.slice(0, LEFT_DAYS)) {
    const day = days.get(date);
    if (day) day.left = balance;
  }

  for (const entry of input.daysOff) {
    const sick = entry.type === 'sick';
    const [start, end] = [epochDay(entry.startDate), epochDay(entry.endDate)];
    if (start === undefined || end === undefined) continue;
    const label = entry.occasion || (sick ? 'Sick' : 'Leave');
    for (let day = Math.max(start, first); day <= Math.min(end, last); day += 1) {
      const here = days.get(isoOfEpochDay(day))!;
      // A sick day during leave was not leave.
      if (!here.off || sick) here.off = { label: entry.halfDay ? `${label}, half day` : label, sick, ...(entry.halfDay && { half: true as const }) };
    }
  }

  return [...days.values()].map(day => ({
    ...day,
    out: day.out / 100,
    in: day.in / 100,
    bills: day.bills.sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.amount - a.amount || byName(a.billId, b.billId)),
  }));
}

/** What is still to pay on a day, late bills included. */
export const dueOn = (day: MoneyDay): number =>
  day.bills.reduce((sum, bill) => (bill.state === 'paid' ? sum : sum + pence(bill.amount)), 0) / 100;

/** Six whole weeks round a month, Monday first: always enough to hold it and the Monday after. */
export function monthWeeks(month: string): string[][] {
  const first = epochDay(`${month}-01`);
  if (first === undefined) return [];
  // Day 0 was a Thursday.
  const monday = first - ((first + 3) % 7 + 7) % 7;
  return Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (_, day) => isoOfEpochDay(monday + week * 7 + day)));
}
