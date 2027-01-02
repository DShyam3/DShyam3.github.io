import { describe, expect, it } from 'vitest';
import { accountPayInStatus, payInReminders } from './pay-in-waiver';
import type { BankAccount, MockTransaction } from './types';

const checking = (more: Partial<BankAccount> = {}): BankAccount => ({
  id: 'acc-1',
  name: 'Otter Current',
  type: 'checking',
  issuer: 'Otter Bank',
  balance: 400,
  annualFee: 0,
  monthlyPayInTarget: 2000,
  monthlyFee: 5,
  ...more,
});

const tx = (id: string, date: string, amount: number, name = 'From Main', more: Partial<MockTransaction> = {}): MockTransaction => ({
  id,
  date,
  name,
  amount,
  category: 'Transfers',
  isReviewed: true,
  bankAccountId: 'acc-1',
  ...more,
});

describe('pay-in-waiver', () => {
  it('tracks remaining pay-in from own-account transfers and salary inflows in the current month', () => {
    const status = accountPayInStatus(checking(), [
      tx('t1', '2027-01-02', -750, 'Transfer from Everyday'),
      tx('t2', '2027-01-03', 120, 'Supermarket', { category: 'Food & Drink' }), // outflow ignored
      tx('t3', '2026-12-28', -2000, 'Last month transfer'), // prior month ignored
      tx('t4', '2027-01-15', -2000, 'Future dated transfer'), // future date ignored
      tx('t5', '2027-01-02', -5, 'Club Fee Waived', { category: 'Other' }), // waiver credit ignored
      tx('t6', '2027-01-02', -2.4, 'Gross Interest', { category: 'Interest' }), // interest ignored
      tx('t7', '2027-01-03', -4.25, 'Reward Payout', { category: 'Cashback' }), // cashback ignored
      tx('t8', '2027-01-04', -250, 'From Rewards Saver', { category: 'Cashback' }), // saver transfer still counts even if a broad rule tagged it
    ], '2027-01-05');

    expect(status).toEqual({
      accountId: 'acc-1',
      accountName: 'Otter Current',
      target: 2000,
      monthlyFee: 5,
      paidIn: 1000,
      remaining: 1000,
      met: false,
      daysLeft: 26,
      month: '2027-01',
    });
  });

  it('marks the month met once credits reach or exceed the target and removes it from reminders', () => {
    const acc = checking();
    const rows = [tx('t1', '2027-01-02', -1200), tx('t2', '2027-01-04', -800)];
    expect(accountPayInStatus(acc, rows, '2027-01-31')).toMatchObject({
      paidIn: 2000,
      remaining: 0,
      met: true,
      daysLeft: 0,
    });
    expect(payInReminders([acc], rows, '2027-01-31')).toEqual([]);
  });

  it('skips closed accounts, non-checking accounts, and accounts without a target', () => {
    expect(accountPayInStatus(checking({ closedOn: '2026-12-01' }), [], '2027-01-05')).toBeNull();
    expect(accountPayInStatus(checking({ type: 'savings' }), [], '2027-01-05')).toBeNull();
    expect(accountPayInStatus(checking({ monthlyPayInTarget: null }), [], '2027-01-05')).toBeNull();
  });

  it('sorts unmet reminders by largest remaining amount first', () => {
    const a = checking({ id: 'a', name: 'Alpha Current', monthlyPayInTarget: 1000, monthlyFee: 3 });
    const b = checking({ id: 'b', name: 'Beta Current', monthlyPayInTarget: 2000, monthlyFee: 5 });
    expect(payInReminders([a, b], [], '2027-01-10').map(item => item.accountId)).toEqual(['b', 'a']);
  });

  it('guards against NaN amounts, sub-penny targets, invalid dates, and handles leap-year February and accountId-only rows', () => {
    const acc = checking({ monthlyFee: 0 });
    const rows = [
      tx('bad', '2028-02-02', Number.NaN, 'Broken'),
      tx('ok', '2028-02-10', -500, 'From Saver', { bankAccountId: undefined, accountId: 'acc-1' }),
    ];
    expect(accountPayInStatus(acc, rows, '2028-02-20')).toMatchObject({
      paidIn: 500,
      remaining: 1500,
      monthlyFee: null,
      daysLeft: 9,
    });
    expect(accountPayInStatus(checking({ monthlyPayInTarget: 0.004 }), [], '2027-01-05')).toBeNull();
    expect(accountPayInStatus(checking(), [], '2027-01-00')).toBeNull();
  });
});
