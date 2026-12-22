import { useMemo } from 'react';
import { paymentBanks } from '@/lib/finance';
import { useFinanceData } from './FinanceDataContext';

/** Which bank a payment involves, for the rows that wear a bank's logo. */
export function usePaymentBank() {
  const { mockTransactions, bankAccounts, transferLinks, autoTransferLinks } = useFinanceData();
  return useMemo(() => paymentBanks(mockTransactions, bankAccounts, [
    ...autoTransferLinks.map(pair => ({ outflowTransactionId: pair.outflowId, inflowTransactionId: pair.inflowId })),
    // Last, so a pair the owner confirmed wins.
    ...transferLinks,
  ]), [mockTransactions, bankAccounts, transferLinks, autoTransferLinks]);
}
