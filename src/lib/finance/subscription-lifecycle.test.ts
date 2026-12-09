import { describe, expect, it } from 'vitest';
import { detectSubscriptionLifecycles } from './subscription-lifecycle';

describe('detectSubscriptionLifecycles', () => {
  it('stitches a subscription across switched accounts and detects price creep', () => {
    const summary = detectSubscriptionLifecycles(
      [
        { id: '1', name: 'SPOTIFY UK', amount: 9.99, date: '2026-08-05', accountId: 'hsbc' },
        { id: '2', name: 'SPOTIFY UK', amount: 9.99, date: '2026-09-05', accountId: 'hsbc' },
        { id: '3', name: 'Spotify', amount: 11.99, date: '2026-10-05', accountId: 'amex' },
        { id: '4', name: 'Spotify', amount: 11.99, date: '2026-11-05', accountId: 'amex' },
        { id: '5', name: 'Spotify', amount: 11.99, date: '2026-12-05', accountId: 'amex' },
      ],
      '2026-12-09',
    );
    expect(summary.activeCount).toBe(1);
    const sub = summary.subscriptions[0]!;
    expect(sub.canonicalName).toBe('Spotify');
    expect(sub.status).toBe('active');
    expect(sub.accountIds).toEqual(['hsbc', 'amex']);
    expect(sub.priceHistory).toHaveLength(1);
    expect(sub.priceHistory[0]!.from).toBe(9.99);
    expect(sub.priceHistory[0]!.to).toBe(11.99);
    expect(sub.priceHistory[0]!.deltaPercent).toBe(20);
  });

  it('marks older stopped subscriptions as cancelled and ignores grocery supermarkets', () => {
    const summary = detectSubscriptionLifecycles(
      [
        { id: 'n1', name: 'Netflix', amount: 10.99, date: '2024-01-10' },
        { id: 'n2', name: 'Netflix', amount: 10.99, date: '2024-02-10' },
        { id: 'n3', name: 'Netflix', amount: 10.99, date: '2024-03-10' },
        { id: 't1', name: 'TESCO STORES', amount: 40, date: '2026-09-01' },
        { id: 't2', name: 'TESCO STORES', amount: 42, date: '2026-10-01' },
        { id: 't3', name: 'TESCO STORES', amount: 41, date: '2026-11-01' },
      ],
      '2026-12-09',
    );
    expect(summary.cancelledCount).toBe(1);
    expect(summary.activeCount).toBe(0);
    expect(summary.subscriptions[0]!.canonicalName).toBe('Netflix');
    expect(summary.subscriptions[0]!.status).toBe('cancelled');
  });
});
