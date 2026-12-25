import { useMemo } from 'react';
import { cardAccountIdsOf } from '@/lib/finance/people';
import { transferPairKey } from '@/lib/finance/transfer-detection';
import { refundFingerprint } from '@/lib/finance/tx-fixes';
import { applyTransactionNetting, findRefundCandidates } from '@/lib/finance/tx-netting';
import { useFinanceData } from '../../FinanceDataContext';
import { useSpendingLedger } from '../../useSpendingLedger';
import { guessedCategories } from './activity-model';
import { OWN_MONEY } from './categories';
import { isFixToFiled, possibleTransfers, refiles, unfiledShops, type PossibleTransfer, type RefundFix, type UnfiledShop } from './review-model';

const NO_TRANSFERS: ReturnType<typeof possibleTransfers> = { rows: [], cycles: [], ids: new Set() };

/** Everything Review asks about. Off (`enabled` false) it reads nothing: the pairing walks the whole ledger. */
export function useReviewLists(enabled: boolean) {
  const {
    mockTransactions, bankAccounts, paymentSplits, transferExcludedIds, transferDismissals, transferSingleLegs,
    transactionFixes, transactionNetting, transactionNettingAvailable, dismissedSuggestions, hiddenSuggestionsFailed,
  } = useFinanceData();
  const { ledger, exclusionsUnreliable } = useSpendingLedger();

  const transfers = useMemo(() => {
    // Without the answers already given, every one of them would be asked again.
    if (!enabled || exclusionsUnreliable) return NO_TRANSFERS;
    return possibleTransfers(mockTransactions, bankAccounts, {
      pairs: new Set([...transferExcludedIds, ...paymentSplits.keys()]),
      legs: new Set(transferSingleLegs.map(decision => decision.transactionId)),
      dismissed: new Set(transferDismissals.map(d => transferPairKey(d.outflowTransactionId, d.inflowTransactionId))),
    });
  }, [enabled, exclusionsUnreliable, mockTransactions, bankAccounts, transferExcludedIds, paymentSplits, transferSingleLegs, transferDismissals]);

  const unfiled = useMemo(() => {
    if (!enabled) return { shops: [], payments: 0, loose: 0 };
    const guesses = guessedCategories(mockTransactions, ledger);
    // Less sure, so counted nowhere yet, but still a fair first pick.
    for (const fix of transactionFixes) {
      if (fix.kind === 'category_fix' && !isFixToFiled(fix) && !guesses.has(fix.transactionId)) guesses.set(fix.transactionId, fix.toCategory);
    }
    return unfiledShops(mockTransactions, new Set([...transferExcludedIds, ...transfers.ids, ...paymentSplits.keys()]), guesses, cardAccountIdsOf(bankAccounts));
  }, [enabled, mockTransactions, bankAccounts, ledger, transactionFixes, transferExcludedIds, transfers, paymentSplits]);

  const refunds = useMemo(() => transactionFixes.filter((fix): fix is RefundFix => fix.kind === 'refund_match'), [transactionFixes]);
  const wrong = useMemo(() => refiles(transactionFixes), [transactionFixes]);
  const dismissedRefunds = useMemo(() => {
    if (!enabled || hiddenSuggestionsFailed || !transactionNettingAvailable) return [];
    return findRefundCandidates(applyTransactionNetting(mockTransactions, transactionNetting), transferExcludedIds).filter(refund => dismissedSuggestions.has(refundFingerprint(refund)));
  }, [enabled, hiddenSuggestionsFailed, transactionNettingAvailable, transferExcludedIds, transactionNetting, mockTransactions, dismissedSuggestions]);

  const fixes = refunds.length + wrong.reduce((sum, group) => sum + group.fixes.length, 0);
  return {
    unfiled, transfers, refunds, wrong, dismissedRefunds, fixes,
    total: unfiled.payments + transfers.rows.length + fixes,
    transfersFailed: exclusionsUnreliable,
  };
}

export type ReviewLists = ReturnType<typeof useReviewLists>;

/** Saves whether a possible transfer is one: a pair as a pair, a lone side as itself. */
export function useAnswerTransfer() {
  const { saveTransferLink, dismissTransferPair, decideTransferSingleLeg } = useFinanceData();
  return ({ key, outId, inId }: PossibleTransfer, isTransfer: boolean) =>
    outId && inId
      ? (isTransfer ? saveTransferLink : dismissTransferPair)(outId, inId)
      : decideTransferSingleLeg(key, isTransfer ? 'internal' : 'external');
}

/** Files a shop's payments: under a category with a rule for the next ones, or as own money, which has no rule. */
export function useFileShop() {
  const { saveCategoryRule, decideTransferSingleLeg } = useFinanceData();
  return (shop: UnfiledShop, choice: string): Promise<unknown> => (choice === OWN_MONEY
    ? decideTransferSingleLeg(shop.ids, 'internal')
    : saveCategoryRule({ merchant_pattern: shop.pattern, category: choice, direction: shop.direction }));
}
