import { isDueThisMonth } from '@/features/finance/finance-defaults';
import type { RecurringBill } from '@/features/finance/finance-types';
import { billTitle } from '@/lib/finance/bill-face';
import { priceOn } from '@/lib/finance/bill-plan';
import { billOccurrences, scheduleBills, type BillEvidence } from '@/lib/finance/bill-schedule';
import { toISODate } from '@/lib/finance/dates';
import { isActiveRecurring, tickIsForEarlierDate } from '@/lib/finance/recurring-detection';

/** First and last day of the month `ahead` months after the one `today` is in. */
export const monthRange = (today: string, ahead: number) => {
  const year = Number(today.slice(0, 4));
  const index = Number(today.slice(5, 7)) - 1 + ahead;
  const from = toISODate(new Date(year, index, 1));
  return { from, to: toISODate(new Date(year, index + 1, 0)), year: Number(from.slice(0, 4)), month: Number(from.slice(5, 7)) };
};

export type BillRowStatus = 'due' | 'late' | 'paid' | 'seen';

export interface BillRow {
  bill: RecurringBill;
  /** This month's date for the bill; a weekly bill shows the first one not settled, else its last. */
  date?: string;
  status: BillRowStatus;
  /** A tick today would be about another date than this one, so none is offered. */
  noTick: boolean;
}

const settledRow = (row: BillRow) => row.status === 'paid' || row.status === 'seen';

/** The active bills due this month: unpaid first by date, then settled by date. */
export const monthRows = (
  bills: readonly RecurringBill[],
  currentMonth: number,
  settled: ReadonlySet<string>,
  today: string,
  evidence: BillEvidence = new Map(),
): BillRow[] => {
  const { from, to } = monthRange(today, 0);
  return bills
    .filter(bill => isActiveRecurring(bill) && isDueThisMonth(bill, currentMonth))
    .map((bill): BillRow => {
      const visits = bill.frequency === 'weekly' ? scheduleBills([bill], from, to, today, evidence).occurrences : [];
      const visit = visits.find(o => o.status === 'due' || o.status === 'overdue') ?? visits[visits.length - 1];
      if (visit) return { bill, date: visit.date, status: visit.status === 'overdue' ? 'late' : visit.status, noTick: bill.isPaid || visit.date > today };
      const dates = billOccurrences(bill, from, to);
      const date = dates.find(d => d >= today) ?? dates[dates.length - 1];
      const noTick = tickIsForEarlierDate(bill, today);
      const status: BillRowStatus = settled.has(bill.id)
        ? (!bill.isPaid || noTick ? 'seen' : 'paid')
        : date !== undefined && date < today ? 'late' : 'due';
      return { bill, date, status, noTick };
    })
    .sort((a, b) => Number(settledRow(a)) - Number(settledRow(b))
      || (a.date ?? '').localeCompare(b.date ?? '') || a.bill.name.localeCompare(b.bill.name));
};

/** Active bills not due this month, soonest first, with the next date each falls on. */
export const laterBills = (bills: readonly RecurringBill[], currentMonth: number, today: string) => {
  const from = monthRange(today, 1).from;
  const to = monthRange(today, 12).to;
  return bills
    .filter(bill => isActiveRecurring(bill) && !isDueThisMonth(bill, currentMonth))
    .map(bill => ({ bill, date: billOccurrences(bill, from, to)[0] }))
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.bill.name.localeCompare(b.bill.name));
};

export interface AheadMonth {
  year: number;
  month: number;
  total: number;
  /** What the month's extras add up to. */
  extraTotal: number;
  /** Bills that do not fall in every one of the twelve months, largest first. */
  extras: { name: string; amount: number }[];
}

/** The twelve months starting next month, each with every active bill that falls in it, summed in pence. */
export const monthsAhead = (
  bills: readonly RecurringBill[],
  today: string,
  evidence: BillEvidence = new Map(),
): AheadMonth[] => {
  const ranges = Array.from({ length: 12 }, (_, i) => monthRange(today, i + 1));
  const active = bills.filter(isActiveRecurring).map(bill => {
    const latest = evidence.get(bill.id)?.find(date => date <= today);
    const pence = (date: string) => { const price = Math.round(priceOn(bill, date) * 100); return Number.isSafeInteger(price) ? price : 0; };
    return { name: billTitle(bill), sums: ranges.map(r => billOccurrences(bill, r.from, r.to, latest).map(pence)) };
  });
  return ranges.map(({ year, month }, i) => {
    let total = 0;
    let extraTotal = 0;
    const extras: AheadMonth['extras'] = [];
    for (const { name, sums } of active) {
      const sum = sums[i].reduce((all, price) => all + price, 0);
      total += sum;
      if (sum !== 0 && sums.some(due => due.length === 0)) {
        extraTotal += sum;
        extras.push({ name, amount: sum / 100 });
      }
    }
    extras.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
    return { year, month, total: total / 100, extraTotal: extraTotal / 100, extras };
  });
};

/** The highest month, the earliest on a tie; null when there are none or all cost the same. */
export const dearestMonth = (months: readonly AheadMonth[]): AheadMonth | null =>
  months.every(m => m.total === months[0].total)
    ? null
    : months.reduce((best, m) => (m.total > best.total ? m : best));

export const yearTotal = (months: readonly AheadMonth[]): number =>
  months.reduce((pence, m) => pence + Math.round(m.total * 100), 0) / 100;

/** A round gridline step that fits `max` into four steps. */
export const axisStep = (max: number): number => {
  if (!(max > 0)) return 1;
  const unit = 10 ** Math.floor(Math.log10(max / 4));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(n => n * unit).find(step => step * 4 >= max) ?? unit * 10;
};
