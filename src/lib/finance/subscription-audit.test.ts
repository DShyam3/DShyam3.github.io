import { describe, expect, it } from 'vitest';
import { auditSubscriptions } from './subscription-audit';
import type { SubscriptionLifecycle } from './subscription-lifecycle';

const sub = (o: Partial<SubscriptionLifecycle> = {}): SubscriptionLifecycle => ({
  id: 'n1',
  slug: 'netflix',
  paymentIds: ['n1'],
  canonicalName: 'Netflix',
  frequency: 'monthly',
  status: 'active',
  firstPaidDate: '2024-01-01',
  lastPaidDate: '2026-09-01',
  paidDates: ['2026-09-01'],
  staleAfterDays: 45,
  tenureMonths: 30,
  paymentCount: 30,
  currentAmount: 12,
  annualisedCost: 144,
  monthlyEquivalent: 12,
  lifetimeSpend: 0,
  priceHistory: [],
  nextExpectedDate: null,
  daysUntilRenewal: null,
  accountIds: [],
  ...o,
});
const change = (from: number, to: number, changedOn: string) => ({
  from, to, changedOn, deltaPercent: ((to - from) / from) * 100,
});
const TODAY = '2026-09-15';

describe('auditSubscriptions price rises', () => {
  it('ignores a rise outside the 365-day window', () => {
    const s = sub({ priceHistory: [change(10, 12, '2025-09-14')] });
    expect(auditSubscriptions([s], TODAY).priceRises).toEqual([]);
  });

  it('includes a change exactly 365 days back', () => {
    const s = sub({ priceHistory: [change(10, 12, '2025-09-15')] });
    expect(auditSubscriptions([s], TODAY).priceRises).toHaveLength(1);
  });

  it('uses the earliest from and the current amount across two rises', () => {
    const s = sub({
      currentAmount: 14,
      priceHistory: [change(10, 12, '2026-01-10'), change(12, 14, '2026-08-01')],
    });
    expect(auditSubscriptions([s], TODAY).priceRises).toEqual([
      {
        id: 'n1', slug: 'netflix', canonicalName: 'Netflix', frequency: 'monthly',
        from: 10, to: 14, delta: 4, extraPerYear: 48, changePercent: 40, lastChangedOn: '2026-08-01',
      },
    ]);
  });

  it('excludes a price that rose then fell back to or below where it started', () => {
    const s = sub({
      currentAmount: 10,
      priceHistory: [change(10, 12, '2026-01-10'), change(12, 10, '2026-05-01')],
    });
    expect(auditSubscriptions([s], TODAY).priceRises).toEqual([]);
  });

  it('excludes cancelled subscriptions', () => {
    const s = sub({ status: 'cancelled', priceHistory: [change(10, 12, '2026-08-01')] });
    const a = auditSubscriptions([s], TODAY);
    expect(a.priceRises).toEqual([]);
    expect(a.byYearlyCost).toEqual([]);
  });

  it('annualises quarterly x4, annual x1 and weekly x52', () => {
    const rise = (frequency: SubscriptionLifecycle['frequency'], slug: string) =>
      sub({ slug, canonicalName: slug, frequency, currentAmount: 12, priceHistory: [change(10, 12, '2026-08-01')] });
    const r = auditSubscriptions([rise('quarterly', 'q'), rise('annually', 'a'), rise('weekly', 'w')], TODAY).priceRises;
    expect(Object.fromEntries(r.map(x => [x.slug, x.extraPerYear]))).toEqual({ q: 8, a: 2, w: 104 });
  });

  it('ignores malformed and future change dates', () => {
    const s = sub({ priceHistory: [change(10, 12, '2026-8-1'), change(10, 12, '2026-09-16')] });
    expect(auditSubscriptions([s], TODAY).priceRises).toEqual([]);
  });

  it('sorts by extra per year, then name', () => {
    const mk = (slug: string, name: string, to: number) =>
      sub({ slug, canonicalName: name, currentAmount: to, priceHistory: [change(10, to, '2026-08-01')] });
    const r = auditSubscriptions([mk('b', 'Bravo', 12), mk('a', 'Alpha', 12), mk('c', 'Cee', 15)], TODAY).priceRises;
    expect(r.map(x => x.slug)).toEqual(['c', 'a', 'b']);
  });

  it('sums the extra per year and rounds to pence', () => {
    const mk = (slug: string) =>
      sub({ slug, canonicalName: slug, currentAmount: 10.33, priceHistory: [change(10, 10.33, '2026-08-01')] });
    const a = auditSubscriptions([mk('a'), mk('b')], TODAY);
    expect(a.priceRises[0].extraPerYear).toBe(3.96);
    expect(a.priceRises[0].delta).toBe(0.33);
    expect(a.riseExtraPerYear).toBe(7.92);
  });
});

describe('auditSubscriptions cost shares', () => {
  it('ranks by yearly cost, shares sum to about 100 and totals add up', () => {
    const subs = [
      sub({ slug: 'a', canonicalName: 'Alpha', annualisedCost: 100 }),
      sub({ slug: 'b', canonicalName: 'Bravo', annualisedCost: 200 }),
      sub({ slug: 'c', canonicalName: 'Cee', annualisedCost: 100 }),
    ];
    const a = auditSubscriptions(subs, TODAY);
    expect(a.byYearlyCost.map(x => x.slug)).toEqual(['b', 'a', 'c']);
    expect(a.byYearlyCost.map(x => x.sharePercent)).toEqual([50, 25, 25]);
    expect(a.annualTotal).toBe(400);
    expect(a.monthlyTotal).toBe(33.33);
    const sum = a.byYearlyCost.reduce((n, x) => n + x.sharePercent, 0);
    expect(Math.abs(sum - 100)).toBeLessThan(0.2);
  });

  it('gives a zero share when the total is zero', () => {
    const a = auditSubscriptions([sub({ annualisedCost: 0 })], TODAY);
    expect(a.byYearlyCost[0].sharePercent).toBe(0);
  });

  it('handles a single row', () => {
    const a = auditSubscriptions([sub()], TODAY);
    expect(a.byYearlyCost[0].sharePercent).toBe(100);
  });
});

describe('auditSubscriptions edges', () => {
  const empty = { priceRises: [], byYearlyCost: [], annualTotal: 0, monthlyTotal: 0, riseExtraPerYear: 0 };
  it('is empty for empty input', () => {
    expect(auditSubscriptions([], TODAY)).toEqual(empty);
  });
  it('is empty for an invalid today', () => {
    expect(auditSubscriptions([sub({ priceHistory: [change(10, 12, '2026-08-01')] })], '2026-13-40')).toEqual(empty);
  });
});
