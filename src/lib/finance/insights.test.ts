import { describe, expect, it } from 'vitest';
import { deriveFinanceInsights } from './insights';
import { detectSubscriptionLifecycles } from './subscription-lifecycle';

describe('deriveFinanceInsights', () => {
  it('detects duplicate same-day charges, FX fee leaks, and subscription price hikes', () => {
    const subs = detectSubscriptionLifecycles(
      [
        { id: 's1', name: 'Spotify', amount: 9.99, date: '2026-09-05' },
        { id: 's2', name: 'Spotify', amount: 9.99, date: '2026-10-05' },
        { id: 's3', name: 'Spotify', amount: 11.99, date: '2026-11-05' },
        { id: 's4', name: 'Spotify', amount: 11.99, date: '2026-12-05' },
      ],
      '2026-12-09',
    ).subscriptions;

    const insights = deriveFinanceInsights(
      [
        { id: 'd1', name: 'Pret A Manger', amount: 8.5, date: '2026-12-01' },
        { id: 'd2', name: 'Pret A Manger', amount: 8.5, date: '2026-12-01' },
        { id: 'f1', name: 'NON-STERLING TRANSACTION FEE', amount: 12.4, date: '2026-08-15' },
      ],
      subs,
      '2026-12-09',
    );

    expect(insights.find(i => i.code === 'duplicate_charge')).toMatchObject({ count: 2, transactionIds: ['d1', 'd2'] });
    expect(insights.find(i => i.code === 'fee_leak')).toMatchObject({ count: 1, transactionIds: ['f1'] });
    expect(insights.some(i => i.code === 'fee_leak' && i.total12m === 12.4)).toBe(true);
    expect(insights.some(i => i.code === 'subscription_price_hike' && i.merchantName === 'Spotify')).toBe(true);
  });
});
