import { describe, expect, it } from 'vitest';
import type { SubscriptionLifecycle } from '@/lib/finance/subscription-lifecycle';
import { cancelKey, keepKey, subscriptionCheck } from './subscription-check';

const sub = (id: string, over: Partial<SubscriptionLifecycle> = {}) => ({
  id, paymentIds: [id, `${id}-2`], canonicalName: id, status: 'active', annualisedCost: 120, lastPaidDate: '2026-03-02', ...over,
}) as SubscriptionLifecycle;
const TODAY = '2026-03-10';
const check = (subs: SubscriptionLifecycle[], keys: string[], today = TODAY) => subscriptionCheck(subs, new Set(keys), today);

describe('subscriptionCheck', () => {
  it('asks the dearest first and leaves out stopped ones', () => {
    const subs = [sub('a'), sub('b', { annualisedCost: 500 }), sub('c', { status: 'cancelled' })];
    expect(check(subs, ['person:hide:x']).due.map(s => s.id)).toEqual(['b', 'a']);
  });

  it('does not ask a kept one again until the next month', () => {
    const keys = [keepKey(TODAY, 'a')];
    expect(check([sub('a')], keys).due).toEqual([]);
    expect(check([sub('a')], keys, '2026-04-01').due).toHaveLength(1);
  });

  it('still knows it when an earlier payment becomes the id', () => {
    const grown = sub('older', { paymentIds: ['older', 'a'] });
    expect(check([grown], [keepKey(TODAY, 'a')]).due).toEqual([]);
  });

  it('flags a charge only when it is dated after the day it was marked', () => {
    const keys = [cancelKey('2026-03-02', 'a')];
    expect(check([sub('a')], keys).cancelling[0]).toMatchObject({ markedOn: '2026-03-02', chargedOn: null, keys });
    expect(check([sub('a', { lastPaidDate: '2026-03-03' })], keys).cancelling[0]!.chargedOn).toBe('2026-03-03');
  });

  it('drops a cancelling one once it has stopped', () => {
    expect(check([sub('a', { status: 'cancelled' })], [cancelKey(TODAY, 'a')])).toEqual({ due: [], cancelling: [] });
  });
});
