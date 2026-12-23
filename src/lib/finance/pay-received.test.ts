import { describe, expect, it } from 'vitest';
import { forecastBalance } from './balance-forecast';
import { filePayAsIncome, paydaysMet, payReceived, payslipMatchFingerprint, payslipsToAsk, payslipsUnseen } from './pay-received';
import { nextPayday, paydaysAwaited } from './payday';
import type { Payslip } from './payslip';
import type { BankAccount, MockTransaction } from './types';

const tx = (id: string, date: string, name: string, amount: number, more: Partial<MockTransaction> = {}): MockTransaction =>
  ({ id, date, name, amount, category: 'Wants', isReviewed: false, bankAccountId: 'everyday', ...more });
const slip = (id: string, payDate: string, net: number, employer = 'Northfield Marine Ltd'): Payslip =>
  ({ id, payDate, employer, net, gross: net, incomeTax: 0, nationalInsurance: 0, pensionEmployee: 0, pensionEmployer: 0, studentLoan: 0, otherDeductions: 0 });
const none = new Map<string, string>();

describe('payReceived', () => {
  it('puts pay on the day the bank had it, not the date on the payslip', () => {
    const payments = [tx('dec', '2026-12-23', 'NORTHFIELD MARINE LTD REF 88', -2000.5)];
    const { pays } = payReceived({ payslips: [slip('p', '2026-12-31', 2000.5)], links: none, payments, dismissed: new Set() });
    expect(pays).toEqual([{ date: '2026-12-23', amount: 2000.5, paymentId: 'dec', payslip: { id: 'p', payDate: '2026-12-31' } }]);
    expect(paydaysMet(pays)).toEqual(['2026-12-31']);
  });

  it('takes a confirmed match over a closer guess, and learns that payer', () => {
    const payments = [tx('own', '2026-11-28', 'Agency Payroll', -1500), tx('near', '2026-11-30', 'Northfield Marine', -1500), tx('next', '2026-12-23', 'AGENCY PAYROLL 4412', -1450)];
    const { pays } = payReceived({ payslips: [slip('p', '2026-11-30', 1500)], links: new Map([['p', 'own']]), payments, dismissed: new Set() });
    expect(pays.map(p => [p.paymentId, p.payslip?.id])).toEqual([['own', 'p'], ['near', undefined], ['next', undefined]]);
  });

  it('leaves a payslip unmatched when the same sum came from someone else', () => {
    const payments = [tx('a', '2026-11-30', 'J Bloggs', -1500), tx('b', '2026-11-30', 'Northfield Marine', -1500, { category: 'Transfers' })];
    expect(payReceived({ payslips: [slip('p', '2026-11-30', 1500)], links: none, payments, dismissed: new Set() }).pays).toEqual([]);
  });

  it('keeps to a No: still pay from the employer, but not that payslip', () => {
    const { pays } = payReceived({ payslips: [slip('o', '2026-11-30', 1500), slip('p', '2026-12-31', 1500)], links: new Map([['o', 'a']]), payments: [tx('a', '2026-11-30', 'Northfield Marine', -1500), tx('b', '2026-12-23', 'Northfield Marine', -1500)], dismissed: new Set([payslipMatchFingerprint({ payslipId: 'p', transactionId: 'b' })]) });
    expect(pays.map(p => [p.paymentId, p.payslip?.id])).toEqual([['a', 'o'], ['b', undefined]]);
  });

  it('gives one payment to one payslip', () => {
    const payments = [tx('a', '2026-11-30', 'Northfield Marine', -1500)];
    const { pays } = payReceived({ payslips: [slip('p', '2026-11-30', 1500), slip('q', '2026-11-28', 1500)], links: none, payments, dismissed: new Set() });
    expect(pays).toHaveLength(1);
  });

  it('counts a wage with no payslip yet, and not expenses paid back or money going out', () => {
    const payments = [
      tx('oct', '2026-10-31', 'Northfield Marine', -2000), tx('nov', '2026-11-30', 'Northfield Marine', -2100),
      tx('taxi', '2026-11-12', 'Northfield Marine', -45), tx('trip', '2026-11-20', 'Northfield Marine', -1400), tx('back', '2026-11-13', 'Northfield Marine', 2000),
    ];
    const { pays } = payReceived({ payslips: [slip('p', '2026-10-31', 2000)], links: new Map([['p', 'oct']]), payments, dismissed: new Set() });
    expect(pays.map(p => p.paymentId)).toEqual(['oct', 'nov']);
  });

  it('knows nothing without a payslip', () => {
    expect(payReceived({ payslips: [], links: none, payments: [tx('a', '2026-11-30', 'Northfield Marine', -2000)], dismissed: new Set() })).toEqual({ pays: [], employers: new Set() });
  });
});

describe('payslipsUnseen', () => {
  const payslips = [slip('o', '2026-11-30', 2000), slip('p', '2026-12-31', 2000)];
  const links = new Map([['o', 'nov']]);
  const nov = tx('nov', '2026-11-30', 'Northfield Marine', -2000);
  const unseen = (dec: MockTransaction, dismissed: string[] = []) =>
    payslipsUnseen(payslips, payReceived({ payslips, links, payments: [nov, dec], dismissed: new Set(dismissed) }).pays, 'monthly_date').map(s => s.id);

  it('does not show one wage as two when the sum differs or the match was turned down', () => {
    expect(unseen(tx('dec', '2026-12-23', 'Northfield Marine', -2045))).toEqual([]);
    expect(unseen(tx('dec', '2026-12-23', 'Northfield Marine', -2000), [payslipMatchFingerprint({ payslipId: 'p', transactionId: 'dec' })])).toEqual([]);
  });

  it('keeps a payslip nothing came for, or whose nearest pay is another month\'s', () => {
    expect(unseen(tx('dec', '2026-12-23', 'Corner Shop', -2000))).toEqual(['p']);
    expect(unseen(tx('dec', '2026-12-10', 'Northfield Marine', -2045))).toEqual(['p']);
  });
});

describe('filePayAsIncome', () => {
  const payments = [
    tx('pay', '2026-11-30', 'Northfield Marine', -2000), tx('taxi', '2026-11-12', 'From Northfield Marine Group', -45), tx('shop', '2026-11-12', 'Corner Shop', 9),
    tx('mine', '2026-10-30', 'Northfield Marine', -1900, { userModified: true }), tx('filed', '2026-09-30', 'Northfield Marine', -1900, { category: 'Gifts' }),
    tx('out', '2026-09-30', 'Northfield Marine', 20),
  ];
  const received = payReceived({ payslips: [slip('p', '2026-11-30', 2000)], links: none, payments, dismissed: new Set() });

  it('files money in from an employer, keeps what is stored, and leaves every answered row alone', () => {
    const filed = filePayAsIncome(payments, received);
    expect(filed.map(t => t.category)).toEqual(['Income', 'Income', 'Wants', 'Wants', 'Gifts', 'Wants']);
    expect(filed[0]!.storedCategory).toBe('Wants');
    expect(filed[2]).toBe(payments[2]);
  });

  it('puts a payment back once its match is undone, even after an edit handed the filed rows back', () => {
    const wrong = [tx('friend', '2026-11-30', 'J Bloggs', -2000), tx('ruled', '2026-11-29', 'J Bloggs', -30, { category: 'Uncategorised', storedCategory: 'Wants' })];
    const match = (links: ReadonlyMap<string, string>) => payReceived({ payslips: [slip('p', '2026-11-30', 2000)], links, payments: wrong, dismissed: new Set() });
    const filed = filePayAsIncome(wrong, match(new Map([['p', 'friend']])));
    expect(filed.map(t => t.category)).toEqual(['Income', 'Income']);
    const edited = filed.map(t => (t.id === 'friend' ? { ...t, notes: 'rent share' } : t));
    expect(filePayAsIncome(edited, match(new Map([['p', 'friend']])))).toBe(edited);
    expect(filePayAsIncome(edited, match(none))).toEqual([{ ...wrong[0], notes: 'rent share' }, wrong[1]]);
    const mine = [{ ...filed[0]!, userModified: true }];
    expect(filePayAsIncome(mine, match(none))).toBe(mine);
  });

  it('hands back the same list when there is nothing to file', () => {
    const rest = payments.slice(2);
    expect(filePayAsIncome(rest, received)).toBe(rest);
    expect(filePayAsIncome(payments, { pays: [], employers: new Set() })).toBe(payments);
  });
});

describe('payslipsToAsk', () => {
  const payments = [tx('savings', '2026-12-31', 'J Bloggs', -2000), tx('pay', '2026-12-23', 'Northfield Marine', -2000)];
  const ask = (more: Partial<Parameters<typeof payslipsToAsk>[0]> = {}) =>
    payslipsToAsk({ payslips: [slip('p', '2026-12-31', 2000)], links: none, payments, employers: new Set(), dismissed: new Set(), ...more });

  it('asks about the employer first, then the next one once that is turned down', () => {
    const first = { payslipId: 'p', transactionId: 'pay' };
    const second = { payslipId: 'p', transactionId: 'savings' };
    expect(ask()).toEqual([first]);
    expect(ask({ dismissed: new Set([payslipMatchFingerprint(first)]) })).toEqual([second]);
    expect(ask({ dismissed: new Set([first, second].map(payslipMatchFingerprint)) })).toEqual([]);
  });

  it('never asks about a matched payslip or a payment another payslip has', () => {
    expect(ask({ links: new Map([['p', 'pay']]) })).toEqual([]);
    expect(ask({ links: new Map([['q', 'pay']]) })).toEqual([{ payslipId: 'p', transactionId: 'savings' }]);
  });
});

describe('pay that came early', () => {
  it('meets its own payday and not the next, on every schedule', () => {
    expect(paydaysAwaited(['2026-12-31', '2027-01-29'], ['2026-12-22'], 'monthly_date')).toEqual(['2027-01-29']);
    expect(paydaysAwaited(['2026-12-31', '2027-01-29'], ['2026-12-18'], 'monthly_date')).toEqual(['2027-01-29']);
    expect(paydaysAwaited(['2026-12-31', '2027-01-29'], ['2026-12-17'], 'monthly_date')).toEqual(['2026-12-31', '2027-01-29']);
    expect(paydaysAwaited(['2027-01-01', '2027-01-15'], ['2027-01-08'], 'biweekly')).toEqual(['2027-01-01', '2027-01-15']);
    expect(paydaysAwaited(['2026-12-25', '2027-01-01'], ['2026-12-18'], 'weekly')).toEqual(['2026-12-25', '2027-01-01']);
    expect(paydaysAwaited(['2026-12-25', '2027-01-01'], ['2026-12-23'], 'weekly')).toEqual(['2027-01-01']);
  });

  it('is not the next payday, and is not added to the balance twice', () => {
    expect(nextPayday('monthly_date', { payDayOfMonth: 31 }, '2026-12-23', [], ['2026-12-31'])?.date).toBe('2027-01-29');
    const accounts: BankAccount[] = [{ id: 'everyday', name: 'Everyday', type: 'checking', issuer: 'Bank', balance: 2500, annualFee: 0 }];
    const run = (met: string[]) => forecastBalance({
      today: '2026-12-23', days: 60, accounts, bills: [], transactions: [],
      payday: { schedule: 'monthly_date', opts: { payDayOfMonth: 31 }, bankHolidays: [], annualNetPay: 24_000, met },
    });
    expect(run([]).events.map(e => e.date)).toEqual(['2026-12-31', '2027-01-29']);
    expect(run(['2026-12-31']).events.map(e => e.date)).toEqual(['2027-01-29']);
    expect(run(['2026-12-31']).points.find(p => p.date === '2026-12-31')?.balance).toBe(2500);
  });
});
