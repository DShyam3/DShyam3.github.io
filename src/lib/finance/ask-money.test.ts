import { describe, expect, it } from 'vitest';
import { answerFinanceQuestion } from './ask-money';
import { detectSubscriptionLifecycles } from './subscription-lifecycle';
import { computeUkTaxWrappers, reconstructNetWorthHistory } from './net-worth-history';
import { safeToSpendUntilPayday } from './pacing';
import { hideFingerprint } from './people';

describe('answerFinanceQuestion', () => {
  const ledger = [
    { id: 'l1', name: 'Tesco Express', category: 'Groceries', amount: 45, date: '2025-05-10' },
    { id: 'l2', name: 'Tesco Express', category: 'Groceries', amount: 55, date: '2026-06-10' },
    { id: 'l3', name: 'Uber', category: 'Transport', amount: 20, date: '2026-07-01' },
  ];
  const ctx = {
    spendingLedger: ledger,
    subscriptions: detectSubscriptionLifecycles([], '2026-12-09'),
    netWorth: reconstructNetWorthHistory({
      accounts: [{ id: 'a', balance: 5000, type: 'checking' }],
      allTransactions: [],
      holdingsValue: 0,
      debts: [],
      includeStudentLoan: false,
      today: '2026-12-09',
    }),
    taxWrappers: computeUkTaxWrappers({ accounts: [], allTransactions: [], payslips: [], pensionType: 'net_pay', today: '2026-12-09' }),
    safeToSpend: safeToSpendUntilPayday({
      forecast: { available: false, reason: 'no_cash_account', points: [], events: [], overdue: [], unplaced: [], excluded: [] },
      accounts: [{ type: 'checking', balance: 5000 }], today: '2026-06-15',
    }),
    today: '2026-12-09',
  };

  it('answers merchant spend, year-vs-year comparison, and net worth queries deterministically', () => {
    const merchant = answerFinanceQuestion('How much did I spend on Tesco in 2026?', ctx);
    expect(merchant.headline).toContain('£55.00');

    const compare = answerFinanceQuestion('Compare 2025 vs 2026', ctx);
    expect(compare.headline).toContain('£75.00');

    const nw = answerFinanceQuestion('What is my net worth?', ctx);
    expect(nw.headline).toContain('£5,000.00');
    expect(nw.headline).toContain('Safe to spend is not available yet.');
  });

  it('finds a name whatever its punctuation', () => {
    const spendingLedger = [{ id: 'p', name: "McDonald's", category: 'Eating out', amount: 7, date: '2026-05-10' }, { id: 'q', name: 'M&S', category: 'Groceries', amount: 9, date: '2026-05-11' }, { id: 'r', name: 'Gym Subscription', category: 'Fitness', amount: 40, date: '2026-05-12' }];
    const ask = (q: string) => answerFinanceQuestion(q, { ...ctx, spendingLedger }).headline;
    expect(ask("How much at McDonald's?")).toContain('£7.00');
    expect(ask('mcdonalds')).toContain('£7.00');
    expect(ask('M&S')).toContain('£9.00');
  });

  it('answers for a month, with or without its year, and on its own', () => {
    const ask = (q: string) => answerFinanceQuestion(q, ctx).headline;
    expect(ask('Tesco in June')).toBe('£55.00 on "tesco" in June 2026');
    expect(ask('Tesco in May 2025')).toBe('£45.00 on "tesco" in May 2025');
    expect(ask('How much did I spend in July?')).toBe('£20.00 spent in July 2026');
    expect(ask('Uber jul')).toContain('in July 2026');
    expect(ask('Tesco last month')).toBe('Nothing in November 2026');
  });

  it('asks a split payment by its parts for a category, and once and whole for the shop', () => {
    const categoryLedger = [
      ledger[0]!,
      { ...ledger[1]!, id: 'l2#1', category: 'Groceries', amount: 40, partOf: 'l2' },
      { ...ledger[1]!, id: 'l2#2', category: 'Household', amount: 15, partOf: 'l2' },
      ledger[2]!,
    ];
    const split = { ...ctx, categoryLedger };
    expect(answerFinanceQuestion('Household 2026', split).headline).toContain('£15.00');
    expect(answerFinanceQuestion('Groceries 2026', split).headline).toContain('£40.00');
    const shop = answerFinanceQuestion('How much did I spend on Tesco in 2026?', split);
    expect(shop.headline).toContain('£55.00');
    expect(`${shop.headline} ${shop.detail}`).toMatch(/\b1 (payment|transaction|purchase)/);
  });

  it('shows pension paid in this tax year against the allowance', () => {
    const taxWrappers = computeUkTaxWrappers({
      accounts: [],
      allTransactions: [],
      payslips: [
        { payDate: '2026-11-27', pensionEmployee: 400, pensionEmployer: 300 },
        { payDate: '2026-03-27', pensionEmployee: 500, pensionEmployer: 600 }, // prior tax year
      ],
      pensionType: 'net_pay',
      today: '2026-12-09',
    });
    const a = answerFinanceQuestion('ISA & Pension', { ...ctx, taxWrappers });
    expect(a.headline).toContain('£700.00 / £60,000 Pension');
    expect(a.detail).toContain('£59,300.00 Pension headroom');
    expect(a.detail).not.toContain('no employer pension');

    const partial = computeUkTaxWrappers({
      accounts: [], allTransactions: [], payslips: [{ payDate: '2026-11-27', pensionEmployee: 400, pensionEmployer: 0 }], pensionType: 'net_pay', today: '2026-12-09',
    });
    expect(answerFinanceQuestion('ISA & Pension', { ...ctx, taxWrappers: partial }).detail).toContain('1 payslip has no employer pension');
  });

  describe('top merchants', () => {
    const withPeople = [
      ...ledger,
      { id: 'p1', name: 'To Jane Smith', category: 'Transfers', amount: 500, date: '2026-08-01' },
    ];

    it('ranks like the Merchants tab: one year, people left out', () => {
      const a = answerFinanceQuestion('Top merchants 2026', { ...ctx, spendingLedger: withPeople });
      expect(a.headline).toContain('Tesco');
      expect(a.headline).toContain('£55.00');
      expect(a.rows?.map(r => r.value)).toEqual(['£55.00', '£20.00']);
    });

    it('a payee hidden on the People page ranks as a merchant', () => {
      const a = answerFinanceQuestion('Top merchants 2026', {
        ...ctx, spendingLedger: withPeople, dismissed: new Set([hideFingerprint('SMITH J')]),
      });
      expect(a.rows?.[0]?.value).toBe('£500.00');
    });

    it('says so when the year has no spending', () => {
      expect(answerFinanceQuestion('Top merchants 2019', ctx).headline).toBe('No spending found in 2019');
    });
  });
});
