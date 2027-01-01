import { epochDay } from '@/lib/finance/dates';
import type { SubscriptionLifecycle } from '@/lib/finance/subscription-lifecycle';

/** The monthly check-up. Answers are kept as keys in the dismissed-suggestions store. */

export const keepKey = (today: string, id: string): string => `subcheck:keep:${today.slice(0, 7)}:${id}`;
export const cancelKey = (today: string, id: string): string => `subcheck:cancel:${today}:${id}`;

const CANCEL = /^subcheck:cancel:(\d{4}-\d{2}-\d{2}):(.+)$/;
const KEEP = /^subcheck:keep:(\d{4}-\d{2}):(.+)$/;

export interface Cancelling {
  sub: SubscriptionLifecycle;
  /** Every cancel key behind it, all to be removed to take it back. */
  keys: string[];
  markedOn: string;
  /** The latest payment, where it is dated after the day it was marked. */
  chargedOn: string | null;
}

/** A mark is over once payments stopped for too long after it: what is paid since is a new subscription. */
const restarted = ({ paidDates, staleAfterDays }: SubscriptionLifecycle, markedOn: string): boolean =>
  paidDates.some((date, i) => i > 0 && date > markedOn && epochDay(date)! - epochDay(paidDates[i - 1]!)! > staleAfterDays);

export function subscriptionCheck(
  subscriptions: readonly SubscriptionLifecycle[],
  stored: ReadonlySet<string>,
  today: string,
): { due: SubscriptionLifecycle[]; cancelling: Cancelling[] } {
  const due: SubscriptionLifecycle[] = [];
  const cancelling: Cancelling[] = [];
  const marks = [...stored].filter(key => key.startsWith('subcheck:'));
  const live = subscriptions
    .filter(s => s.status !== 'cancelled')
    .sort((a, b) => b.annualisedCost - a.annualisedCost || a.canonicalName.localeCompare(b.canonicalName));
  for (const sub of live) {
    // The id is the earliest payment's, which older imported history replaces; the payment stays in the group.
    const own = new Set([sub.id, ...sub.paymentIds]);
    const cancels = marks.flatMap(key => {
      const [, date, id] = CANCEL.exec(key) ?? [];
      return date && id && own.has(id) && !restarted(sub, date) ? [{ key, date }] : [];
    });
    if (cancels.length > 0) {
      const markedOn = cancels.map(c => c.date).sort().at(-1)!;
      cancelling.push({ sub, keys: cancels.map(c => c.key), markedOn, chargedOn: sub.lastPaidDate > markedOn ? sub.lastPaidDate : null });
      continue;
    }
    const kept = marks.some(key => {
      const [, month, id] = KEEP.exec(key) ?? [];
      return month === today.slice(0, 7) && own.has(id!);
    });
    if (!kept) due.push(sub);
  }
  return { due, cancelling };
}
