/**
 * Snoop-style deterministic Proactive Insights Feed.
 *
 * Surfaces actionable, plain-English observations directly from ledger rows
 * (zero AI dependency):
 *  - Duplicate same-day charges
 *  - FX / bank / interest fee leaks over the last 12 months
 *  - Active subscription price hikes
 *  - Upcoming annual subscription renewals (within 14 days)
 */

import { epochDay } from './dates';
import { canonicalMerchantName, resolveMerchant } from './merchant';
import type { SubscriptionLifecycle } from './subscription-lifecycle';

export type FinanceInsightSeverity = 'warning' | 'info';

export type FinanceInsight =
  | {
      code: 'duplicate_charge';
      fingerprint: string;
      severity: 'warning';
      merchantName: string;
      amount: number;
      date: string;
      count: number;
      transactionIds: string[];
    }
  | {
      code: 'fee_leak';
      fingerprint: string;
      severity: 'info';
      total12m: number;
      count: number;
      /** Newest first. */
      transactionIds: string[];
    }
  | {
      code: 'subscription_price_hike';
      fingerprint: string;
      severity: 'warning';
      merchantName: string;
      slug: string;
      from: number;
      to: number;
      deltaPercent: number;
      changedOn: string;
    }
  | {
      code: 'annual_renewal_soon';
      fingerprint: string;
      severity: 'info';
      merchantName: string;
      slug: string;
      amount: number;
      daysUntilRenewal: number;
      nextExpectedDate: string;
    };

export interface InsightTransaction {
  id: string;
  name: string;
  merchant?: string | null;
  amount: number;
  date: string;
}

const FEE_LEAK_PATTERN = /\b(non[-\s]?sterling|foreign\s+currency\s+fee|fx\s+fee|overdraft\s+fee|late\s+payment\s+fee|interest\s+charged|cash\s+advance\s+fee)\b/i;

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function deriveFinanceInsights(
  transactions: readonly InsightTransaction[],
  subscriptions: readonly SubscriptionLifecycle[],
  today: string,
  dismissedFingerprints: ReadonlySet<string> = new Set(),
): FinanceInsight[] {
  const todayDay = epochDay(today);
  if (todayDay === undefined) return [];

  const insights: FinanceInsight[] = [];

  // 1. Duplicate same-day charges in the last 30 days (amount >= £5)
  const dupeBuckets = new Map<string, { merchantName: string; amount: number; date: string; transactionIds: string[] }>();
  let feeTotal12m = 0;
  const fees: InsightTransaction[] = [];

  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    const day = epochDay(tx.date);
    if (day === undefined || day > todayDay) continue;
    const age = todayDay - day;

    if (age <= 365 && FEE_LEAK_PATTERN.test(tx.name)) {
      feeTotal12m += tx.amount;
      fees.push(tx);
    }

    if (age <= 30 && tx.amount >= 5) {
      const slug = resolveMerchant((tx.merchant || tx.name || '').trim()).slug;
      if (!slug) continue;
      const key = `${slug}|${tx.date}|${Math.round(tx.amount * 100)}`;
      const existing = dupeBuckets.get(key);
      if (existing) {
        existing.transactionIds.push(tx.id);
      } else {
        dupeBuckets.set(key, {
          merchantName: canonicalMerchantName(tx.merchant || tx.name),
          amount: round2(tx.amount),
          date: tx.date,
          transactionIds: [tx.id],
        });
      }
    }
  }

  for (const [key, bucket] of dupeBuckets) {
    if (bucket.transactionIds.length < 2) continue;
    const fingerprint = `insight:dupe:${key}`;
    if (dismissedFingerprints.has(fingerprint)) continue;
    insights.push({
      code: 'duplicate_charge',
      fingerprint,
      severity: 'warning',
      merchantName: bucket.merchantName,
      amount: bucket.amount,
      date: bucket.date,
      count: bucket.transactionIds.length,
      transactionIds: bucket.transactionIds,
    });
  }

  // 2. Active subscription price hikes (most recent change > +5% within last 120 days)
  for (const sub of subscriptions) {
    if (sub.status === 'cancelled') continue;
    const latestChange = sub.priceHistory[sub.priceHistory.length - 1];
    if (latestChange && latestChange.deltaPercent > 5) {
      const changeDay = epochDay(latestChange.changedOn);
      if (changeDay !== undefined && todayDay - changeDay <= 120) {
        const fingerprint = `insight:hike:${sub.slug}:${latestChange.changedOn}`;
        if (!dismissedFingerprints.has(fingerprint)) {
          insights.push({
            code: 'subscription_price_hike',
            fingerprint,
            severity: 'warning',
            merchantName: sub.canonicalName,
            slug: sub.slug,
            from: latestChange.from,
            to: latestChange.to,
            deltaPercent: latestChange.deltaPercent,
            changedOn: latestChange.changedOn,
          });
        }
      }
    }

    // 3. Annual subscription renewing within 14 days
    if (
      sub.frequency === 'annually'
      && sub.daysUntilRenewal !== null
      && sub.daysUntilRenewal <= 14
      && sub.nextExpectedDate
    ) {
      const fingerprint = `insight:annual:${sub.slug}:${sub.nextExpectedDate}`;
      if (!dismissedFingerprints.has(fingerprint)) {
        insights.push({
          code: 'annual_renewal_soon',
          fingerprint,
          severity: 'info',
          merchantName: sub.canonicalName,
          slug: sub.slug,
          amount: sub.currentAmount,
          daysUntilRenewal: sub.daysUntilRenewal,
          nextExpectedDate: sub.nextExpectedDate,
        });
      }
    }
  }

  // 4. FX / bank fee leaks over the last 12 months
  if (feeTotal12m >= 5) {
    const fingerprint = `insight:fees:${today.slice(0, 7)}`;
    if (!dismissedFingerprints.has(fingerprint)) {
      insights.push({
        code: 'fee_leak',
        fingerprint,
        severity: 'info',
        total12m: round2(feeTotal12m),
        count: fees.length,
        transactionIds: fees.sort((a, b) => b.date.localeCompare(a.date)).map(tx => tx.id),
      });
    }
  }

  return insights.slice(0, 8);
}
