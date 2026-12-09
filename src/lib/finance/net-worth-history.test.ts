import { describe, expect, it } from 'vitest';
import { computeUkTaxWrappers, reconstructNetWorthHistory } from './net-worth-history';

describe('reconstructNetWorthHistory', () => {
  it('walks backwards from anchored balances and toggles student loan cleanly', () => {
    const accounts = [{ id: 'acc1', balance: 2000, type: 'checking' as const, openedOn: '2026-10-01' }];
    const allTransactions = [
      { amount: -1000, date: '2026-11-25', accountId: 'acc1' }, // +1000 in Nov
      { amount: 400, date: '2026-12-05', accountId: 'acc1' },   // -400 in Dec
    ];
    const debts = [
      { balance: 50000, type: 'student' },
      { balance: 1000, type: 'personal' },
    ];

    const withoutSl = reconstructNetWorthHistory({
      accounts,
      allTransactions,
      spendingLedger: allTransactions,
      holdingsValue: 500,
      debts,
      includeStudentLoan: false,
      today: '2026-12-09',
    });
    expect(withoutSl.currentNetWorth).toBe(1500); // 2000 + 500 - 1000
    expect(withoutSl.series).toHaveLength(2);
    // Nov end: Dec had -400 balance delta, so Nov end balance was 2400 -> NW = 2400 + 500 - 1000 = 1900
    expect(withoutSl.series[0]!.netWorth).toBe(1900);

    const withSl = reconstructNetWorthHistory({
      accounts,
      allTransactions,
      spendingLedger: allTransactions,
      holdingsValue: 500,
      debts,
      includeStudentLoan: true,
      today: '2026-12-09',
    });
    expect(withSl.currentNetWorth).toBe(-48500);
    expect(withSl.studentLoanBalance).toBe(50000);
  });
});

describe('computeUkTaxWrappers', () => {
  it('sums ISA contributions and payslip pension contributions for the active UK tax year', () => {
    const res = computeUkTaxWrappers({
      accounts: [{ id: 'isa1', name: 'Trading 212 ISA', type: 'investment' }],
      allTransactions: [
        { name: 'Deposit', amount: -3000, date: '2026-05-01', accountId: 'isa1' },
        { name: 'Old deposit', amount: -5000, date: '2026-03-01', accountId: 'isa1' }, // prior tax year
      ],
      payslips: [
        { payDate: '2026-05-25', employeePension: 400, employerPension: 300 },
        { payDate: '2026-02-25', employeePension: 400, employerPension: 300 }, // prior tax year
      ],
      today: '2026-12-09',
    });
    expect(res.taxYearLabel).toBe('2026/27');
    expect(res.isaUsed).toBe(3000);
    expect(res.isaRemaining).toBe(17000);
    expect(res.pensionUsed).toBe(700);
    expect(res.pensionRemaining).toBe(59300);
  });
});
