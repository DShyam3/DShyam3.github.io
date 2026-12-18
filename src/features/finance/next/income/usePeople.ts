import { useMemo } from 'react';
import { answeredOnly, cardAccountIdsOf, summarisePeople, type PeopleSummary } from '@/lib/finance/people';
import { useFinanceData } from '../../FinanceDataContext';

/** Who money comes from and goes to, and which spends it pays back: rules over the loaded rows. */
export function usePeople(today: string): PeopleSummary {
  const { mockTransactions: transactions, transferExcludedIds, transactionNetting, dismissedSuggestions, hiddenSuggestionsFailed, bankAccounts } = useFinanceData();
  // Card credits are refunds, never people: bank-format names only parse on current accounts.
  const cardAccountIds = useMemo(
    () => cardAccountIdsOf(bankAccounts),
    [bankAccounts],
  );
  return useMemo(
    () => {
      const summary = summarisePeople({
        transactions,
        excludedIds: transferExcludedIds,
        cardAccountIds,
        netting: transactionNetting,
        dismissed: dismissedSuggestions,
        today,
      });
      return hiddenSuggestionsFailed ? answeredOnly(summary) : summary;
    },
    [transactions, transferExcludedIds, cardAccountIds, transactionNetting, dismissedSuggestions, hiddenSuggestionsFailed, today],
  );
}
