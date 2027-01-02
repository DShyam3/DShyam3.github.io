import { priceOn } from '@/lib/finance/bill-plan';
import type { Subscription } from '@/lib/finance/subscriptions';
import type { RecurringBill } from '@/lib/finance/types';
import { formatDayMonth } from '@/lib/format-date';
import { formatGBP } from '../../utils/calculations';

export const EACH: Record<RecurringBill['frequency'], string> = { weekly: 'a week', monthly: 'a month', quarterly: 'a quarter', annually: 'a year' };

/** A day with its month named, and the year when it is not this one. */
export const dayText = (date: string, today: string): string => formatDayMonth(date, { withYear: date.slice(0, 4) !== today.slice(0, 4) });

/** What one costs, in a line. */
export const priceText = ({ bill, free, usual }: Subscription, today: string): string => {
  const price = `${formatGBP(priceOn(bill, today))} ${EACH[bill.frequency]}`;
  if (free) return `${price}, given back each time`;
  if (usual?.skips) return `${formatGBP(usual.total / usual.times)} a time, ${usual.times} in the last year`;
  if (usual) return `about ${formatGBP(usual.total / usual.times)} ${EACH[bill.frequency]}`;
  const next = bill.plan?.next;
  return next && next.from > today ? `${price}, ${formatGBP(next.amount)} from ${dayText(next.from, today)}` : price;
};

const LARGE = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
/** 812 is "812 GB", 1200 is "1.2 TB". */
export const sizeText = (gb: number): string => (gb >= 1000 ? `${LARGE.format(gb / 1000)} TB` : `${LARGE.format(gb)} GB`);

/** "812", "812 GB" or "1.2 TB" in GB; null for anything else. Nothing typed is undefined. */
export const sizeTyped = (text: string): number | null | undefined => {
  if (!text.trim()) return undefined;
  const [, number, unit] = text.trim().match(/^(\d+(?:\.\d+)?|\.\d+)\s*(gb|tb)?$/i) ?? [];
  return number ? Number(number) * (unit?.toLowerCase() === 'tb' ? 1000 : 1) : null;
};
