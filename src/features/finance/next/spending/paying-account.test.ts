import { describe, expect, it } from 'vitest';
import { accountBuckets, matchesAccountFilter, NO_ACCOUNT, payingAccountOf } from './paying-account';

const accounts = new Map([
  ['a1', { id: 'a1', name: 'Main Current', issuer: 'Otter Bank' }],
  ['a2', { id: 'a2', name: 'Rewards Card', issuer: 'Larkfield' }],
  ['a3', { id: 'a3', name: 'Bills Pot', issuer: '   ' }],
]);

describe('paying-account', () => {
  it('prefers the newest bank payment account over the saved linkedAccountId', () => {
    expect(payingAccountOf(accounts, 'a1', { bankAccountId: 'a2' })).toEqual({
      id: 'a2',
      name: 'Rewards Card',
      bank: 'Larkfield',
    });
    expect(payingAccountOf(accounts, 'a1', { accountId: 'a2' })).toEqual({
      id: 'a2',
      name: 'Rewards Card',
      bank: 'Larkfield',
    });
    expect(payingAccountOf(accounts, 'a1', { bankAccountId: 'deleted' })).toEqual({
      id: 'a1',
      name: 'Main Current',
      bank: 'Otter Bank',
    });
    expect(payingAccountOf(accounts, 'a3', undefined)).toEqual({
      id: 'a3',
      name: 'Bills Pot',
      bank: 'Bills Pot',
    });
    expect(payingAccountOf(accounts, 'missing', undefined)).toBeNull();
  });

  it('groups items by paying account, largest first, alphabetical on ties, with unset last', () => {
    const items = [
      payingAccountOf(accounts, 'a1'),
      payingAccountOf(accounts, 'a3'),
      payingAccountOf(accounts, 'a2'),
      payingAccountOf(accounts, 'a2'),
      null,
    ];
    expect(accountBuckets(items, item => item)).toEqual([
      { id: 'a2', name: 'Rewards Card', bank: 'Larkfield', count: 2 },
      { id: 'a3', name: 'Bills Pot', bank: 'Bills Pot', count: 1 },
      { id: 'a1', name: 'Main Current', bank: 'Otter Bank', count: 1 },
      { id: NO_ACCOUNT, name: 'Not set', bank: null, count: 1 },
    ]);
  });

  it('matches all, a chosen account, or unset items', () => {
    const a1 = payingAccountOf(accounts, 'a1');
    expect(matchesAccountFilter(a1, 'all')).toBe(true);
    expect(matchesAccountFilter(a1, 'a1')).toBe(true);
    expect(matchesAccountFilter(a1, 'a2')).toBe(false);
    expect(matchesAccountFilter(null, NO_ACCOUNT)).toBe(true);
    expect(matchesAccountFilter(a1, NO_ACCOUNT)).toBe(false);
  });
});
