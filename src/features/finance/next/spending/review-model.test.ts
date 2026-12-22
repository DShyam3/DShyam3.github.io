import { describe, expect, it } from 'vitest';
import type { TransactionFix } from '@/lib/finance/tx-fixes';
import type { BankAccount, MockTransaction } from '../../finance-types';
import { isFixToFiled, possibleTransfers, refiles, rulesByUse, unfiledShops } from './review-model';

const tx = (id: string, amount: number, rest: Partial<MockTransaction> = {}): MockTransaction => ({
  id, date: '2026-12-10', amount, name: 'Harris Barbers', category: '', isReviewed: false, ...rest,
});
const none = new Set<string>();

describe('unfiledShops', () => {
  const rows = [
    tx('a', 22), tx('b', 22), tx('c', 5, { name: 'GB' }), tx('d', 9, { category: 'Fun' }), tx('e', 40, { name: 'Otter Tickets' }),
    tx('f', -12, { name: 'Harris Barbers' }),
  ];
  it('groups by shop and by which way the money went, and counts what it cannot name', () => {
    const { shops, payments, loose } = unfiledShops(rows, none, new Map([['a', 'Self care'], ['e', 'Fun']]));
    expect(shops.map(s => [s.key, s.count, s.total, s.guess])).toEqual([
      ['spend:harris barbers', 2, 44, 'Self care'], ['spend:otter tickets', 1, 40, 'Fun'], ['income:harris barbers', 1, 12, undefined],
    ]);
    expect([payments, loose]).toEqual([5, 1]);
  });
  it('leaves out rows answered elsewhere', () => {
    expect(unfiledShops(rows, new Set(['a', 'b', 'c', 'e', 'f']), new Map())).toEqual({ shops: [], payments: 0, loose: 0 });
  });
});

describe('possibleTransfers', () => {
  const accounts = [
    { id: 'every', name: 'Everyday', type: 'checking', issuer: 'One' }, { id: 'saver', name: 'Rainy day', type: 'checking', issuer: 'Two' },
  ] as BankAccount[];
  const rows = [
    tx('out', 451.37, { name: 'Moved money', accountId: 'every', category: 'Other' }),
    tx('in', -451.37, { name: 'Received', accountId: 'saver', category: 'Other', date: '2026-12-11' }),
    tx('leg', 80, { name: 'TRANSFER TO A N OTHER', accountId: 'every', category: 'Other', date: '2026-10-01' }),
  ];
  const answered = { pairs: none, legs: none, dismissed: none };
  it('says why, and asks about each row once', () => {
    const { rows: found, ids } = possibleTransfers(rows, accounts, answered);
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({ outId: 'out', inId: 'in', amount: 451.37 });
    expect(found[0]!.why).toMatch(/^Same amount, a day apart/);
    expect(found[1]).toMatchObject({ outId: 'leg', amount: 80, why: 'Name says transfer' });
    expect(found[1]!.inId).toBeUndefined();
    expect([...ids].sort()).toEqual(['in', 'leg', 'out']);
  });
  it('drops what is already answered', () => {
    expect(possibleTransfers(rows, accounts, { ...answered, pairs: new Set(['out', 'in']), legs: new Set(['leg']) }).rows).toEqual([]);
  });
});

describe('refiles', () => {
  const fix = (id: string, from: string, amount = 13.7): TransactionFix => ({
    kind: 'category_fix', fingerprint: id, transactionId: id, merchantName: 'City Rail', amount, date: '2026-12-01', fromCategory: from, toCategory: 'Transport', confidence: 1,
  });
  it('joins the same change to the same shop, and leaves unfiled payments to No category', () => {
    const [only, ...others] = refiles([fix('a', 'Travel'), fix('b', 'Travel'), fix('c', 'Uncategorised')]);
    expect(others).toEqual([]);
    expect(only).toMatchObject({ shop: 'City Rail', from: 'Travel', to: 'Transport', total: 27.4 });
    expect(only!.fixes).toHaveLength(2);
    expect(isFixToFiled(fix('c', 'Uncategorised'))).toBe(false);
  });
});

describe('rulesByUse', () => {
  it('counts a payment for the first rule that matches it', () => {
    const rules = [
      { id: '1', merchant_pattern: 'harris barbers', category: 'Self care' }, { id: '2', merchant_pattern: 'harris', category: 'Other' },
    ];
    expect(rulesByUse([tx('a', 1), tx('b', 1), tx('c', 1, { name: 'Harris Tweed' })], rules).map(r => [r.rule.id, r.used])).toEqual([['1', 2], ['2', 1]]);
  });
});
