import { useMemo } from 'react';
import { answerFinanceQuestion, type AskMoneyAnswer, type AskMoneyContext } from '@/lib/finance/ask-money';
import { computeUkTaxWrappers, reconstructNetWorthHistory } from '@/lib/finance/net-worth-history';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { cardAccountIdsOf } from '@/lib/finance/people';
import { detectSubscriptionLifecycles, subscriptionPayments } from '@/lib/finance/subscription-lifecycle';
import { useFinanceData } from '../../FinanceDataContext';
import { useSafeToSpend } from '../today/useSafeToSpend';

/** Answers a typed question from the rows already on this device. The sums behind it wait for the first question. */
export function useAsk(): (question: string) => AskMoneyAnswer {
  const {
    mockTransactions, spendingLedger, categoryLedger, bankAccounts, debts, investmentHoldings, netWorthHistory, payslips, settings, dismissedSuggestions,
  } = useFinanceData();
  const { safe: safeToSpend, today } = useSafeToSpend();
  const { pensionType, pensionTypeBefore, pensionTypeSince, isaPaidIn, isaPaidInOn } = settings;

  return useMemo(() => {
    let known: AskMoneyContext | null = null;
    return question => answerFinanceQuestion(question, known ??= {
      spendingLedger,
      categoryLedger,
      // Same inputs usePeople gives summarisePeople, so Top merchants matches Merchants.
      cardAccountIds: cardAccountIdsOf(bankAccounts),
      dismissed: dismissedSuggestions,
      subscriptions: detectSubscriptionLifecycles(subscriptionPayments(spendingLedger), today),
      netWorth: reconstructNetWorthHistory({
        accounts: bankAccounts, allTransactions: mockTransactions, holdingsValue: holdingsMarketValue(investmentHoldings),
        debts, snapshots: netWorthHistory, includeStudentLoan: false, today,
      }),
      taxWrappers: computeUkTaxWrappers({ accounts: bankAccounts, allTransactions: mockTransactions, payslips, pensionType, pensionTypeBefore, pensionTypeSince, isaPaidIn, isaPaidInOn, today }),
      safeToSpend,
      today,
    });
  }, [
    mockTransactions, spendingLedger, categoryLedger, bankAccounts, debts, investmentHoldings, netWorthHistory, payslips, dismissedSuggestions,
    pensionType, pensionTypeBefore, pensionTypeSince, isaPaidIn, isaPaidInOn, safeToSpend, today,
  ]);
}
