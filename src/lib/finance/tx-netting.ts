/**
 * Refund and friend-reimbursement netting.
 *
 * When a £154.50 purchase is refunded a week later, or three friends pay back
 * £30 each for a £120 dinner, raw bank rows show £120 of spending and £90 of
 * income. Netting links the inflow to its parent spend so category spending
 * reflects true out-of-pocket cost without mutating raw bank amounts.
 *
 * Pure: rows in, candidates / netted ledger out.
 */

import { epochDay } from './dates';
import { resolveMerchant } from './merchant';

export type TransactionNettingKind = 'refund' | 'reimbursement';

export interface StoredTransactionNetting {
  id: string;
  parentTransactionId: string;
  inflowTransactionId: string;
  kind: TransactionNettingKind;
  createdAt: string;
}

export interface NettingCandidateTransaction {
  id: string;
  name: string;
  merchant?: string;
  /** Positive = money spent, negative = money received. */
  amount: number;
  /** YYYY-MM-DD. */
  date: string;
}

export interface RefundCandidate {
  parentTransactionId: string;
  inflowTransactionId: string;
  merchantName: string;
  parentAmount: number;
  refundAmount: number;
  daysApart: number;
  exactAmount: boolean;
}

export const REFUND_MATCH_WINDOW_DAYS = 60;

const toPence = (amount: number): number => Math.round(amount * 100);

/** Generic bank plumbing / transfer labels that are never retail refunds. */
const NON_REFUND_DESCRIPTION = /\b(transfer|xfer|faster\s+payment|bacs|chaps|direct\s+debit|standing\s+order|payment\s+received|card\s+payment|atm|cash\s+withdrawal|interest\s+paid|savings)\b/i;

const normaliseMerchant = (tx: Pick<NettingCandidateTransaction, 'name' | 'merchant'>): string => {
  const raw = (tx.merchant || tx.name || '').toLowerCase();
  if (NON_REFUND_DESCRIPTION.test(raw)) return '';
  const name = raw.replace(/\b(refund|return|credit|reversal)\b/g, ' ').trim();
  // One shop, whatever reference follows its name: a known one by its own
  // name, any other without the words that carry a digit.
  const shop = resolveMerchant(name);
  if (shop.known) return shop.slug;
  const words = name.replace(/[^a-z0-9]+/g, ' ').trim();
  const steady = words.split(' ').filter(word => !/\d/.test(word)).join(' ');
  return steady.length >= 3 ? steady : words;
};

/**
 * Finds deterministic refund candidates: a positive outflow followed within
 * `maxDays` (default 60) by a negative inflow from the same normalised
 * merchant whose absolute amount is at most the original outflow (exact or
 * partial refund).
 *
 * `excludedIds` skips rows already explained by transfers or existing netting.
 */
export const findRefundCandidates = (
  transactions: readonly NettingCandidateTransaction[],
  excludedIds: ReadonlySet<string> = new Set(),
  maxDays: number = REFUND_MATCH_WINDOW_DAYS,
): RefundCandidate[] => {
  interface IndexedRow extends NettingCandidateTransaction {
    day: number;
    pence: number;
    normMerchant: string;
  }

  const outflowsByMerchant = new Map<string, IndexedRow[]>();
  const inflows: IndexedRow[] = [];

  for (const tx of transactions) {
    if (excludedIds.has(tx.id)) continue;
    const day = epochDay(tx.date);
    if (day === undefined) continue;
    const p = toPence(tx.amount);
    if (p === 0) continue;
    const normMerchant = normaliseMerchant(tx);
    if (normMerchant.length < 3) continue;

    const row: IndexedRow = { ...tx, day, pence: p, normMerchant };
    if (p > 0) {
      const list = outflowsByMerchant.get(normMerchant) ?? [];
      list.push(row);
      outflowsByMerchant.set(normMerchant, list);
    } else {
      inflows.push(row);
    }
  }

  const scored: RefundCandidate[] = [];
  for (const inflow of inflows) {
    const refundPence = -inflow.pence;
    const parents = outflowsByMerchant.get(inflow.normMerchant);
    if (!parents) continue;

    for (const parent of parents) {
      const daysApart = inflow.day - parent.day;
      if (daysApart < 0 || daysApart > maxDays) continue;
      if (refundPence > parent.pence) continue;

      scored.push({
        parentTransactionId: parent.id,
        inflowTransactionId: inflow.id,
        merchantName: parent.merchant || parent.name,
        parentAmount: parent.pence / 100,
        refundAmount: refundPence / 100,
        daysApart,
        exactAmount: refundPence === parent.pence,
      });
    }
  }

  scored.sort((a, b) => (
    Number(b.exactAmount) - Number(a.exactAmount)
    || a.daysApart - b.daysApart
    || a.parentTransactionId.localeCompare(b.parentTransactionId)
    || a.inflowTransactionId.localeCompare(b.inflowTransactionId)
  ));

  const usedParents = new Set<string>();
  const usedInflows = new Set<string>();
  const result: RefundCandidate[] = [];
  for (const candidate of scored) {
    if (usedParents.has(candidate.parentTransactionId) || usedInflows.has(candidate.inflowTransactionId)) {
      continue;
    }
    usedParents.add(candidate.parentTransactionId);
    usedInflows.add(candidate.inflowTransactionId);
    result.push(candidate);
  }
  return result;
};

/**
 * Applies confirmed netting links to a spending ledger:
 * - Netted inflow rows are excluded (they are not real income).
 * - Each parent outflow's amount is reduced by the sum of its netted inflows
 *   (clamped at 0). Rows reduced to £0.00 are dropped so fully refunded items
 *   do not clutter spending totals. Refunds are added back in
 *   `chargedAmount`, for anything asking the price. A share someone pays back
 *   is not: it lowers what the thing costs every time. `bankAmount` keeps what
 *   the bank took.
 *
 * Raw transaction objects are never mutated.
 */
export const applyTransactionNetting = <T extends { id: string; amount: number; chargedAmount?: number; bankAmount?: number }>(
  transactions: readonly T[],
  nettingLinks: readonly (Pick<StoredTransactionNetting, 'parentTransactionId' | 'inflowTransactionId'> & { kind?: TransactionNettingKind })[],
): T[] => {
  if (nettingLinks.length === 0) return [...transactions];

  const txById = new Map(transactions.map(tx => [tx.id, tx]));
  const nettedInflowIds = new Set<string>();
  const reductionPenceByParent = new Map<string, number>();
  const refundPenceByParent = new Map<string, number>();

  for (const link of nettingLinks) {
    const parent = txById.get(link.parentTransactionId);
    const inflow = txById.get(link.inflowTransactionId);
    if (!parent || !inflow) continue;
    const inflowPence = Math.abs(toPence(inflow.amount));
    if (inflowPence <= 0) continue;
    nettedInflowIds.add(inflow.id);
    reductionPenceByParent.set(
      parent.id,
      (reductionPenceByParent.get(parent.id) ?? 0) + inflowPence,
    );
    if (link.kind === 'refund') refundPenceByParent.set(parent.id, (refundPenceByParent.get(parent.id) ?? 0) + inflowPence);
  }

  if (nettedInflowIds.size === 0) return [...transactions];

  const result: T[] = [];
  for (const tx of transactions) {
    if (nettedInflowIds.has(tx.id)) continue;
    const reduction = reductionPenceByParent.get(tx.id);
    if (reduction !== undefined && toPence(tx.amount) > 0) {
      const remainingPence = Math.max(0, toPence(tx.amount) - reduction);
      if (remainingPence === 0) continue;
      const refund = refundPenceByParent.get(tx.id);
      result.push({ ...tx, amount: remainingPence / 100, bankAmount: tx.amount, ...(refund && { chargedAmount: (remainingPence + refund) / 100 }) });
    } else {
      result.push(tx);
    }
  }
  return result;
};
