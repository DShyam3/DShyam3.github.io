/**
 * Cross-account Subscription Lifecycle Engine (2020 -> now).
 *
 * Groups spending outflows by canonical merchant slug across ALL accounts so
 * switching cards (e.g. HSBC -> Amex) preserves one continuous subscription.
 * Detects start date, end date, active vs. cancelled vs. paused/restarted,
 * lifetime spend, annualised burn, price changes (price creep), and upcoming
 * renewals. Pure TypeScript, zero AI dependency.
 */

import { epochDay, isoOfEpochDay } from './dates';
import { canonicalMerchantName, resolveMerchant } from './merchant';

export type SubscriptionFrequency = 'weekly' | 'monthly' | 'quarterly' | 'annually';
export type SubscriptionStatus = 'active' | 'cancelled' | 'paused_restarted' | 'annual_upcoming';

export interface SubscriptionPriceChange {
  from: number;
  to: number;
  changedOn: string;
  deltaPercent: number;
}

export interface SubscriptionLifecycle {
  slug: string;
  canonicalName: string;
  frequency: SubscriptionFrequency;
  status: SubscriptionStatus;
  firstPaidDate: string;
  lastPaidDate: string;
  tenureMonths: number;
  paymentCount: number;
  currentAmount: number;
  annualisedCost: number;
  monthlyEquivalent: number;
  lifetimeSpend: number;
  priceHistory: SubscriptionPriceChange[];
  nextExpectedDate: string | null;
  daysUntilRenewal: number | null;
  accountIds: string[];
}

export interface SubscriptionRadarSummary {
  subscriptions: SubscriptionLifecycle[];
  activeCount: number;
  cancelledCount: number;
  monthlyBurn: number;
  annualBurn: number;
  lifetimeTotal: number;
  upcomingRenewals: SubscriptionLifecycle[];
}

export interface SubscriptionInputTransaction {
  id: string;
  name: string;
  merchant?: string | null;
  /** Positive = spend. */
  amount: number;
  /** The price, where a refund was taken off `amount`. */
  chargedAmount?: number;
  /** YYYY-MM-DD. */
  date: string;
  accountId?: string;
  bankAccountId?: string;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Merchants that repeat frequently by nature (groceries, coffee, transit) are not subscriptions. */
const NON_SUBSCRIPTION_SLUGS = new Set([
  'tesco', 'sainsburys', 'asda', 'morrisons', 'lidl', 'aldi', 'waitrose', 'marks-and-spencer',
  'co-op', 'iceland', 'ocado', 'tfl', 'uber', 'uber-eats', 'deliveroo', 'just-eat',
  'pret-a-manger', 'starbucks', 'costa', 'caffe-nero', 'greggs', 'mcdonalds', 'boots', 'amazon',
]);

/** Categories whose regular payments are bills or habits: rent, power, food, fares. */
const LIVING_COST_CATEGORIES = new Set([
  'housing', 'home', 'home & bills', 'rent', 'mortgage', 'utilities', 'bills', 'bills & utilities', 'council tax', 'insurance',
  'groceries', 'food & drink', 'eating out', 'dining', 'transport', 'transportation', 'debt', 'savings',
]);

/**
 * The payments that could be subscriptions. Rent repeats every month too, but nobody would look for it there.
 * A shop is in or out by its newest payment: dropping only some would read as a cancelled subscription.
 */
export function subscriptionPayments<T extends SubscriptionInputTransaction & { category?: string | null }>(ledger: readonly T[]): T[] {
  const slugOf = (tx: T) => resolveMerchant((tx.merchant || tx.name).trim()).slug;
  const newest = new Map<string, T>();
  for (const tx of ledger) {
    if (tx.amount <= 0) continue;
    const slug = slugOf(tx);
    const seen = newest.get(slug);
    if (!seen || tx.date > seen.date) newest.set(slug, tx);
  }
  return ledger.filter(tx => !LIVING_COST_CATEGORIES.has(((newest.get(slugOf(tx)) ?? tx).category ?? '').trim().toLowerCase()));
}

const CADENCE_SPECS: Array<{
  frequency: SubscriptionFrequency;
  minGap: number;
  maxGap: number;
  expectedGap: number;
  staleAfterDays: number;
  minPayments: number;
  perYear: number;
}> = [
  { frequency: 'weekly', minGap: 5, maxGap: 9, expectedGap: 7, staleAfterDays: 21, minPayments: 4, perYear: 52 },
  { frequency: 'monthly', minGap: 25, maxGap: 36, expectedGap: 30, staleAfterDays: 45, minPayments: 3, perYear: 12 },
  { frequency: 'quarterly', minGap: 80, maxGap: 105, expectedGap: 91, staleAfterDays: 120, minPayments: 3, perYear: 4 },
  { frequency: 'annually', minGap: 345, maxGap: 385, expectedGap: 365, staleAfterDays: 400, minPayments: 2, perYear: 1 },
];

/** `price` is what was charged; `amount` is that less any refund. */
interface PaidRow { day: number; date: string; amount: number; price: number; rawName: string; accountId?: string }

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
};

/**
 * Detects full subscription lifecycles across all accounts in `transactions`.
 * `today` is YYYY-MM-DD so tests are deterministic.
 */
export function detectSubscriptionLifecycles(
  transactions: readonly SubscriptionInputTransaction[],
  today: string,
): SubscriptionRadarSummary {
  const todayDay = epochDay(today);
  if (todayDay === undefined) {
    return { subscriptions: [], activeCount: 0, cancelledCount: 0, monthlyBurn: 0, annualBurn: 0, lifetimeTotal: 0, upcomingRenewals: [] };
  }

  // Group positive outflows by canonical merchant slug across all accounts
  const bySlug = new Map<string, PaidRow[]>();
  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    const day = epochDay(tx.date);
    if (day === undefined || day > todayDay) continue;
    const rawName = (tx.merchant || tx.name || '').trim();
    if (!rawName) continue;
    const resolved = resolveMerchant(rawName);
    if (!resolved.slug || resolved.slug.length < 2 || NON_SUBSCRIPTION_SLUGS.has(resolved.slug)) continue;
    const list = bySlug.get(resolved.slug) ?? [];
    list.push({
      day,
      date: tx.date,
      amount: round2(tx.amount),
      price: round2(tx.chargedAmount ?? tx.amount),
      rawName,
      accountId: tx.bankAccountId || tx.accountId,
    });
    bySlug.set(resolved.slug, list);
  }

  const subscriptions: SubscriptionLifecycle[] = [];

  for (const [slug, rawRows] of bySlug) {
    // Collapse same-day rows (pick largest) and sort oldest first
    const byDate = new Map<string, PaidRow>();
    for (const row of rawRows) {
      const existing = byDate.get(row.date);
      if (!existing || row.price > existing.price) byDate.set(row.date, row);
    }
    const rows = [...byDate.values()].sort((a, b) => a.day - b.day);
    if (rows.length < 2) continue;

    // Compute inter-payment gaps
    const gaps: number[] = [];
    for (let i = 1; i < rows.length; i += 1) {
      gaps.push(rows[i]!.day - rows[i - 1]!.day);
    }
    const medGap = median(gaps);
    const spec = CADENCE_SPECS.find(s => medGap >= s.minGap && medGap <= s.maxGap);
    if (!spec || rows.length < spec.minPayments) continue;

    // Require at least half of gaps to match the cadence (allows pauses/restarts without accepting random shopping)
    const matchingGaps = gaps.filter(g => g >= spec.minGap && g <= spec.maxGap).length;
    if (matchingGaps / gaps.length < 0.5) continue;

    // Require amount consistency: at least 60% of consecutive pairs within 30% of each other (subscriptions have steady tiers)
    let steadyPairs = 0;
    for (let i = 1; i < rows.length; i += 1) {
      const prev = rows[i - 1]!.price;
      const curr = rows[i]!.price;
      const ratio = Math.abs(curr - prev) / Math.max(prev, curr, 0.01);
      if (ratio <= 0.3) steadyPairs += 1;
    }
    if (steadyPairs / (rows.length - 1) < 0.6) continue;

    const first = rows[0]!;
    const last = rows[rows.length - 1]!;
    const daysSinceLast = todayDay - last.day;
    const hadLongPause = gaps.some(g => g > spec.staleAfterDays * 1.5);

    let status: SubscriptionStatus;
    if (daysSinceLast > spec.staleAfterDays) {
      status = 'cancelled';
    } else if (spec.frequency === 'annually') {
      status = 'annual_upcoming';
    } else if (hadLongPause) {
      status = 'paused_restarted';
    } else {
      status = 'active';
    }

    // Price change history (step changes >= 2% and >= £0.25)
    const priceHistory: SubscriptionPriceChange[] = [];
    for (let i = 1; i < rows.length; i += 1) {
      const prev = rows[i - 1]!.price;
      const curr = rows[i]!.price;
      const diff = Math.abs(curr - prev);
      const pct = prev > 0 ? Math.round(((curr - prev) / prev) * 1000) / 10 : 0;
      if (diff >= 0.25 && Math.abs(pct) >= 2) {
        priceHistory.push({ from: prev, to: curr, changedOn: rows[i]!.date, deltaPercent: pct });
      }
    }

    const lifetimeSpend = round2(rows.reduce((sum, r) => sum + r.amount, 0));
    const currentAmount = last.price;
    const annualisedCost = round2(currentAmount * spec.perYear);
    const monthlyEquivalent = round2(annualisedCost / 12);
    const tenureMonths = Math.max(1, Math.round((last.day - first.day) / 30.4375) + 1);

    let nextExpectedDate: string | null = null;
    let daysUntilRenewal: number | null = null;
    if (status !== 'cancelled') {
      let nextDay = last.day + spec.expectedGap;
      while (nextDay < todayDay) nextDay += spec.expectedGap;
      nextExpectedDate = isoOfEpochDay(nextDay);
      daysUntilRenewal = nextDay - todayDay;
    }

    const accountIds = [...new Set(rows.map(r => r.accountId).filter((id): id is string => Boolean(id)))];

    subscriptions.push({
      slug,
      canonicalName: canonicalMerchantName(last.rawName),
      frequency: spec.frequency,
      status,
      firstPaidDate: first.date,
      lastPaidDate: last.date,
      tenureMonths,
      paymentCount: rows.length,
      currentAmount,
      annualisedCost,
      monthlyEquivalent,
      lifetimeSpend,
      priceHistory,
      nextExpectedDate,
      daysUntilRenewal,
      accountIds,
    });
  }

  subscriptions.sort((a, b) => {
    const aActive = a.status !== 'cancelled' ? 0 : 1;
    const bActive = b.status !== 'cancelled' ? 0 : 1;
    return aActive - bActive || b.annualisedCost - a.annualisedCost || a.canonicalName.localeCompare(b.canonicalName);
  });

  const active = subscriptions.filter(s => s.status !== 'cancelled');
  const cancelled = subscriptions.filter(s => s.status === 'cancelled');
  const annualBurn = round2(active.reduce((sum, s) => sum + s.annualisedCost, 0));
  const monthlyBurn = round2(annualBurn / 12);
  const lifetimeTotal = round2(subscriptions.reduce((sum, s) => sum + s.lifetimeSpend, 0));
  const upcomingRenewals = active
    .filter(s => s.daysUntilRenewal !== null && s.daysUntilRenewal <= 14)
    .sort((a, b) => (a.daysUntilRenewal ?? 99) - (b.daysUntilRenewal ?? 99));

  return {
    subscriptions,
    activeCount: active.length,
    cancelledCount: cancelled.length,
    monthlyBurn,
    annualBurn,
    lifetimeTotal,
    upcomingRenewals,
  };
}
