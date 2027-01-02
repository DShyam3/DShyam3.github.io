import { describe, expect, it } from 'vitest';
import { cashbackByBank, isCashbackTransaction, latestCashback, summarizeCashback, type CashbackInput } from './cashback';

const tx = (
  name: string,
  amount: number,
  date: string,
  bankAccountId?: string | null,
  accountId?: string | null,
): CashbackInput => ({ name, amount, date, bankAccountId, accountId }) as CashbackInput;

describe('isCashbackTransaction', () => {
  it('accepts money-in cashback, rebate and Chase rewards payouts', () => {
    for (const name of ['Barclaycard Cashback', 'CASHBACK REWARD', 'Cashback Rewards, VISA Clo', 'Cash back', 'Cashback Rebate', ' From Rewards ']) {
      expect(isCashbackTransaction({ name, amount: -1 })).toBe(true);
    }
  });

  it('rejects money-out, zero, non-finite, refunds and unrelated names', () => {
    expect(isCashbackTransaction({ name: 'CASHBACK', amount: 20 })).toBe(false);
    expect(isCashbackTransaction({ name: 'Cashback', amount: 0 })).toBe(false);
    expect(isCashbackTransaction({ name: 'Cashback', amount: Number.NaN })).toBe(false);
    expect(isCashbackTransaction({ name: 'Cashback refund', amount: -5 })).toBe(false);
    expect(isCashbackTransaction({ name: 'Cashback reversal', amount: -5 })).toBe(false);
    expect(isCashbackTransaction({ name: 'B/CARD REWARDS', amount: 30 })).toBe(false);
    expect(isCashbackTransaction({ name: 'From Rewards Saver', amount: -5 })).toBe(false);
  });

  it('accepts money-in rows filed under the Cashback category, while still rejecting money-out, refunds and transfer-excluded rows', () => {
    expect(isCashbackTransaction({ name: 'Reward Payout', amount: -12.5, category: 'Cashback' })).toBe(true);
    expect(isCashbackTransaction({ name: 'Reward Payout', amount: -12.5, category: ' cashback ' })).toBe(true);
    expect(isCashbackTransaction({ name: 'Reward Payout', amount: 12.5, category: 'Cashback' })).toBe(false);
    expect(isCashbackTransaction({ name: 'Cashback refund', amount: -5, category: 'Cashback' })).toBe(false);
    expect(isCashbackTransaction({ id: 'tr-1', name: 'From Rewards Saver', amount: -50, category: 'Cashback' }, { excludedIds: new Set(['tr-1']) })).toBe(false);
    expect(summarizeCashback([{ ...tx('Reward Payout', -12.5, '2026-04-01', 'a'), category: 'Cashback' }]).total).toBe(12.5);
  });
});

describe('summarizeCashback', () => {
  it('returns zeros and empty arrays for empty input', () => {
    expect(summarizeCashback([])).toEqual({
      total: 0,
      count: 0,
      firstDate: null,
      lastDate: null,
      byAccount: [],
      byYear: [],
      byMonth: [],
    });
  });

  it('handles a single row', () => {
    const s = summarizeCashback([tx('Cashback', -1.5, '2026-03-04', 'a')]);
    expect(s.total).toBe(1.5);
    expect(s.count).toBe(1);
    expect(s.firstDate).toBe('2026-03-04');
    expect(s.lastDate).toBe('2026-03-04');
    expect(s.byMonth).toEqual([{ key: '2026-03', total: 1.5, count: 1 }]);
    expect(s.byYear).toEqual([{ year: 2026, total: 1.5, count: 1 }]);
    expect(s.byAccount).toEqual([{ accountId: 'a', total: 1.5, count: 1, lastDate: '2026-03-04' }]);
  });

  it('excludes money-out cashback, card payments and Rewards Saver', () => {
    const s = summarizeCashback([
      tx('CASHBACK', 50, '2026-01-01', 'a'),
      tx('B/CARD REWARDS', 30, '2026-01-02', 'a'),
      tx('From Rewards', -2, '2026-01-03', 'a'),
      tx('From Rewards Saver', -100, '2026-01-04', 'a'),
    ]);
    expect(s.total).toBe(2);
    expect(s.count).toBe(1);
  });

  it('skips invalid dates entirely', () => {
    const s = summarizeCashback([tx('Cashback', -5, 'not-a-date', 'a'), tx('Cashback', -5, '2026-13-01', 'a'), tx('Cashback', -1, '2026-02-01', 'a')]);
    expect(s.total).toBe(1);
    expect(s.count).toBe(1);
  });

  it('sums in pence so float drift does not leak', () => {
    const s = summarizeCashback([tx('Cashback', -0.1, '2026-01-01', 'a'), tx('Cashback', -0.2, '2026-01-02', 'a')]);
    expect(s.total).toBe(0.3);
    expect(s.byMonth[0].total).toBe(0.3);
  });

  it('fills month gaps with zero and orders years ascending across a year boundary', () => {
    const s = summarizeCashback([
      tx('Cashback', -2, '2026-03-10', 'a'),
      tx('Cashback', -1, '2025-11-30', 'a'),
      tx('Cashback', -3, '2026-01-15', 'a'),
    ]);
    expect(s.byMonth.map(m => m.key)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
    expect(s.byMonth[1]).toEqual({ key: '2025-12', total: 0, count: 0 });
    expect(s.byMonth[3]).toEqual({ key: '2026-02', total: 0, count: 0 });
    expect(s.byYear).toEqual([
      { year: 2025, total: 1, count: 1 },
      { year: 2026, total: 5, count: 2 },
    ]);
    expect(s.firstDate).toBe('2025-11-30');
    expect(s.lastDate).toBe('2026-03-10');
  });

  it('buckets rows with no account under null and prefers bankAccountId over accountId', () => {
    const s = summarizeCashback([
      tx('Cashback', -1, '2026-01-01'),
      tx('Cashback', -2, '2026-01-02', null, 'acc'),
      tx('Cashback', -4, '2026-01-03', 'bank', 'acc'),
    ]);
    expect(s.byAccount.map(a => a.accountId)).toEqual(['bank', 'acc', null]);
  });

  it('orders accounts by total desc then accountId asc, with lastDate per account', () => {
    const s = summarizeCashback([
      tx('Cashback', -2, '2026-01-01', 'b'),
      tx('Cashback', -2, '2026-02-01', 'a'),
      tx('Cashback', -1, '2026-01-05', 'c'),
      tx('Cashback', -1, '2026-03-05', 'c'),
      tx('Cashback', -5, '2026-01-05', 'z'),
    ]);
    expect(s.byAccount.map(a => a.accountId)).toEqual(['z', 'a', 'b', 'c']);
    expect(s.byAccount[3]).toEqual({ accountId: 'c', total: 2, count: 2, lastDate: '2026-03-05' });
  });
});

describe('nameless Santander credit-card cashback', () => {
  const accounts = [
    { id: 'san-cc', issuer: 'SANTANDER-PERSONAL', type: 'credit' },
    { id: 'san-cur', issuer: 'SANTANDER-PERSONAL', type: 'checking' },
    { id: 'other-cc', issuer: 'BARCLAYS', type: 'credit' },
  ];
  const row = (id: string, name: string, amount: number, acct = 'san-cc', date = '2026-08-29') =>
    ({ ...tx(name, amount, date, null, acct), id }) as CashbackInput;
  const small = [0.14, 17.58, 12.25, 11.93, 0.62, 9.85, 11.3, 0.69];
  const smallRows = small.map((a, i) => row(`s${i}`, 'GB', -a));

  it('counts the 8 small nameless credits (64.36), resolving the account via accountId', () => {
    const s = summarizeCashback(smallRows, { accounts, excludedIds: new Set() });
    expect(s.count).toBe(8);
    expect(s.total).toBe(64.36);
  });

  it('accepts blank and padded country-code names', () => {
    const ctx = { accounts };
    for (const name of ['', ' GB ', 'gb.', 'UK', 'GBR']) {
      expect(isCashbackTransaction(row('x', name, -1), ctx)).toBe(true);
    }
  });

  it('rejects nameless credits over 50 pounds, but keeps exactly 50.00', () => {
    const ctx = { accounts };
    expect(isCashbackTransaction(row('a', 'GB', -643.2), ctx)).toBe(false);
    expect(isCashbackTransaction(row('b', 'GB', -50.01), ctx)).toBe(false);
    expect(isCashbackTransaction(row('c', 'GB', -50), ctx)).toBe(true);
  });

  it('rejects a transfer-excluded nameless credit', () => {
    expect(isCashbackTransaction(row('t1', 'GB', -5), { accounts, excludedIds: new Set(['t1']) })).toBe(false);
  });

  it('rejects a named refund, non-Santander card, Santander current account and money out', () => {
    const ctx = { accounts };
    expect(isCashbackTransaction(row('r', 'LOUNGERS BRISTOL GB', -1), ctx)).toBe(false);
    expect(isCashbackTransaction(row('o', 'GB', -1, 'other-cc'), ctx)).toBe(false);
    expect(isCashbackTransaction(row('c', 'GB', -1, 'san-cur'), ctx)).toBe(false);
    expect(isCashbackTransaction(row('u', 'GB', -1, 'missing'), ctx)).toBe(false);
    expect(isCashbackTransaction(row('m', 'GB', 1), ctx)).toBe(false);
  });

  it('keeps old behaviour without context, and name rules ignore excludedIds', () => {
    expect(summarizeCashback(smallRows).count).toBe(0);
    expect(isCashbackTransaction(row('f', 'From Rewards', -2), { accounts, excludedIds: new Set(['f']) })).toBe(true);
  });
});

describe('cashbackByBank', () => {
  const accounts = [
    { id: 'everyday', name: 'Everyday', issuer: 'Chase' },
    { id: 'saver', name: 'Saver', issuer: 'CHASE' },
    { id: 'card', name: 'Blue card', issuer: '' },
  ];
  it('adds up one bank paid into two accounts, in whole pence', () => {
    const { byAccount } = summarizeCashback([
      tx('From Rewards', -10.1, '2026-02-01', 'everyday'), tx('From Rewards', -0.2, '2026-03-01', 'everyday'),
      tx('From Rewards', -5.05, '2026-01-01', 'saver'), tx('Cashback', -20, '2026-01-05', 'card'),
    ]);
    expect(cashbackByBank(byAccount, accounts)).toEqual([
      { key: 'blue card', name: 'Blue card', accounts: 1, total: 20, count: 1, lastDate: '2026-01-05' },
      { key: 'chase', name: 'Chase', accounts: 2, total: 15.35, count: 3, lastDate: '2026-03-01' },
    ]);
  });
  it('keeps cashback whose account is gone, or was never known', () => {
    const { byAccount } = summarizeCashback([tx('Cashback', -3, '2026-01-01', 'old'), tx('Cashback', -2, '2026-01-02', 'older'), tx('Cashback', -1, '2026-01-03')]);
    expect(cashbackByBank(byAccount, accounts).map(b => [b.name, b.accounts, b.total])).toEqual([['Removed accounts', 2, 5], ['Unlinked account', 1, 1]]);
  });
});

it('finds the newest cashback that has arrived', () => {
  const rows = [tx('Cashback', -3, '2026-01-01', 'old'), tx('Cashback', -2, '2026-01-09', 'card'), tx('Cashback', -9, '2026-03-01'), tx('Example Shop', 5, '2026-01-20')];
  expect(latestCashback(rows, {}, '2026-02-01')).toEqual({ date: '2026-01-09', amount: 2, accountId: 'card' });
  expect(latestCashback([], {}, '2026-02-01')).toBeNull();
});
