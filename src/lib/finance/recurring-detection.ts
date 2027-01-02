/** Recurring-payment suggestions from ledger rows; a person confirms every suggestion. */
import type { MockTransaction, RecurringBill } from './types';
import { epochDay } from './dates';
import { canonicalMerchantName, resolveMerchant } from './merchant';
import { brandOf } from './merchant-category';
import { commonDay, pricedAt, pricePence, subscriptionsByPrice, yearlyByDate } from './shared-name';

export interface RecurringCandidate {
  /** One bank name and account, or several joined: read it with `detectionKeys`. */
  key: string;
  name: string;
  accountId?: string;
  /** What the latest payment was charged, before any refund, in GBP, following the ledger's positive-spend convention. */
  amount: number;
  frequency: RecurringBill['frequency'];
  lastPaidDate: string;
  /** One deterministic representative per payment date, oldest first. */
  payments: MockTransaction[];
  stale: boolean;
  /** The bank names joined into this one, oldest first. Missing when there is only one. */
  parts?: RecurringCandidate[];
}

const normalizeName = (name: string): string => name.toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const compare = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;

export const recurringPaymentKey = (name: string, accountId?: string): string =>
  JSON.stringify([normalizeName(name), accountId || null]);

const paymentKey = (row: MockTransaction): string =>
  recurringPaymentKey(row.merchant?.trim() || row.name.trim(), row.bankAccountId || row.accountId);

/** One name at one price, for a name the bank gives several subscriptions. */
const withPrice = (key: string, pence: number): string => JSON.stringify([...(JSON.parse(key) as unknown[]).slice(0, 2), pence]);
const partsOfKey = (key: string): unknown[] => {
  try { const parts: unknown = JSON.parse(key); return Array.isArray(parts) ? parts : []; } catch { return []; }
};
export const priceInKey = (key: string): number | undefined => { const price = partsOfKey(key)[2]; return typeof price === 'number' ? price : undefined; };
const withoutPrice = (key: string): string => (priceInKey(key) === undefined ? key : JSON.stringify(partsOfKey(key).slice(0, 2)));
/** A name with no price means every payment under it, those of one price included. */
const keysMeet = (a: string, b: string): boolean => a === b || withoutPrice(a) === b || a === withoutPrice(b);
const keyMatches = (keys: ReadonlySet<string>, row: MockTransaction): boolean => {
  const key = paymentKey(row);
  return keys.has(key) || keys.has(withPrice(key, pricePence(row)));
};

/**
 * The keys a bill or suggestion is known by. One is stored bare; several, for a
 * bill the bank has called by more than one name, are stored as a JSON list. A
 * bare key opens with a name, which never holds a bracket. One with `!` before
 * it was taken off by hand.
 */
const storedKeys = (stored: string | undefined): string[] => {
  if (!stored) return [];
  try {
    const list: unknown = JSON.parse(stored);
    if (Array.isArray(list) && list.length > 0 && list.every(key => typeof key === 'string' && /^!?\[/.test(key))) return list as string[];
  } catch { /* Not a list, so it is one key. */ }
  return [stored];
};
export const detectionKeys = (stored: string | undefined): string[] => storedKeys(stored).filter(key => !key.startsWith('!'));
/** The bank names taken off a bill by hand, which it is never followed to again. */
export const refusedKeys = (stored: string | undefined): string[] => storedKeys(stored).filter(key => key.startsWith('!')).map(key => key.slice(1));

export const joinDetectionKeys = (keys: readonly string[], refused: readonly string[] = []): string => {
  const all = [...new Set([...keys, ...refused.filter(key => !keys.includes(key)).map(key => `!${key}`)])];
  return all.length === 1 ? all[0]! : JSON.stringify(all);
};

export const candidateMatchesBill = (candidate: RecurringCandidate, bill: RecurringBill): boolean => {
  if (bill.detectionKey) {
    const known = detectionKeys(bill.detectionKey);
    return detectionKeys(candidate.key).some(key => known.some(other => keysMeet(key, other)));
  }
  if (bill.linkedAccountId && bill.linkedAccountId !== candidate.accountId) return false;
  return [bill.name, bill.provider].some(name => !!name && normalizeName(name) === normalizeName(candidate.name));
};

/** How often a bill is paid, as the pages say it. */
export const HOW_OFTEN: Record<RecurringBill['frequency'], string> = { weekly: 'weekly', monthly: 'monthly', quarterly: 'quarterly', annually: 'yearly' };

export const isActiveRecurring = (bill: RecurringBill): boolean => !bill.status || bill.status === 'active';

const MONTHS_PER_PERIOD: Partial<Record<RecurringBill['frequency'], number>> = { monthly: 1, quarterly: 3, annually: 12 };

/** Undefined for weekly bills and for schedules whose fields cannot place a due date. */
const periodSchedule = (bill: RecurringBill): { dueDate: number; dueMonth: number; months: number } | undefined => {
  const months = MONTHS_PER_PERIOD[bill.frequency];
  if (months === undefined) return undefined;
  const { dueDate } = bill;
  if (!Number.isInteger(dueDate) || dueDate < 1 || dueDate > 31) return undefined;
  const dueMonth = bill.dueMonth ?? 1;
  // Monthly bills never read dueMonth, so a stray value there cannot invalidate them.
  if (months > 1 && (!Number.isInteger(dueMonth) || dueMonth < 1 || dueMonth > 12)) return undefined;
  return { dueDate, dueMonth, months };
};

/** Due date in the month at `monthIndex` (year * 12 + zero-based month), clamped to month length. */
const scheduledIso = (monthIndex: number, dueDate: number): string | undefined => {
  const year = Math.floor(monthIndex / 12);
  if (year < 0 || year > 9999) return undefined;
  // setUTCFullYear preserves years 0000-0099, unlike Date.UTC. Day 0 of the next month is this month's last day.
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex - year * 12 + 1, 0);
  date.setUTCDate(Math.min(dueDate, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
};

/**
 * The scheduled due date (ISO) of the period containing `date`. Monthly uses
 * calendar months; quarterly uses three-month buckets anchored to dueMonth and
 * is due in the bucket's first month; annual cycles start on the most recent
 * clamped due date on or before `date`, else the previous year's. Due days
 * clamp to month length. Weekly bills, invalid dates and invalid schedule
 * fields return undefined.
 */
export const recurringPeriodDue = (bill: RecurringBill, date: string): string | undefined => {
  const day = epochDay(date);
  const schedule = periodSchedule(bill);
  if (day === undefined || !schedule) return undefined;
  const { dueDate, dueMonth, months } = schedule;
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  if (months === 1) return scheduledIso(year * 12 + month - 1, dueDate);
  if (months === 3) {
    const bucket = Math.floor((year * 12 + month - dueMonth) / 3);
    return scheduledIso(bucket * 3 + dueMonth - 1, dueDate);
  }
  const thisYear = scheduledIso(year * 12 + dueMonth - 1, dueDate);
  return thisYear !== undefined && epochDay(thisYear)! <= day
    ? thisYear
    : scheduledIso((year - 1) * 12 + dueMonth - 1, dueDate);
};

/**
 * The due date `periods` periods after `due` (negative = earlier): one month
 * per monthly period, three per quarterly, twelve per annual. The day is
 * re-clamped from bill.dueDate each time, so Jan 31 + 1 is the last day of
 * February and Jan 31 + 2 is Mar 31. Weekly bills and invalid inputs return
 * undefined.
 */
export const shiftPeriodDue = (bill: RecurringBill, due: string, periods: number): string | undefined => {
  const schedule = periodSchedule(bill);
  if (epochDay(due) === undefined || !schedule || !Number.isInteger(periods)) return undefined;
  const index = Number(due.slice(0, 4)) * 12 + Number(due.slice(5, 7)) - 1;
  return scheduledIso(index + schedule.months * periods, schedule.dueDate);
};

/**
 * Which period a payment covers, as that period's scheduled due date. Decided
 * once, when the payment is confirmed, and stored as RecurringBill.paidForDueDate.
 * A payment belongs to the period containing it, late payments included. The
 * one exception is a payment in the seven days before the next period's due
 * date when the current period is already covered by `previousPaidFor`: that
 * is an early payment for the next period. Coverage never moves backwards, so
 * a later `previousPaidFor` wins. An invalid `previousPaidFor` counts as
 * missing. Weekly bills and invalid inputs return undefined.
 */
export const assignPaidPeriod = (
  bill: RecurringBill,
  paymentDate: string,
  previousPaidFor?: string,
): string | undefined => {
  const paymentDay = epochDay(paymentDate);
  const current = recurringPeriodDue(bill, paymentDate);
  if (paymentDay === undefined || current === undefined) return undefined;
  const next = shiftPeriodDue(bill, current, 1);
  const previousDay = previousPaidFor ? epochDay(previousPaidFor) : undefined;
  const nextDay = next === undefined ? undefined : epochDay(next);
  const isEarlyForNext = nextDay !== undefined && previousDay !== undefined
    && paymentDay >= nextDay - 7 && paymentDay < nextDay && previousDay >= epochDay(current)!;
  const assigned = isEarlyForNext ? next! : current;
  return previousDay !== undefined && previousDay > epochDay(assigned)! ? previousPaidFor : assigned;
};

/**
 * The due date of the latest period the owner has confirmed this bill paid
 * for, or undefined when nothing usable is recorded. Monthly, quarterly and
 * annual bills read the stored paidForDueDate; for rows confirmed before that
 * field existed it is the period containing lastPaidDate, with no early
 * credit. Weekly bills have no periods, so coverage is lastPaidDate itself.
 * Invalid dates count as missing.
 */
export const recurringCoverage = (bill: RecurringBill): string | undefined => {
  if (bill.frequency === 'weekly') {
    return bill.lastPaidDate && epochDay(bill.lastPaidDate) !== undefined ? bill.lastPaidDate : undefined;
  }
  if (bill.paidForDueDate && epochDay(bill.paidForDueDate) !== undefined) return bill.paidForDueDate;
  return bill.lastPaidDate ? assignPaidPeriod(bill, bill.lastPaidDate, undefined) : undefined;
};

/**
 * Whether today's period is paid. Weekly uses the last seven calendar dates.
 * Monthly, quarterly and annual bills compare the period the payment covers
 * against today's period (see recurringCoverage). Paid when coverage is not
 * before today's scheduled due date. A late payment for last period therefore
 * never reads as paid for this one.
 */
export const isRecurringPaidForPeriod = (bill: RecurringBill, today: string): boolean => {
  const todayDay = epochDay(today);
  const paidDay = bill.lastPaidDate ? epochDay(bill.lastPaidDate) : undefined;
  if (todayDay === undefined || paidDay === undefined || paidDay > todayDay) return false;
  if (bill.frequency === 'weekly') return todayDay - paidDay <= 6;
  const coverage = recurringCoverage(bill);
  const due = recurringPeriodDue(bill, today);
  if (coverage === undefined || due === undefined) return false;
  return epochDay(coverage)! >= epochDay(due)!;
};

/** The fields a tick, untick or early payment writes; the caller spreads them onto the bill. */
export type PaidFields = Pick<RecurringBill, 'isPaid' | 'lastPaidDate' | 'paidForDueDate'>;

/**
 * Ticking a bill Paid on `today`, starting from a row shown Unpaid. The payment
 * covers the period containing today (a late payment for it included); paying
 * ahead for next period goes through payRecurringEarly, never through a tick.
 * Coverage never moves backwards: a valid stored paidForDueDate that is later
 * than that period is kept. Weekly bills have no periods, so paidForDueDate is
 * undefined.
 */
export const tickRecurring = (bill: RecurringBill, today: string): PaidFields => {
  if (bill.frequency === 'weekly') return { isPaid: true, lastPaidDate: today, paidForDueDate: undefined };
  const own = assignPaidPeriod(bill, today);
  const stored = bill.paidForDueDate && epochDay(bill.paidForDueDate) !== undefined ? bill.paidForDueDate : undefined;
  const keepsStored = own !== undefined && stored !== undefined && epochDay(stored)! > epochDay(own)!;
  return { isPaid: true, lastPaidDate: today, paidForDueDate: keepsStored ? stored : own ?? stored };
};

/**
 * Clearing a tick hands one period of coverage back, counted from
 * recurringCoverage so a row confirmed before paidForDueDate existed is handed
 * back too. lastPaidDate stays, as bank evidence and history are separate from
 * the tick, and the bill remains Paid only when the period before is still
 * enough for `today`: an early payment for next period unticks back to the
 * current one, a normal tick unticks to Unpaid. With no coverage to hand back
 * (no lastPaidDate, or a schedule that cannot place the period) only isPaid
 * clears. Weekly bills have no periods, so only isPaid clears and coverage
 * stays at lastPaidDate: a calendar that reads coverage can still show that
 * week paid. That is a known limit; no weekly bills exist in the live data.
 */
export const untickRecurring = (bill: RecurringBill, today: string): PaidFields => {
  const coverage = bill.frequency === 'weekly' ? undefined : recurringCoverage(bill);
  const handedBack = coverage === undefined ? undefined : shiftPeriodDue(bill, coverage, -1);
  if (handedBack === undefined) {
    return { isPaid: false, lastPaidDate: bill.lastPaidDate, paidForDueDate: bill.paidForDueDate };
  }
  return {
    isPaid: isRecurringPaidForPeriod({ ...bill, paidForDueDate: handedBack }, today),
    lastPaidDate: bill.lastPaidDate,
    paidForDueDate: handedBack,
  };
};

/**
 * Whether a tick today would be about a date before this month: an annual bill
 * before its due day is still in the period that began last year. Ticking would
 * record last year's payment, and unticking would hand it back.
 */
export const tickIsForEarlierDate = (bill: RecurringBill, today: string): boolean => {
  const monthStart = `${today.slice(0, 7)}-01`;
  const due = recurringPeriodDue(bill, today);
  return due !== undefined && due < monthStart && (recurringCoverage(bill) ?? '') < monthStart;
};

/**
 * The next period's due date when the owner can record paying it early today,
 * else undefined. Needs a non-weekly bill shown Paid (isPaid, as the owner sees
 * it), whose current period coverage reaches, and a today inside the seven-day
 * window assignPaidPeriod already defines. A bill already covered for next
 * period has nothing left to pay early.
 */
export const earlyPaymentTarget = (bill: RecurringBill, today: string): string | undefined => {
  if (bill.frequency === 'weekly' || !bill.isPaid || !isRecurringPaidForPeriod(bill, today)) return undefined;
  const coverage = recurringCoverage(bill);
  const target = coverage === undefined ? undefined : assignPaidPeriod(bill, today, coverage);
  return coverage !== undefined && target !== undefined && epochDay(target)! > epochDay(coverage)!
    ? target
    : undefined;
};

/** Recording today's payment as an early one for next period; undefined when earlyPaymentTarget is. */
export const payRecurringEarly = (bill: RecurringBill, today: string): PaidFields | undefined => {
  const target = earlyPaymentTarget(bill, today);
  return target === undefined ? undefined : { isPaid: true, lastPaidDate: today, paidForDueDate: target };
};

/** Period length order, so a change of frequency can tell whether the new period is longer. */
const PERIOD_RANK: Record<RecurringBill['frequency'], number> = { weekly: 0, monthly: 1, quarterly: 2, annually: 3 };

/**
 * Whether the bill's coverage still includes the period its own last payment
 * falls in, judged from the stored dates alone so it does not change with the
 * day it is asked. False once the tick was cleared (coverage was handed back),
 * and false when no coverage or no period can be placed. A weekly bill has no
 * periods, so the tick itself stands in: its isPaid.
 */
const coversOwnPayment = (bill: RecurringBill): boolean => {
  if (bill.frequency === 'weekly') return bill.isPaid;
  const coverage = recurringCoverage(bill);
  const own = bill.lastPaidDate ? assignPaidPeriod(bill, bill.lastPaidDate) : undefined;
  return coverage !== undefined && own !== undefined && epochDay(coverage)! >= epochDay(own)!;
};

/**
 * The paidForDueDate to store after the schedule or last-paid date is edited.
 * Coverage is the single truth, so what the owner has already confirmed is
 * mapped across rather than re-derived from lastPaidDate, which an untick
 * deliberately leaves in place.
 * - Frequency and lastPaidDate unchanged: the current coverage moves onto the
 *   new schedule as it is. An early payment for next month survives a due-day
 *   change, and an unticked bill stays unpaid.
 * - Same frequency, lastPaidDate corrected: the coverage before this payment is
 *   mapped onto the new schedule and the corrected date is assigned against
 *   it, so it earns exactly the credit it would have earned when paid. That
 *   coverage is one period back while coverage still includes the old payment
 *   (coversOwnPayment), and the coverage itself once the tick was cleared.
 * - Frequency changed: the payment's own period under the new schedule, one
 *   period back (so the bill reads Unpaid) when the new period is longer, or
 *   when the old coverage did not include its own payment. A monthly payment
 *   must not become a whole annual period, and an unticked payment must not
 *   come back. A shorter period keeps the payment's own period.
 * Undefined with no lastPaidDate, for weekly bills and for invalid schedules.
 */
export const coverageAfterEdit = (previous: RecurringBill, next: RecurringBill): string | undefined => {
  if (!next.lastPaidDate || next.frequency === 'weekly') return undefined;
  const own = assignPaidPeriod(next, next.lastPaidDate);
  if (next.frequency !== previous.frequency) {
    const longer = PERIOD_RANK[next.frequency] > PERIOD_RANK[previous.frequency];
    return own !== undefined && (longer || !coversOwnPayment(previous)) ? shiftPeriodDue(next, own, -1) : own;
  }
  const coverage = recurringCoverage(previous);
  if (coverage === undefined) return own;
  if (next.lastPaidDate === previous.lastPaidDate) return recurringPeriodDue(next, coverage);
  const before = coversOwnPayment(previous) ? shiftPeriodDue(previous, coverage, -1) : coverage;
  const mapped = before === undefined ? undefined : recurringPeriodDue(next, before);
  return assignPaidPeriod(next, next.lastPaidDate, mapped);
};

/**
 * A row the app's category or the bank's own label calls a transfer. Neither a
 * bill payment nor pay, even before the owner confirms it as a transfer.
 */
export const isTransferLike = (row: Pick<MockTransaction, 'category' | 'providerCategory'>): boolean =>
  /\b(transfers?|xfer)\b/i.test(`${row.category} ${row.providerCategory ?? ''}`);

const NONE: ReadonlySet<string> = new Set();
const isEligiblePayment = (row: MockTransaction, todayDay: number, excludedIds: ReadonlySet<string>): boolean => {
  const day = epochDay(row.date);
  return day !== undefined && day <= todayDay && !excludedIds.has(row.id)
    && Number.isFinite(row.amount) && row.amount > 0
    && Number.isSafeInteger(Math.round(row.amount * 100)) && Math.round(row.amount * 100) > 0
    && !isTransferLike(row);
};

interface PaymentIndex { today: string; byKey: Map<string, MockTransaction[]>; byName: Map<string, MockTransaction[]> }
const indexes = new WeakMap<readonly MockTransaction[], PaymentIndex>();

/** A ledger's payments by the keys and names a bill can know them by, worked out once for each list. A changed list is a new one, never the same one edited. */
const paymentIndex = (transactions: readonly MockTransaction[], today: string): PaymentIndex => {
  const known = indexes.get(transactions);
  if (known?.today === today) return known;
  const index: PaymentIndex = { today, byKey: new Map(), byName: new Map() };
  const put = (map: Map<string, MockTransaction[]>, key: string, row: MockTransaction) => {
    const rows = map.get(key);
    if (rows) rows.push(row); else map.set(key, [row]);
  };
  const todayDay = epochDay(today);
  for (const row of todayDay === undefined ? [] : transactions) {
    if (!isEligiblePayment(row, todayDay!, NONE)) continue;
    const name = normalizeName(row.merchant?.trim() || row.name.trim());
    if (!name) continue;
    const key = paymentKey(row);
    put(index.byKey, key, row);
    put(index.byKey, withPrice(key, pricePence(row)), row);
    put(index.byName, name, row);
  }
  indexes.set(transactions, index);
  return index;
};

/** Every observed outflow that matches a bill, newest first. */
export const recurringPayments = (
  transactions: readonly MockTransaction[],
  bill: RecurringBill,
  today: string,
  excludedIds: ReadonlySet<string> = NONE,
): MockTransaction[] => {
  const { byKey, byName } = paymentIndex(transactions, today);
  const keys = detectionKeys(bill.detectionKey);
  const rows = keys.length > 0
    ? keys.flatMap(key => byKey.get(key) ?? [])
    : [bill.name, bill.provider].flatMap(name => (name && byName.get(normalizeName(name))) || [])
      .filter(row => !bill.linkedAccountId || bill.linkedAccountId === (row.bankAccountId || row.accountId));
  return [...new Set(rows)].filter(row => !excludedIds.has(row.id)).sort((a, b) => compare(b.date, a.date) || compare(a.id, b.id)
    || a.amount - b.amount || compare(a.merchant ?? '', b.merchant ?? '') || compare(a.name, b.name));
};

const cadences: { frequency: RecurringBill['frequency']; min: number; max: number; days: number; support: number }[] = [
  { frequency: 'weekly', min: 5, max: 9, days: 7, support: 3 },
  { frequency: 'monthly', min: 25, max: 35, days: 31, support: 3 },
  { frequency: 'quarterly', min: 80, max: 100, days: 92, support: 3 },
  { frequency: 'annually', min: 350, max: 380, days: 366, support: 2 },
];

/**
 * The caller supplies the GBP ledger (which has no currency field) and transfer
 * exclusions. No amounts are estimated: varying bills use the latest payment, but for one that is likely something else (`pricedAt`).
 * At least 80% of consecutive date gaps must support a cadence. Same-day rows
 * count once; ties use transaction ID, then amount/name to remain input-order independent.
 * What keeps no rhythm under its own name and account is looked at again by price, then by the day of the year (`shared-name.ts`).
 */
export const detectRecurringPayments = (
  transactions: readonly MockTransaction[],
  today: string,
  excludedIds: ReadonlySet<string> = new Set(),
): RecurringCandidate[] => {
  const todayDay = epochDay(today);
  if (todayDay === undefined) return [];
  const groups = new Map<string, MockTransaction[]>();
  for (const row of transactions) {
    if (!isEligiblePayment(row, todayDay, excludedIds)) continue;
    const name = row.merchant?.trim() || row.name.trim();
    if (!normalizeName(name)) continue;
    const key = paymentKey(row);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const candidateOf = (key: string, payments: MockTransaction[], { frequency, days }: Pick<(typeof cadences)[number], 'frequency' | 'days'>): RecurringCandidate => {
    const latest = payments[payments.length - 1]!;
    const charged = payments.map(row => Math.round((row.chargedAmount ?? row.amount) * 100));
    return {
      key,
      name: latest.merchant?.trim() || latest.name.trim(),
      accountId: latest.bankAccountId || latest.accountId,
      amount: charged[pricedAt(charged)]! / 100,
      frequency,
      lastPaidDate: latest.date,
      payments,
      stale: todayDay - epochDay(latest.date)! > days * 1.5,
    };
  };

  const candidates: RecurringCandidate[] = [];
  const monthly: MockTransaction[][] = [];
  const steady = new Set<string>();
  const loose: MockTransaction[] = [];
  for (const [key, rows] of groups) {
    rows.sort((a, b) => compare(a.date, b.date) || compare(a.id, b.id)
      || a.amount - b.amount || compare(a.merchant ?? '', b.merchant ?? '') || compare(a.name, b.name));
    const payments = rows.filter((row, index) => index === 0 || row.date !== rows[index - 1].date);
    const days = payments.map(row => epochDay(row.date)!);
    const gaps = days.slice(1).map((day, index) => day - days[index]);
    const cadence = gaps.length === 0 ? undefined : cadences.find(({ min, max, support }) => payments.length >= support
      && gaps.filter(gap => gap >= min && gap <= max).length / gaps.length >= 0.8);
    if (!cadence) loose.push(...rows);
    else if (cadence.frequency === 'monthly') { monthly.push(payments); steady.add(key); }
    else candidates.push(candidateOf(key, payments, cadence));
  }

  const rhythm = (wanted: RecurringBill['frequency']) => cadences.find(({ frequency }) => frequency === wanted)!;
  const claimed = new Set<string>();
  const addSeries = (series: MockTransaction[], cadence: (typeof cadences)[number]) => {
    const ids = new Set(series.map(row => row.id));
    const byKey = new Map<string, MockTransaction[]>();
    for (const row of series) {
      claimed.add(row.id);
      const name = paymentKey(row);
      // The name alone will do while nothing else is paid under it, and it outlasts a change of price.
      const key = steady.has(name) || groups.get(name)!.every(other => ids.has(other.id)) ? name : withPrice(name, pricePence(row));
      byKey.set(key, [...(byKey.get(key) ?? []), row]);
    }
    candidates.push(joinCandidates([...byKey].map(([key, payments]) => candidateOf(key, payments, cadence))));
  };
  for (const series of subscriptionsByPrice(loose, monthly)) addSeries(series, rhythm('monthly'));
  for (const series of yearlyByDate(loose.filter(row => !claimed.has(row.id)))) addSeries(series, rhythm('annually'));

  // One that skipped months and came back: three in a row at one price is a rhythm again. Skipped, never extra: a shop
  // visited twice in a month is a habit.
  const { min, max } = rhythm('monthly');
  for (const key of new Set(loose.map(paymentKey))) {
    // What it cost before may be a series already, which ended.
    const rows = groups.get(key)!.filter(row => !claimed.has(row.id));
    if (rows.length < 3 || rows[rows.length - 1] !== groups.get(key)!.at(-1)) continue;
    const payments = rows.filter((row, index) => index === 0 || row.date !== rows[index - 1]!.date);
    if (new Set(payments.slice(-3).map(pricePence)).size !== 1) continue;
    const cameBack = (series: MockTransaction[]) => {
      const gaps = series.slice(1).map((row, index) => epochDay(row.date)! - epochDay(series[index]!.date)!);
      return gaps.length >= 2 && gaps.slice(-2).every(gap => gap >= min && gap <= max) && gaps.filter(gap => gap < min).length * 10 <= gaps.length;
    };
    // The odd thing bought there as well is left aside, when nearly all the rest is at the one price.
    const atPrice = payments.filter(row => pricePence(row) === pricePence(payments[payments.length - 1]!));
    const series = [atPrice, payments].find(one => one.length * 10 >= payments.length * 9 && cameBack(one));
    if (series) addSeries(series, rhythm('monthly'));
  }
  return candidates.sort((a, b) => compare(a.key, b.key));
};

/** One monthly suggestion for payments at a price a store is known to charge: one payment is enough to ask about. */
export const pricedCandidate = (payments: readonly MockTransaction[]): RecurringCandidate => {
  const latest = payments[payments.length - 1]!;
  return {
    key: withPrice(paymentKey(latest), pricePence(latest)),
    name: latest.merchant?.trim() || latest.name.trim(),
    accountId: latest.bankAccountId || latest.accountId,
    amount: Math.round((latest.chargedAmount ?? latest.amount) * 100) / 100,
    frequency: 'monthly',
    lastPaidDate: latest.date,
    payments: [...payments],
    stale: false,
  };
};

/* ---- One subscription, several bank names ---- */

/**
 * How often two payment lists pay within the same period. Two subscriptions
 * running side by side do it every time; one whose name, card or price changed
 * does it once at most, on the day it changed over.
 */
const clashes = (left: readonly MockTransaction[], right: readonly MockTransaction[], frequency: RecurringBill['frequency']): number => {
  const { min } = cadences.find(cadence => cadence.frequency === frequency)!;
  const days = [...left.map(row => [epochDay(row.date)!, 0] as const), ...right.map(row => [epochDay(row.date)!, 1] as const)]
    .sort((a, b) => a[0] - b[0]);
  return days.filter(([day, side], index) => index > 0 && days[index - 1]![1] !== side && day - days[index - 1]![0] < min).length;
};

/**
 * More than one payment missed between two lists, and no price in one within twice any in the other: the shop's other
 * service, not the first under a new name. Either alone is common for one subscription: a card that lapsed, or a new
 * plan. Every price counts, because the first one back can be an offer or part of a month.
 */
const isAnotherService = (left: readonly MockTransaction[], right: readonly MockTransaction[], frequency: RecurringBill['frequency']): boolean => {
  const { max } = cadences.find(cadence => cadence.frequency === frequency)!;
  const days = (rows: readonly MockTransaction[]) => rows.map(row => epochDay(row.date)!);
  const gap = (before: number[], after: number[]) => Math.min(...after) - Math.max(...before);
  if (Math.max(gap(days(left), days(right)), gap(days(right), days(left))) <= max * 2) return false;
  const prices = new Set(right.map(pricePence));
  return ![...new Set(left.map(pricePence))].some(a => [...prices].some(b => Math.max(a, b) <= Math.min(a, b) * 2));
};

/** Paid in turn, and close enough in time or price to be one subscription. */
const isOneSubscription = (left: readonly MockTransaction[], right: readonly MockTransaction[], frequency: RecurringBill['frequency']): boolean =>
  clashes(left, right, frequency) <= 1 && !isAnotherService(left, right, frequency);

/** Several suggestions as one: every payment, and the newest one's price, account and rhythm. */
export const joinCandidates = (parts: readonly RecurringCandidate[]): RecurringCandidate => {
  const all = parts.flatMap(part => part.parts ?? [part]).sort((a, b) => compare(a.lastPaidDate, b.lastPaidDate) || compare(a.key, b.key));
  const newest = all[all.length - 1]!;
  if (all.length === 1) return newest;
  return {
    ...newest,
    key: joinDetectionKeys(all.map(part => part.key)),
    payments: all.flatMap(part => part.payments).sort((a, b) => compare(a.date, b.date) || compare(a.id, b.id)),
    parts: all,
  };
};

/**
 * One service a bank prints under its name or its maker's. Listed by hand, not read from the logo: one brand can sell
 * two (Google One and Workspace), and joining those hides the one still paid. An API is billed apart from the plan.
 */
const ONE_SERVICE: readonly (readonly [RegExp, string])[] = [
  [/^(openai|chatgpt)\b(?!.*\bapi\b)/, 'openai'],
  [/^(anthropic|claude (ai|sub|pro|max))\b(?!.*\bapi\b)/, 'anthropic'],
  [/^cursor( ai\b| com\b|$)/, 'cursor'],
];

/** A name with no letters the shop rules know, such as an account number, is its own shop. */
const shopOf = (name: string): string =>
  ONE_SERVICE.find(([says]) => says.test(normalizeName(name)))?.[1] ?? (resolveMerchant(name).slug || name.trim().toLowerCase());

/**
 * Joins suggestions from the same shop, on any account, that never pay side by side. Any that do stay apart, and so
 * do a second service begun long after the first ended (`isAnotherService`) and those told apart by price: they were followed as far as they go when they were found.
 */
export const joinSameShop = (candidates: readonly RecurringCandidate[]): RecurringCandidate[] => {
  const joined: RecurringCandidate[][] = [];
  const priced = ({ key }: RecurringCandidate) => detectionKeys(key).some(one => priceInKey(one) !== undefined);
  for (const candidate of [...candidates].sort((a, b) => compare(a.payments[0]!.date, b.payments[0]!.date) || compare(a.key, b.key))) {
    // The newest first: a new name follows the one it came straight after.
    const same = priced(candidate) ? undefined : [...joined].reverse().find(([first, ...rest]) => !priced(first!) && first!.frequency === candidate.frequency && shopOf(first!.name) === shopOf(candidate.name)
      && isOneSubscription([first!, ...rest].flatMap(part => part.payments), candidate.payments, candidate.frequency));
    if (same) same.push(candidate);
    else joined.push([candidate]);
  }
  return joined.map(joinCandidates).sort((a, b) => compare(a.key, b.key));
};

/**
 * The bill a suggestion looks like a new bank name for: the same shop and
 * rhythm, never paid side by side, and not the shop's other service. A bill with no payment at the bank yet
 * cannot show that, so its price has to match instead.
 */
export const billLikeCandidate = (
  candidate: RecurringCandidate,
  bills: readonly RecurringBill[],
  paid: ReadonlyMap<string, readonly MockTransaction[]>,
): RecurringBill | undefined => bills.find(bill => {
  if (bill.status === 'dismissed' || bill.frequency !== candidate.frequency) return false;
  const seen = paid.get(bill.id) ?? [];
  const names = [bill.name, bill.provider, ...seen.slice(0, 1).map(row => row.merchant?.trim() || row.name)];
  return names.some(name => !!name && shopOf(name) === shopOf(candidate.name))
    && (seen.length > 0 ? isOneSubscription(seen, candidate.payments, bill.frequency) : bill.amount === candidate.amount);
});

/**
 * The day a monthly payment usually leaves. Banks move it past a weekend, so
 * the last one alone can be late. Of several bank names, only the newest
 * counts: the day often moves with the name.
 */
export const usualDay = (candidate: Pick<RecurringCandidate, 'frequency' | 'lastPaidDate' | 'payments' | 'parts'>): number => {
  const { frequency, lastPaidDate, payments } = candidate.parts?.[candidate.parts.length - 1] ?? candidate;
  const day = (date: string) => Number(date.slice(8, 10));
  if (frequency !== 'monthly') return day(lastPaidDate);
  return commonDay(payments) ?? day(lastPaidDate);
};

/**
 * The bill with a suggestion's bank names added to its own. When the suggestion
 * is newer than the bill's last payment at the bank, its price, rhythm, date
 * and account are what the bill is now. A tick by hand says nothing of those,
 * so it is not compared.
 */
export const linkCandidate = (bill: RecurringBill, candidate: RecurringCandidate, paid: readonly MockTransaction[], today: string): RecurringBill => {
  // A bill matched by its name alone keeps those payments once it goes by keys.
  const own = bill.detectionKey ? detectionKeys(bill.detectionKey) : paid.map(paymentKey);
  const linked: RecurringBill = { ...bill, detectionKey: joinDetectionKeys([...own, ...detectionKeys(candidate.key)], refusedKeys(bill.detectionKey)) };
  const newest = paid.reduce((latest, row) => (row.date > latest ? row.date : latest), '');
  if (candidate.stale || candidate.lastPaidDate <= newest) return linked;
  const moved: RecurringBill = {
    ...linked,
    status: 'active',
    amount: candidate.amount,
    frequency: candidate.frequency,
    dueDate: usualDay(candidate),
    dueMonth: Number(candidate.lastPaidDate.slice(5, 7)),
    linkedAccountId: candidate.accountId ?? bill.linkedAccountId,
  };
  moved.paidForDueDate = coverageAfterEdit(bill, moved);
  // A new rhythm rebuilds the period a tick covers, but never brings back one taken off.
  if (moved.frequency !== bill.frequency) moved.isPaid = bill.isPaid && isRecurringPaidForPeriod(moved, today);
  return moved;
};

/**
 * Each bill with the names, cards and prices its own payments have moved on to, so a new one is known the month it
 * comes. Only what is newer than the bill's own, and never past a name taken off by hand or one another bill has: a
 * payment settles one bill. Active bills choose first.
 */
export const followBills = (bills: readonly RecurringBill[], candidates: readonly RecurringCandidate[]): RecurringBill[] => {
  const moved = candidates.filter(candidate => candidate.parts);
  const taken = bills.flatMap(bill => detectionKeys(bill.detectionKey));
  const followed = new Map<string, RecurringBill>();
  for (const bill of [...bills].sort((a, b) => Number(isActiveRecurring(b)) - Number(isActiveRecurring(a)))) {
    const [known, refused] = [detectionKeys(bill.detectionKey), refusedKeys(bill.detectionKey)];
    const more = moved.flatMap(({ parts }) => {
      const own = parts!.map(part => known.some(key => keysMeet(key, part.key)));
      if (!own.includes(true)) return [];
      const newer = parts!.slice(own.lastIndexOf(true) + 1).map(part => part.key);
      const end = newer.findIndex(key => [...taken, ...refused].some(other => keysMeet(key, other)));
      return end < 0 ? newer : newer.slice(0, end);
    });
    if (more.length === 0) continue;
    taken.push(...more);
    followed.set(bill.id, { ...bill, detectionKey: joinDetectionKeys([...known, ...more], refused) });
  }
  return bills.map(bill => followed.get(bill.id) ?? bill);
};

/** A bank's wording as a name to read: no direct debit reference, no capitals. The owner can call the bill anything. */
export const billNameFrom = (raw: string): string => {
  const plain = raw.replace(/^gc re\s+/i, '').replace(/\s+-\s+\S*\d\S*\s*$/, '');
  return brandOf(plain)?.label ?? (canonicalMerchantName(plain) || raw.trim());
};

/** Everything the bank already says about a bill. */
export const draftFromCandidate = (candidate: RecurringCandidate): Omit<RecurringBill, 'id'> => ({
  // No paid date: the bank rows say which month each payment settled, and a date alone gives one that slipped past
  // the month's end to the wrong month.
  name: billNameFrom(candidate.name),
  amount: candidate.amount,
  frequency: candidate.frequency,
  dueDate: usualDay(candidate),
  dueMonth: Number(candidate.lastPaidDate.slice(5, 7)),
  linkedAccountId: candidate.accountId,
  detectionKey: candidate.key,
  status: 'active',
  isPaid: false,
});

/** The name inside a key, which is in lower case; a key that is not one of ours, as it is. */
const nameInKey = (key: string): string => {
  try { return String((JSON.parse(key) as unknown[])[0]); } catch { return key; }
};

/** The owner's other active bills from a shop this one is from, by the same test that joins suggestions. */
export const billsFromSameShop = (
  draft: Pick<RecurringBill, 'name' | 'provider' | 'detectionKey'> & { id?: string },
  bills: readonly RecurringBill[],
): RecurringBill[] => {
  const shops = (bill: Pick<RecurringBill, 'name' | 'provider' | 'detectionKey'>) =>
    [bill.name, bill.provider, ...detectionKeys(bill.detectionKey).map(nameInKey)]
      .flatMap(name => (name?.trim() ? [shopOf(billNameFrom(name))] : []));
  const own = new Set(shops(draft));
  return bills.filter(bill => bill.id !== draft.id && isActiveRecurring(bill) && shops(bill).some(shop => own.has(shop)))
    .sort((a, b) => a.name.localeCompare(b.name));
};

export interface BankName { key: string; name: string; count: number }

/**
 * Each bank name behind a bill, newest first, with how many payments used it, then those taken off, so one can go
 * back on. A key says its name in lower case, which does until a payment is seen.
 */
export const bankNames = (stored: string | undefined, payments: readonly MockTransaction[]): BankName[] => {
  const newestFirst = [...payments].sort((a, b) => compare(b.date, a.date));
  return [...detectionKeys(stored), ...refusedKeys(stored)].map(key => {
    const rows = newestFirst.filter(row => keyMatches(new Set([key]), row));
    const price = priceInKey(key);
    const name = rows[0]?.merchant?.trim() || rows[0]?.name.trim() || nameInKey(key);
    return { key, name: price === undefined ? name : `${name}, £${(price / 100).toFixed(2)}`, count: rows.length, newest: rows[0]?.date ?? '' };
  }).sort((a, b) => compare(b.newest, a.newest)).map(({ key, name, count }) => ({ key, name, count }));
};
