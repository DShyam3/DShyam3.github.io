/**
 * What subscriptions cost, and which have crept up.
 *
 * Rules over the lifecycle rows `detectSubscriptionLifecycles` already built:
 * nothing is re-detected here, and no figure comes from a model.
 */

import { epochDay } from './dates';
import type { SubscriptionFrequency, SubscriptionLifecycle } from './subscription-lifecycle';

export interface SubscriptionPriceRise {
  id: string;
  slug: string;
  canonicalName: string;
  frequency: SubscriptionFrequency;
  /** Price before the earliest change in the window. */
  from: number;
  /** The price now. */
  to: number;
  /** to − from, per payment, pence-rounded. */
  delta: number;
  /** Extra paid over a year at the new price, pence-rounded. */
  extraPerYear: number;
  /** 1 dp. */
  changePercent: number;
  /** YYYY-MM-DD of the latest change in the window. */
  lastChangedOn: string;
}

export interface SubscriptionCostShare {
  id: string;
  slug: string;
  canonicalName: string;
  frequency: SubscriptionFrequency;
  currentAmount: number;
  annualisedCost: number;
  /** Share of the summed annualised cost, 1 dp. */
  sharePercent: number;
}

export interface SubscriptionAudit {
  priceRises: SubscriptionPriceRise[];
  byYearlyCost: SubscriptionCostShare[];
  annualTotal: number;
  monthlyTotal: number;
  riseExtraPerYear: number;
}

/** A price change counts as a rise this many days back, today's date included. */
export const PRICE_RISE_WINDOW_DAYS = 365;

const PERIODS_PER_YEAR: Record<SubscriptionFrequency, number> = {
  weekly: 52,
  monthly: 12,
  quarterly: 4,
  annually: 1,
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

export const auditSubscriptions = (
  subs: readonly SubscriptionLifecycle[],
  today: string,
): SubscriptionAudit => {
  const todayDay = epochDay(today);
  if (todayDay === undefined) {
    return { priceRises: [], byYearlyCost: [], annualTotal: 0, monthlyTotal: 0, riseExtraPerYear: 0 };
  }
  const live = subs.filter(s => s.status !== 'cancelled');
  const byName = (a: { canonicalName: string }, b: { canonicalName: string }) =>
    a.canonicalName.localeCompare(b.canonicalName);

  const priceRises: SubscriptionPriceRise[] = [];
  for (const s of live) {
    const inWindow = s.priceHistory
      .map(c => ({ c, day: epochDay(c.changedOn) }))
      .filter(
        (x): x is { c: typeof x.c; day: number } =>
          x.day !== undefined && x.day <= todayDay && x.day >= todayDay - PRICE_RISE_WINDOW_DAYS,
      )
      .sort((a, b) => a.day - b.day);
    if (inWindow.length === 0) continue;
    const from = inWindow[0].c.from;
    const to = s.currentAmount;
    if (!(to > from) || from <= 0) continue;
    priceRises.push({
      id: s.id,
      slug: s.slug,
      canonicalName: s.canonicalName,
      frequency: s.frequency,
      from,
      to,
      delta: round2(to - from),
      extraPerYear: round2((to - from) * PERIODS_PER_YEAR[s.frequency]),
      changePercent: round1(((to - from) / from) * 100),
      lastChangedOn: inWindow[inWindow.length - 1].c.changedOn,
    });
  }
  priceRises.sort((a, b) => b.extraPerYear - a.extraPerYear || byName(a, b));

  const annualTotal = round2(live.reduce((n, s) => n + s.annualisedCost, 0));
  const byYearlyCost = live
    .map(s => ({
      id: s.id,
      slug: s.slug,
      canonicalName: s.canonicalName,
      frequency: s.frequency,
      currentAmount: s.currentAmount,
      annualisedCost: s.annualisedCost,
      sharePercent: annualTotal > 0 ? round1((s.annualisedCost / annualTotal) * 100) : 0,
    }))
    .sort((a, b) => b.annualisedCost - a.annualisedCost || byName(a, b));

  return {
    priceRises,
    byYearlyCost,
    annualTotal,
    monthlyTotal: round2(annualTotal / 12),
    riseExtraPerYear: round2(priceRises.reduce((n, r) => n + r.extraPerYear, 0)),
  };
};
