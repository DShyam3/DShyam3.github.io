import { describe, expect, it } from 'vitest';
import { answerFinanceQuestion } from './ask-money';
import { detectSubscriptionLifecycles } from './subscription-lifecycle';
import { computeUkTaxWrappers, reconstructNetWorthHistory } from './net-worth-history';
import { computeSafeToSpend } from './pacing';

describe('answerFinanceQuestion', () => {
  const ledger = [
    { name: 'Tesco Express', category: 'Groceries', amount: 45, date: '2025-05-10' },
    { name: 'Tesco Express', category: 'Groceries', amount: 55, date: '2026-06-10' },
    { name: 'Uber', category: 'Transport', amount: 20, date: '2026-07-01' },
  ];
  const ctx = {
    spendingLedger: ledger,
    subscriptions: detectSubscriptionLifecycles([], '2026-12-09'),
    netWorth: reconstructNetWorthHistory({
      accounts: [{ id: 'a', balance: 5000, type: 'checking' }],
      allTransactions: [],
      spendingLedger: ledger,
      holdingsValue: 0,
      debts: [],
      includeStudentLoan: false,
      today: '2026-12-09',
    }),
    taxWrappers: computeUkTaxWrappers({ accounts: [], allTransactions: [], payslips: [], today: '2026-12-09' }),
    safeToSpend: computeSafeToSpend({ accounts: [{ type: 'checking', balance: 5000 }], unpaidBillsAmount: 500 }),
    today: '2026-12-09',
  };

  it('answers merchant spend, year-vs-year comparison, and net worth queries deterministically', () => {
    const merchant = answerFinanceQuestion('How much did I spend on Tesco in 2026?', ctx);
    expect(merchant.headline).toContain('£55.00');

    const compare = answerFinanceQuestion('Compare 2025 vs 2026', ctx);
    expect(compare.headline).toContain('£75.00');

    const nw = answerFinanceQuestion('What is my net worth?', ctx);
    expect(nw.headline).toContain('£5,000.00');
  });
});
