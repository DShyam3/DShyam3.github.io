import { describe, expect, it } from 'vitest';
import { dateReminders, type DateReminderInput } from './date-reminders';

const none: DateReminderInput = { memberships: [], accounts: [], debts: [] };
const club = (over = {}) => ({ id: 'm1', name: 'Example Club', status: 'Active', annualFee: 50, renewsOn: '2026-05-20', ...over });
const card = (over = {}) => ({ id: 'c1', name: 'Example Card', type: 'credit' as const, annualFee: 100, openedOn: '2024-05-20', closedOn: null, ...over });
const loan = (over = {}) => ({
  id: 'd1', name: 'Example Loan', type: 'credit' as const, repaymentType: 'amortising' as const, balance: 1000, interestRate: 0,
  // 0% up to and including 20 May.
  ratePeriods: [{ effectiveFrom: '2026-05-21', rate: 20 }], ...over,
});
const on = (today: string, rows: Partial<DateReminderInput>) => dateReminders({ ...none, ...rows }, today);

describe('dateReminders', () => {
  it('is empty with no rows, or no real day', () => {
    expect(on('2026-05-20', {})).toEqual([]);
    expect(on('nonsense', { memberships: [club()] })).toEqual([]);
  });

  it.each([['2026-05-12', undefined], ['2026-05-13', 7], ['2026-05-19', 1], ['2026-05-20', 0], ['2026-05-21', undefined]])(
    'on %s is %s days off for each kind', (today, days) => {
      expect(on(today, { memberships: [club()] })[0]?.days).toBe(days);
      expect(on(today, { accounts: [card()] })[0]?.days).toBe(days);
      expect(on(today, { debts: [loan()] })[0]?.days).toBe(days);
    });

  it('gives the figures of a single row and a key that holds the date', () => {
    expect(on('2026-05-19', { debts: [loan()] })).toEqual([
      { kind: 'rate', key: 'date:rate:d1:2026-05-20', id: 'd1', name: 'Example Loan', on: '2026-05-20', days: 1, rate: 0, then: 20, owed: 1000 },
    ]);
    expect(on('2027-05-19', { memberships: [club()] })[0]?.key).toBe('date:renewal:m1:2027-05-20');
  });

  it('crosses month and year ends', () => {
    expect(on('2026-12-28', { memberships: [club({ renewsOn: '2025-01-02' })] })[0]).toMatchObject({ on: '2027-01-02', days: 5 });
    expect(on('2026-04-27', { accounts: [card({ openedOn: '2025-05-01' })] })[0]).toMatchObject({ on: '2026-05-01', days: 4 });
    expect(on('2026-12-31', { debts: [loan({ ratePeriods: [{ effectiveFrom: '2027-01-01', rate: 5 }] })] })[0]).toMatchObject({ on: '2026-12-31', days: 0 });
  });

  it('puts 29 February on the 28th in other years', () => {
    const rows = { memberships: [club({ renewsOn: '2024-02-29' })], accounts: [card({ openedOn: '2024-02-29' })] };
    expect(on('2026-02-28', rows).map(r => r.on)).toEqual(['2026-02-28', '2026-02-28']);
    expect(on('2026-03-01', rows)).toEqual([]);
    expect(on('2028-02-28', rows).map(r => r.days)).toEqual([1, 1]);
  });

  it('lets a free membership run out once', () => {
    expect(on('2026-05-20', { memberships: [club({ annualFee: 0 })] })[0]).toMatchObject({ fee: 0, days: 0 });
    expect(on('2027-05-20', { memberships: [club({ annualFee: 0 })] })).toEqual([]);
  });

  it('says nothing of closed, cancelled or archived things, or of dates not stored', () => {
    expect(on('2026-05-20', {
      memberships: [club({ status: 'Cancelled' }), club({ status: ' archived ' }), club({ status: 'closed' }), club({ renewsOn: undefined })],
      accounts: [card({ closedOn: '2026-01-01' }), card({ openedOn: null }), card({ annualFee: 0 }), card({ annualFee: -5 }), card({ type: 'checking' }), card({ openedOn: '2026-05-20' })],
    })).toEqual([]);
  });

  it('says nothing of a rate with nothing owed, a student loan, or a rate that does not change', () => {
    expect(on('2026-05-20', {
      debts: [
        loan({ balance: 0 }), loan({ balance: -10 }), loan({ type: 'student' }), loan({ repaymentType: 'income_contingent' }),
        loan({ interestRate: 20 }), loan({ ratePeriods: [] }), loan({ startDate: '2026-05-21' }),
      ],
    })).toEqual([]);
  });

  it('reads a fixed rate from the period before it', () => {
    const ratePeriods = [{ effectiveFrom: '2024-05-21', rate: 4.5 }, { effectiveFrom: '2026-05-21', rate: 6 }];
    expect(on('2026-05-20', { debts: [loan({ interestRate: 9, ratePeriods })] })[0]).toMatchObject({ rate: 4.5, then: 6 });
  });

  it('gives two on one day, the rate first', () => {
    expect(on('2026-05-20', { memberships: [club()], accounts: [card()], debts: [loan()] }).map(r => r.kind)).toEqual(['rate', 'card_fee', 'renewal']);
  });
});
