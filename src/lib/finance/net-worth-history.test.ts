import { describe, expect, it } from 'vitest';
import { computeUkTaxWrappers, missingEmployerPensionNote, reconstructNetWorthHistory } from './net-worth-history';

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
        { payDate: '2026-05-25', pensionEmployee: 400, pensionEmployer: 300 },
        { payDate: '2026-02-25', pensionEmployee: 400, pensionEmployer: 300 }, // prior tax year
      ],
      pensionType: 'net_pay',
      today: '2026-12-09',
    });
    expect(res.taxYearLabel).toBe('2026/27');
    expect(res.isaUsed).toBe(3000);
    expect(res.isaRemaining).toBe(17000);
    expect(res.pensionUsed).toBe(700);
    expect(res.pensionRemaining).toBe(59300);
  });

  it('counts only new money paid into an ISA', () => {
    const accounts = [{ id: 'now', name: 'Current', type: 'checking' as const }, { id: 'isa1', name: 'Cash ISA', type: 'savings' as const }, { id: 'isa2', name: 'Trading 212 ISA', type: 'investment' as const }];
    const tx = (name: string, amount: number, day: string, accountId: string) => ({ name, amount, date: `2026-06-${day}`, accountId });
    const used = (allTransactions: ReturnType<typeof tx>[]) => computeUkTaxWrappers({ accounts, allTransactions, payslips: [], pensionType: 'net_pay', today: '2026-12-09' }).isaUsed;

    // Seen leaving and arriving: once.
    expect(used([tx('Cash ISA', 500, '01', 'now'), tx('From Current', -500, '02', 'isa1')])).toBe(500);
    expect(used([tx('Gross interest', -12.34, '03', 'isa1'), tx('LISA bonus', -250, '03', 'isa1')])).toBe(0);
    // From one ISA to another.
    expect(used([tx('Withdrawal', 900, '04', 'isa1'), tx('Deposit', -900, '06', 'isa2')])).toBe(0);
    // Taken out again: the allowance stays used.
    expect(used([tx('Deposit', -1000, '01', 'isa1'), tx('Withdrawal', 1000, '03', 'isa1')])).toBe(1000);
    // Seen arriving in an account that is not an ISA.
    expect(used([tx('TRADING 212', 300, '01', 'now'), { ...tx('Deposit', -300, '02', 'invest') }])).toBe(0);
    // To an ISA with no feed, though another ISA is named.
    expect(used([tx('MONEYBOX LISA', 100, '07', 'now'), tx('TRADING 212', 50, '07', 'now'), tx('VANGUARD', 70, '07', 'now')])).toBe(150);
  });

  it('starts from a typed ISA figure and adds only what is paid in after its day', () => {
    const accounts = [{ id: 'now', name: 'Current', type: 'checking' as const }, { id: 'isa1', name: 'Cash ISA', type: 'savings' as const }, { id: 'isa2', name: 'Trading 212 ISA', type: 'investment' as const }];
    const tx = (name: string, amount: number, date: string, accountId: string) => ({ name, amount, date, accountId });
    const allTransactions = [
      tx('Deposit', -1000, '2026-05-01', 'isa1'),
      tx('Deposit', -200, '2026-06-10', 'isa1'), // on the typed day: already in the figure
      tx('MONEYBOX LISA', 25, '2026-06-10', 'now'),
      tx('Withdrawal', 900, '2026-06-09', 'isa1'), tx('Deposit', -900, '2026-06-12', 'isa2'), // moved between ISAs across that day
      tx('Gross interest', -5, '2026-06-20', 'isa1'),
      tx('Deposit', -300.5, '2026-06-11', 'isa1'),
      tx('MONEYBOX LISA', 50, '2026-07-01', 'now'),
    ];
    const wrappers = (typed: object, today = '2026-12-09') =>
      computeUkTaxWrappers({ accounts, allTransactions, payslips: [], pensionType: 'net_pay', today, ...typed });

    expect(wrappers({})).toMatchObject({ isaUsed: 1575.5, isaTypedOn: null });
    expect(wrappers({ isaPaidIn: 4000, isaPaidInOn: '2026-06-10' })).toMatchObject({ isaUsed: 4350.5, isaRemaining: 15649.5, isaTypedOn: '2026-06-10' });
    // Nought is a figure, not a blank.
    expect(wrappers({ isaPaidIn: 0, isaPaidInOn: '2026-06-10' }).isaUsed).toBe(350.5);
    expect(wrappers({ isaPaidIn: null, isaPaidInOn: null }).isaUsed).toBe(1575.5);
    // Last tax year's figure has lapsed.
    expect(wrappers({ isaPaidIn: 4000, isaPaidInOn: '2026-04-05' })).toMatchObject({ isaUsed: 1575.5, isaTypedOn: null });
    expect(wrappers({ isaPaidIn: 4000, isaPaidInOn: '2026-06-10' }, '2027-04-06')).toMatchObject({ isaUsed: 0, isaTypedOn: null });
    // Left before the typed day and reached the ISA after it: the provider's total did not have it yet.
    expect(computeUkTaxWrappers({
      accounts, allTransactions: [tx('Cash ISA', 500, '2026-06-09', 'now'), tx('From Current', -500, '2026-06-11', 'isa1')],
      payslips: [], pensionType: 'net_pay', today: '2026-12-09', isaPaidIn: 500, isaPaidInOn: '2026-06-10',
    }).isaUsed).toBe(1000);
    // Past the limit there is nothing left, not less than nothing.
    expect(wrappers({ isaPaidIn: 20000, isaPaidInOn: '2026-06-10' })).toMatchObject({ isaUsed: 20350.5, isaRemaining: 0 });
  });

  it('adds employee and employer pension from 6 April to 5 April only', () => {
    const slip = (payDate: string, pensionEmployee: number, pensionEmployer: number) =>
      ({ payDate, pensionEmployee, pensionEmployer });
    const payslips = [
      slip('2026-04-05', 1000, 2000), // last day of 2025/26
      slip('2026-04-06', 100.1, 50.2), // first day of 2026/27
      slip('2026-12-04', 200, 0),
      slip('2027-04-05', 0, 25), // last day of 2026/27
      slip('2027-04-06', 4000, 8000), // first day of 2027/28
    ];
    const wrappers = (today: string) => computeUkTaxWrappers({ accounts: [], allTransactions: [], payslips, pensionType: 'net_pay', today });

    expect(wrappers('2027-04-05')).toMatchObject({ taxYearLabel: '2026/27', pensionUsed: 375.3, pensionRemaining: 59624.7 });
    expect(wrappers('2026-04-05')).toMatchObject({ taxYearLabel: '2025/26', pensionUsed: 3000, pensionRemaining: 57000 });
  });

  it('counts a sacrificed amount once when the employer figure already includes it', () => {
    const used = (pensionType: 'net_pay' | 'salary_sacrifice', pensionEmployee: number, pensionEmployer: number) =>
      computeUkTaxWrappers({
        accounts: [], allTransactions: [], pensionType, today: '2026-12-09',
        payslips: [{ payDate: '2026-11-27', pensionEmployee, pensionEmployer }],
      }).pensionUsed;

    expect(used('salary_sacrifice', 200, 500)).toBe(500);
    expect(used('net_pay', 200, 500)).toBe(700);
    // An employer figure below the sacrifice cannot include it.
    expect(used('salary_sacrifice', 200, 150)).toBe(350);
  });

  it('adds the tax relief the provider claims under relief at source', () => {
    const res = computeUkTaxWrappers({
      accounts: [], allTransactions: [], pensionType: 'relief_at_source', today: '2026-12-09',
      payslips: [{ payDate: '2026-11-27', pensionEmployee: 80, pensionEmployer: 60 }],
    });
    // £80 from pay and £20 from HMRC, and the employer's £60.
    expect(res.pensionUsed).toBe(160);
  });

  it('works each payslip out on the method used when it was paid', () => {
    const payslips = [
      { payDate: '2026-06-26', pensionEmployee: 200, pensionEmployer: 500 },
      { payDate: '2026-11-27', pensionEmployee: 80, pensionEmployer: 60 },
    ];
    const used = (change: object) => computeUkTaxWrappers({
      accounts: [], allTransactions: [], pensionType: 'relief_at_source', today: '2026-12-09', payslips, ...change,
    }).pensionUsed;
    // June's £500 holds the £200 given up; November is £80 and £20 from HMRC, and the employer's £60.
    expect(used({ pensionTypeBefore: 'salary_sacrifice', pensionTypeSince: '2026-11-01' })).toBe(660);
    // No date: one method throughout, as before.
    expect(used({})).toBe(910);
  });

  it('counts the payslips this tax year that show no employer share', () => {
    const slip = (payDate: string, pensionEmployee: number, pensionEmployer: number) => ({ payDate, pensionEmployee, pensionEmployer });
    const res = computeUkTaxWrappers({
      accounts: [], allTransactions: [], pensionType: 'salary_sacrifice', today: '2026-12-09',
      payslips: [slip('2026-03-27', 200, 0), slip('2026-04-28', 200, 0), slip('2026-05-28', 200, 0), slip('2026-06-28', 0, 0), slip('2026-07-28', 200, 500)],
    });
    expect(res.payslipsWithoutEmployerPension).toBe(2);
    expect(res.pensionUsed).toBe(900);
    expect(missingEmployerPensionNote(2)).toBe('2 payslips have no employer pension, so this may read low. Edit a payslip to add it.');
    expect(missingEmployerPensionNote(1)).toMatch(/^1 payslip has no/);
    expect(missingEmployerPensionNote(0)).toBeNull();
  });
});
