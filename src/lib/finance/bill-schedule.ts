/**
 * Where recurring bills fall on the calendar, and what state each date is in.
 * Pure: rows in, dates out. The balance forecast (balance-forecast.ts) and the
 * upcoming-bills calendar both read this, so they cannot disagree about whether
 * a bill is still to be paid.
 */
import { billTitle } from './bill-face';
import { priceOn } from './bill-plan';
import type { RecurringBill } from './types';
import { epochDay, isoOfEpochDay } from './dates';
import { isActiveRecurring, recurringCoverage, recurringPeriodDue, shiftPeriodDue } from './recurring-detection';

export type BillOccurrenceStatus = 'paid' | 'seen' | 'overdue' | 'due';

export interface BillOccurrence {
  billId: string;
  name: string;
  /** The bill's amount as stored, in GBP: positive is money out. */
  amount: number;
  /** The scheduled due date, YYYY-MM-DD. */
  date: string;
  /**
   * paid: the owner has confirmed this period paid. seen: a matching bank
   * payment settles it. overdue: unpaid and before today. due: unpaid, today or later.
   */
  status: BillOccurrenceStatus;
  linkedAccountId?: string;
  /** The credit card account this bill pays off. */
  paysAccountId?: string;
  /** The bank shows a payment for this date. */
  banked?: true;
  emoji?: string;
  provider?: string;
  category?: string;
}

/**
 * A payment settles the date it is up to this many days before, and the dates
 * after it up to the next date's window: seven for a monthly, quarterly or
 * annual bill (the early-payment window in assignPaidPeriod), three for a
 * weekly one, since seven would swallow the whole period.
 */
const earlyDays = (bill: RecurringBill): number => bill.frequency === 'weekly' ? 3 : 7;
/** Long enough to reach the next date of an annual bill from any date. */
const PERIOD_DAYS = 400;

/** Bill id to every day the bank took it, newest first. */
export type BillEvidence = ReadonlyMap<string, readonly string[]>;

export const evidenceOf = (payments: ReadonlyMap<string, readonly { date: string }[]>): BillEvidence =>
  new Map([...payments].map(([id, list]) => [id, list.map(payment => payment.date)] as const));

const compare = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;

/** The day a weekly bill's seven-day cycle counts from: the latest bank payment, else the owner's last tick. */
const weeklyAnchor = (bill: RecurringBill, latestPayment?: string): number | undefined =>
  (latestPayment ? epochDay(latestPayment) : undefined) ?? (bill.lastPaidDate ? epochDay(bill.lastPaidDate) : undefined);

/**
 * The bill's scheduled due dates within [from, to], inclusive and ascending.
 * Monthly, quarterly and annual bills use their period due dates, which clamp
 * to month length (a 31st falls on 28 or 29 February, and on the 30th in
 * 30-day months). Weekly bills repeat every seven days, in both directions,
 * from `latestPayment` when one is given and valid, else from lastPaidDate:
 * a tick records the day it was made, a bank payment the day it was taken, and
 * the bank's day is the one the next debit falls on. The caller checks that
 * `latestPayment` is not in the future. Invalid dates, a reversed range and
 * schedule fields that cannot place a date give [].
 */
export const billOccurrences = (bill: RecurringBill, from: string, to: string, latestPayment?: string): string[] => {
  const fromDay = epochDay(from);
  const toDay = epochDay(to);
  if (fromDay === undefined || toDay === undefined || fromDay > toDay) return [];

  if (bill.frequency === 'weekly') {
    const anchor = weeklyAnchor(bill, latestPayment);
    if (anchor === undefined) return [];
    const dates: string[] = [];
    for (let day = anchor + Math.ceil((fromDay - anchor) / 7) * 7; day <= toDay; day += 7) dates.push(isoOfEpochDay(day));
    return dates;
  }

  const base = recurringPeriodDue(bill, from);
  if (base === undefined) return [];
  const dates: string[] = [];
  // shiftPeriodDue returns undefined past year 9999, which ends the loop.
  for (let periods = 0; ; periods += 1) {
    const due = shiftPeriodDue(bill, base, periods);
    if (due === undefined || due > to) break;
    // The period containing `from` can be due before it.
    if (due >= from) dates.push(due);
  }
  return dates;
};

/** Whether the schedule can place any date at all, given the weekly anchor `latestPayment` would give. */
const isPlaceable = (bill: RecurringBill, from: string, latestPayment?: string): boolean =>
  bill.frequency === 'weekly' ? weeklyAnchor(bill, latestPayment) !== undefined : recurringPeriodDue(bill, from) !== undefined;

const toOccurrence = (bill: RecurringBill, date: string, status: BillOccurrenceStatus): BillOccurrence => {
  const occurrence: BillOccurrence = { billId: bill.id, name: billTitle(bill), amount: priceOn(bill, date), date, status };
  if (bill.linkedAccountId) occurrence.linkedAccountId = bill.linkedAccountId;
  if (bill.paysAccountId) occurrence.paysAccountId = bill.paysAccountId;
  if (bill.emoji) occurrence.emoji = bill.emoji;
  if (bill.provider) occurrence.provider = bill.provider;
  if (bill.category) occurrence.category = bill.category;
  return occurrence;
};

/**
 * Every active bill's occurrences in [from, to], each with a status, sorted by
 * date, then name, then bill id. Inactive and dismissed bills are ignored.
 * Bills that cannot be placed (a weekly bill with neither a bank payment nor a
 * tick to count from, or schedule fields that give no date) are returned once
 * each in `unplaced` instead.
 *
 * Status, in this order:
 *  - paid: the date is not after the bill's confirmed coverage (recurringCoverage).
 *  - seen: bank evidence settles it. `evidence` holds every matching bank
 *    payment (the caller builds it from recurringPayments): with the latest
 *    alone, last month's date would turn overdue the day this month's is paid.
 *    A payment settles the one date whose window holds it: from `early` days
 *    before that date up to `early` days before the next one (`early` is seven
 *    days, three for a weekly bill). If coverage already pays that date, the
 *    payment settles nothing. Which date that is depends only on the bill, its
 *    coverage and the payment, never on `from`, so a calendar and a forecast
 *    looking at different ranges agree. A payment
 *    dated after `today`, or on or before the bill's lastPaidDate (the payment
 *    the owner already ticked), settles nothing. Known limit: a payment for a
 *    missed date that arrives within `early` days of the next date reads as
 *    that next date paid early, so the next date is not subtracted and the
 *    missed one is listed as not confirmed. Settling the older date instead
 *    would double-count every bill debited a day before its due date while
 *    the previous one is unticked, which is the common case.
 *  - overdue: before today.
 *  - due: today or later.
 * Whatever the status, `banked` says the bank shows a payment for that date.
 * Invalid `from`, `to` or `today`, or from after to, give no results.
 */
export const scheduleBills = (
  bills: readonly RecurringBill[],
  from: string,
  to: string,
  today: string,
  evidence: BillEvidence = new Map(),
): { occurrences: BillOccurrence[]; unplaced: RecurringBill[] } => {
  const fromDay = epochDay(from);
  const todayDay = epochDay(today);
  const toDay = epochDay(to);
  const occurrences: BillOccurrence[] = [];
  const unplaced: RecurringBill[] = [];
  if (fromDay === undefined || toDay === undefined || todayDay === undefined || fromDay > toDay) {
    return { occurrences, unplaced };
  }

  for (const bill of bills) {
    if (!isActiveRecurring(bill)) continue;

    const payments = (evidence.get(bill.id) ?? []).flatMap(date => {
      const day = epochDay(date);
      return day !== undefined && day <= todayDay ? [day] : [];
    });
    // A weekly bill's dates count from the latest one.
    const latest = payments.length > 0 ? Math.max(...payments) : undefined;
    const payment = latest === undefined ? undefined : isoOfEpochDay(latest);
    if (!isPlaceable(bill, from, payment)) { unplaced.push(bill); continue; }

    const coverage = recurringCoverage(bill);
    const coverageDay = coverage === undefined ? undefined : epochDay(coverage);
    const isPaid = (date: string): boolean => coverageDay !== undefined && epochDay(date)! <= coverageDay;

    // The payment the owner ticked is already in the coverage; counting it again would settle the next date too.
    const confirmedDay = bill.lastPaidDate ? epochDay(bill.lastPaidDate) : undefined;
    const counts = (day: number): boolean => confirmedDay === undefined || day > confirmedDay;
    const early = earlyDays(bill);

    const dates = billOccurrences(bill, from, isoOfEpochDay(toDay + PERIOD_DAYS), payment);
    dates.forEach((date, i) => {
      if (date > to) return;
      const day = epochDay(date)!;
      const next = dates[i + 1] === undefined ? Infinity : epochDay(dates[i + 1]!)!;
      const inWindow = payments.filter(paid => paid >= day - early && paid < next - early);
      const status: BillOccurrenceStatus = isPaid(date) ? 'paid'
        // A weekly bill's dates count from the latest payment, so the weeks before it were not left owing.
        : inWindow.some(counts) || (bill.frequency === 'weekly' && latest !== undefined && counts(latest) && day < latest) ? 'seen'
        : day < todayDay ? 'overdue'
        : 'due';
      occurrences.push({ ...toOccurrence(bill, date, status), ...(inWindow.length > 0 ? { banked: true as const } : {}) });
    });
  }

  occurrences.sort((a, b) => compare(a.date, b.date) || compare(a.name, b.name) || compare(a.billId, b.billId));
  return { occurrences, unplaced };
};

/** How many of a weekly bill's dates this month are settled, and how many are missed or still to come, by bill id. */
export const weeksThisMonth = (
  bills: readonly RecurringBill[],
  today: string,
  evidence: BillEvidence = new Map(),
): Map<string, { paid: number; left: number }> => {
  const weeks = new Map<string, { paid: number; left: number }>();
  const month = today.slice(0, 7);
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  for (const { billId, status } of scheduleBills(bills.filter(b => b.frequency === 'weekly'), `${month}-01`, `${month}-${last}`, today, evidence).occurrences) {
    const here = weeks.get(billId) ?? { paid: 0, left: 0 };
    here[status === 'paid' || status === 'seen' ? 'paid' : 'left'] += 1;
    weeks.set(billId, here);
  }
  return weeks;
};

/**
 * Bill ids whose current-month occurrence is already settled — either confirmed
 * manually (`paid`) or matched to a settled bank transaction (`seen`).
 * Keeps the Bills totals, its calendar and overdue alerts in lockstep, so
 * bank-paid bills never require manual ticking.
 */
export const settledBillIdsForCurrentMonth = (
  bills: readonly RecurringBill[],
  today: string,
  evidence: BillEvidence = new Map(),
): Set<string> => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return new Set();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const from = `${today.slice(0, 7)}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const to = `${today.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`;
  const { occurrences } = scheduleBills(bills, from, to, today, evidence);
  const settled = new Set<string>();
  for (const occurrence of occurrences) {
    if (occurrence.status === 'paid' || occurrence.status === 'seen') {
      settled.add(occurrence.billId);
    }
  }
  // A weekly tick lasts seven days, so it can still stand with no date of its own in this month yet.
  for (const bill of bills) if (bill.frequency === 'weekly' && bill.isPaid) settled.add(bill.id);
  return settled;
};
