import { describe, expect, it } from 'vitest';
import { applyTransactionNetting } from './tx-netting';
import { detectSubscriptionLifecycles, subscriptionPayments } from './subscription-lifecycle';

describe('subscriptionPayments', () => {
  it('leaves out rent, food and fares, and keeps the rest and the unfiled', () => {
    const rows = ['Housing', ' groceries ', 'Transport', 'Subscriptions', 'Entertainment', '', null]
      .map((category, i) => ({ id: `${i}`, name: `Shop ${'abcdefg'[i]}`, amount: 5, date: '2026-12-01', category }));
    expect(subscriptionPayments(rows).map(r => r.category)).toEqual(['Subscriptions', 'Entertainment', '', null]);
  });

  it('keeps or drops a whole shop by its newest payment, so a refiled one never reads as cancelled', () => {
    const paid = (id: string, name: string, date: string, category: string) => ({ id, name, date, category, amount: 11.99 });
    const rows = [
      paid('1', 'Spotify', '2026-11-05', 'Home & Bills'), paid('2', 'SPOTIFY UK', '2026-12-05', 'Entertainment'),
      paid('3', 'Netflix', '2026-11-08', 'Entertainment'), paid('4', 'Netflix', '2026-12-08', 'Bills'),
    ];
    expect(subscriptionPayments(rows).map(r => r.id)).toEqual(['1', '2']);
  });
});

describe('detectSubscriptionLifecycles', () => {
  it('keeps the price through a part refund, and takes the refund off what was spent', () => {
    const paid = ['2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05'].map(date => ({ id: date, name: 'Spotify', amount: 12, date }));
    const ledger = applyTransactionNetting([...paid, { id: 'back', name: 'Spotify', amount: -7, date: '2026-12-08' }], [{ parentTransactionId: '2026-12-05', inflowTransactionId: 'back', kind: 'refund' }]);
    const [sub] = detectSubscriptionLifecycles(ledger, '2026-12-09').subscriptions;
    expect(sub).toMatchObject({ currentAmount: 12, annualisedCost: 144, priceHistory: [], lifetimeSpend: 41 });
  });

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
    expect(sub.paidDates).toEqual(['2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05']);
    expect(sub.staleAfterDays).toBe(45);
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
