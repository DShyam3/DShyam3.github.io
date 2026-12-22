/**
 * Copilot-style transaction fixes.
 *
 * Pure, deterministic derivation over the ledger (works with 0 AI keys):
 *  - `buildTransactionFixes`: surfaces 1-click refund matches and ML/history
 *    category fixes (`Uber Eats: Transportation -> Restaurants`) with stable
 *    fingerprints so dismissed suggestions stay quiet.
 */

import { canonicalMerchantName, resolveMerchant } from './merchant';
import { isUncategorisedTransaction } from './review';
import {
  merchantConsensus,
  predictTransactionCategory,
  type ClassifiableTransaction,
  type TransactionClassifier,
} from './tx-classifier';
import { applyTransactionNetting, findRefundCandidates, type NettingCandidateTransaction, type StoredTransactionNetting } from './tx-netting';

export type TransactionFix =
  | {
      kind: 'refund_match';
      fingerprint: string;
      parentTransactionId: string;
      inflowTransactionId: string;
      merchantName: string;
      parentDate: string;
      parentAmount: number;
      refundAmount: number;
      daysApart: number;
    }
  | {
      kind: 'category_fix';
      fingerprint: string;
      transactionId: string;
      merchantName: string;
      amount: number;
      date: string;
      fromCategory: string;
      toCategory: string;
      confidence: number;
    };

/** Names a refund match in the dismissed list, wherever it is offered. */
export const refundFingerprint = (refund: { parentTransactionId: string; inflowTransactionId: string }): string =>
  `refund:${refund.parentTransactionId}:${refund.inflowTransactionId}`;

export interface FixableTransaction extends ClassifiableTransaction, NettingCandidateTransaction {
  isReviewed?: boolean;
  /** Set when the shown category was chosen at read time (see applyReadTimeCategories). */
  storedCategory?: string;
}

export interface BuildTransactionFixesOptions {
  transactions: readonly FixableTransaction[];
  classifier: TransactionClassifier;
  excludedTransferIds?: ReadonlySet<string>;
  /** Refunds already matched: those are answered, and their payment has only the rest left to come back. */
  netting?: readonly Pick<StoredTransactionNetting, 'parentTransactionId' | 'inflowTransactionId'>[];
  dismissedFingerprints?: ReadonlySet<string>;
}

/**
 * Generates high-signal, 1-click transaction fixes:
 *  1. Refund candidates (same merchant inflow within 60 days <= spend).
 *  2. Medium-confidence ML categories on uncategorised rows (0.55..0.85).
 *  3. Bank-vs-history category disagreements where the owner's history for that
 *     merchant strongly agrees (>= 3 past rows & >= 80% consensus) on a
 *     different category than the bank assigned.
 */
export function buildTransactionFixes({
  transactions,
  classifier,
  excludedTransferIds = new Set(),
  netting = [],
  dismissedFingerprints = new Set(),
}: BuildTransactionFixesOptions): TransactionFix[] {
  const fixes: TransactionFix[] = [];
  const txById = new Map(transactions.map(tx => [tx.id, tx]));

  // 1. Refund matches
  const refunds = findRefundCandidates(applyTransactionNetting(transactions, netting), excludedTransferIds);
  for (const refund of refunds) {
    const fingerprint = refundFingerprint(refund);
    if (dismissedFingerprints.has(fingerprint)) continue;
    const parent = txById.get(refund.parentTransactionId);
    fixes.push({
      kind: 'refund_match',
      fingerprint,
      parentTransactionId: refund.parentTransactionId,
      inflowTransactionId: refund.inflowTransactionId,
      merchantName: canonicalMerchantName(refund.merchantName),
      parentDate: parent?.date ?? '',
      parentAmount: parent?.amount ?? refund.parentAmount,
      refundAmount: refund.refundAmount,
      daysApart: refund.daysApart,
    });
  }

  // 2. Category fixes (uncategorised medium-confidence OR bank-vs-history disagreement)
  const sortedNewest = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
  for (const tx of sortedNewest) {
    if (excludedTransferIds.has(tx.id)) continue;
    if (tx.userModified === true) continue;

    const currentCat = tx.category?.trim() ?? '';
    const uncategorised = isUncategorisedTransaction(tx);
    if (uncategorised) {
      const pred = predictTransactionCategory(classifier, tx);
      if (!pred || pred.confidence < 0.55 || pred.confidence >= 0.85) continue;
      const fingerprint = `cat:${tx.id}:${pred.category}`;
      if (dismissedFingerprints.has(fingerprint)) continue;
      fixes.push({
        kind: 'category_fix',
        fingerprint,
        transactionId: tx.id,
        merchantName: canonicalMerchantName(tx.merchant || tx.name),
        amount: tx.amount,
        date: tx.date,
        fromCategory: 'Uncategorised',
        toCategory: pred.category,
        confidence: pred.confidence,
      });
      continue;
    }

    // Disagreement with bank category: require strong merchant history consensus (>= 3 rows & >= 80%)
    // A category a rule or the brand list chose at read time is not the bank's to disagree with.
    if (tx.storedCategory !== undefined) continue;
    const history = merchantConsensus(classifier, tx);
    if (!history || history.category === currentCat || history.count < 3 || history.share < 0.8) continue;
    const bestCat = history.category;

    const fingerprint = `cat:${tx.id}:${bestCat}`;
    if (dismissedFingerprints.has(fingerprint)) continue;
    fixes.push({
      kind: 'category_fix',
      fingerprint,
      transactionId: tx.id,
      merchantName: canonicalMerchantName(tx.merchant || tx.name),
      amount: tx.amount,
      date: tx.date,
      fromCategory: currentCat,
      toCategory: bestCat,
      confidence: Math.round(history.share * 1000) / 1000,
    });
  }

  return fixes;
}
