import { describe, expect, it } from 'vitest';
import type { Payslip } from '@/lib/finance/payslip';
import type { BankAccount, Debt, Goal, MockTransaction, RecurringBill } from '../../finance-types';
import { EXPORTS, exportPeriods, exportRows, type ExportData } from './export-model';

const tx = (id: string, date: string, amount: number): MockTransaction => ({ id, date, amount, name: `Shop ${id}`, category: 'Food', isReviewed: true, bankAccountId: 'main' });
const account = { id: 'main', name: 'Everyday', type: 'checking', issuer: 'Sample Bank', balance: 120.5, annualFee: 0, sortCode: '00-11-22', accountNumber: '12345678', last4: '5678' } as unknown as BankAccount;
const data: ExportData = {
  payments: [tx('a', '2026-04-05', 5), tx('b', '2026-04-06', 6), tx('c', '2026-12-22T09:30:00Z', -7)],
  splits: new Map(),
  accounts: [account],
  goals: [{ id: 'g', name: 'Trip', targetAmount: 1000, currentAmount: 400, targetDate: '2027-06-01', contributions: [] } as Goal],
  bills: [
    { id: 'r', name: 'Rent', amount: 900, frequency: 'monthly', dueDate: 1, dueMonth: 1, isPaid: false, linkedAccountId: 'main' },
  ] as RecurringBill[],
  debts: [{ id: 'd', name: 'Car', type: 'car', lender: 'Sample Finance', balance: 3000, originalAmount: 5000, interestRate: 5, minPayment: 150 } as unknown as Debt],
  payslips: [{ id: 'p', payDate: '2026-11-28', gross: 3000, incomeTax: 300, nationalInsurance: 150, pensionEmployee: 90, pensionEmployer: 120, studentLoan: 0, otherDeductions: 0, net: 2460 } as Payslip],
  worth: [{ capturedOn: '2026-01-31', netWorth: 100 }, { capturedOn: '2026-12-01', netWorth: 200 }],
};

describe('exportPeriods', () => {
  it('starts and ends a tax year on the right days, before and after 6 April', () => {
    expect(exportPeriods('2026-12-22').map(p => [p.label, p.from, p.to])).toEqual([
      ['This month', '2026-12-01', '2026-12-31'],
      ['Tax year 2026/27', '2026-04-06', '2027-04-05'],
      ['Tax year 2025/26', '2025-04-06', '2026-04-05'],
      ['2026', '2026-01-01', '2026-12-31'],
      ['Everything', null, null],
    ]);
    expect(exportPeriods('2026-04-05')[1]!.label).toBe('Tax year 2025/26');
  });
});

describe('exportRows', () => {
  const [month, thisTaxYear, lastTaxYear, , all] = exportPeriods('2026-12-22') as [never, never, never, never, never];
  const names = (rows: unknown[][]) => rows.slice(1).map(row => row[1]);

  it('puts each payment in one tax year only, newest first, a timed one by its day', () => {
    expect(names(exportRows('payments', thisTaxYear, data))).toEqual(['Shop c', 'Shop b']);
    expect(names(exportRows('payments', lastTaxYear, data))).toEqual(['Shop a']);
    expect(names(exportRows('payments', month, data))).toEqual(['Shop c']);
    expect(exportRows('payments', all, data)).toHaveLength(4);
  });
  it('gives every list its headings and a cell under each', () => {
    for (const { key } of EXPORTS) {
      const [headings, ...rows] = exportRows(key, all, data);
      expect(rows.length, key).toBeGreaterThan(0);
      for (const row of rows) expect(row, key).toHaveLength(headings!.length);
    }
  });
  it('leaves out what was turned down as a bill', () => {
    expect(exportRows('bills', all, data).slice(1).map(row => row[0])).toEqual(['Rent']);
  });
  it('never writes a sort code or an account number', () => {
    const everything = JSON.stringify(EXPORTS.map(({ key }) => exportRows(key, all, data)));
    for (const secret of ['00-11-22', '12345678', '5678']) expect(everything).not.toContain(secret);
  });
});
