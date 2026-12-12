import { useMemo } from 'react';
import { summarisePeople, type PeopleSummary } from '@/lib/finance/people';
import { useFinanceData } from '../../FinanceDataContext';

/** Who money comes from and goes to, and which spends it pays back: rules over the loaded rows. */
export function usePeople(today: string): PeopleSummary {
  const { mockTransactions: transactions, transferExcludedIds, transactionNetting, dismissedSuggestions, bankAccounts } = useFinanceData();
  // Card credits are refunds, never people: bank-format names only parse on current accounts.
  const cardAccountIds = useMemo(
    () => new Set(bankAccounts.filter(a => a.type === 'credit' || a.id.startsWith('tl_card_')).map(a => a.id)),
    [bankAccounts],
  );
  return useMemo(
    () => summarisePeople({
      transactions,
      excludedIds: transferExcludedIds,
      cardAccountIds,
      netting: transactionNetting,
      dismissed: dismissedSuggestions,
      today,
    }),
    [transactions, transferExcludedIds, cardAccountIds, transactionNetting, dismissedSuggestions, today],
  );
}
