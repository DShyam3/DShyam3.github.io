/** What Spending, Review lists, and the words for it. Pure: rows in, rows out. */

import type { BankAccount } from '@/lib/finance/types';
import { matchesCategoryRule, type CategoryRule } from '@/lib/finance/category-rules';
import { merchantPatternFor, unfiledMerchants, type UnfiledMerchant } from '@/lib/finance/merchant-category';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import {
  findCrossCurrencyTransferCandidates, findSingleLegTransferCandidates, findTransferCycles, findTransferPairCandidates,
  isHighConfidenceTransferPair, TRANSFER_MATCH_WINDOW_DAYS,
  type SingleLegSignal, type TransferCandidateTransaction, type TransferCycle, type TransferSignal,
} from '@/lib/finance/transfer-detection';
import type { TransactionFix } from '@/lib/finance/tx-fixes';
import type { MockTransaction } from '../../finance-types';

/* ---- No category ---- */

export interface UnfiledShop extends UnfiledMerchant {
  key: string;
  /** What the classifier made of most of its payments. */
  guess?: string;
}

export interface Unfiled {
  shops: UnfiledShop[];
  payments: number;
  /** Payments whose bank text names no shop a rule could safely match. */
  loose: number;
}

const shopKey = (pattern: string, direction: string): string => `${direction}:${pattern}`;

export function unfiledShops(
  transactions: readonly MockTransaction[],
  /** Rows answered elsewhere: own money, possible transfers and split payments. */
  answered: ReadonlySet<string>,
  guesses: ReadonlyMap<string, string>,
): Unfiled {
  const open = transactions.filter(tx => isUncategorisedTransaction(tx) && !answered.has(tx.id));
  const votes = new Map<string, Map<string, number>>();
  for (const tx of open) {
    const guess = guesses.get(tx.id);
    if (!guess) continue;
    const key = shopKey(merchantPatternFor(tx.merchant || tx.name), tx.amount > 0 ? 'spend' : 'income');
    const tally = votes.get(key) ?? new Map<string, number>();
    votes.set(key, tally.set(guess, (tally.get(guess) ?? 0) + 1));
  }
  const shops = unfiledMerchants(open, answered).map(shop => {
    const key = shopKey(shop.pattern, shop.direction);
    const [best] = [...(votes.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
    return { ...shop, key, guess: best?.[0] };
  });
  return { shops, payments: open.length, loose: open.length - shops.reduce((sum, shop) => sum + shop.count, 0) };
}

/* ---- Possible transfers ---- */

export interface PossibleTransfer {
  key: string;
  outId?: string;
  inId?: string;
  /** What left, or what arrived when only that side is tracked. */
  amount: number;
  why: string;
}

const PAIR_WORDS: Partial<Record<TransferSignal, string>> = {
  provider_says_transfer: 'bank calls it a transfer',
  name_suggests_transfer: 'name says transfer',
  savings_category: 'savings',
  card_repayment: 'card repayment',
  account_name_match: 'names the account',
};
const LEG_WORDS: Record<SingleLegSignal, string> = {
  provider_says_transfer: 'Bank calls it a transfer',
  name_suggests_transfer: 'Name says transfer',
};
const apart = (days: number): string => (days === 0 ? 'same day' : days === 1 ? 'a day apart' : `${days} days apart`);

const candidateRows = (transactions: readonly MockTransaction[], bankAccounts: readonly BankAccount[]): TransferCandidateTransaction[] => {
  const accounts = new Map(bankAccounts.map(account => [account.id, account]));
  return transactions.map(tx => {
    const accountId = tx.bankAccountId || tx.accountId || null;
    const account = accountId ? accounts.get(accountId) : undefined;
    return {
      id: tx.id, date: tx.date, name: tx.name, amount: tx.amount, accountId,
      accountType: account?.type, accountName: account?.name, accountIssuer: account?.issuer,
      category: tx.category, providerCategory: tx.providerCategory,
    };
  });
};

/**
 * Pairs first, then near-pairs a currency change could explain, then rows with
 * one side only. A row in one list is never offered again in the next, and
 * clear pairs are left out: those are linked without asking.
 */
export function possibleTransfers(
  transactions: readonly MockTransaction[],
  bankAccounts: readonly BankAccount[],
  /** Own money already, split payments, and rows the owner has ruled on. */
  answered: { pairs: ReadonlySet<string>; legs: ReadonlySet<string>; dismissed: ReadonlySet<string> },
): { rows: PossibleTransfer[]; cycles: TransferCycle[]; ids: Set<string> } {
  const candidates = candidateRows(transactions, bankAccounts);
  const pairs = findTransferPairCandidates(candidates.filter(tx => !answered.pairs.has(tx.id)), TRANSFER_MATCH_WINDOW_DAYS, answered.dismissed)
    .filter(pair => !isHighConfidenceTransferPair(pair));
  const ids = new Set(pairs.flatMap(pair => [pair.outflowId, pair.inflowId]));
  const exchanged = findCrossCurrencyTransferCandidates(candidates, new Set([...answered.pairs, ...ids]), answered.dismissed);
  for (const pair of exchanged) ids.add(pair.outflowId).add(pair.inflowId);
  const legs = findSingleLegTransferCandidates(candidates, new Set([...answered.pairs, ...answered.legs, ...ids]));
  for (const leg of legs) ids.add(leg.transactionId);
  return {
    ids,
    cycles: findTransferCycles(pairs),
    rows: [
      ...pairs.map(pair => ({
        key: `${pair.outflowId}_${pair.inflowId}`, outId: pair.outflowId, inId: pair.inflowId, amount: pair.amount,
        why: ['Same amount', apart(pair.daysApart), ...pair.signals.flatMap(signal => PAIR_WORDS[signal] ?? [])].join(', '),
      })),
      ...exchanged.map(pair => ({
        key: `${pair.outflowId}_${pair.inflowId}`, outId: pair.outflowId, inId: pair.inflowId, amount: pair.outflowAmount,
        why: `Amounts ${Math.round(pair.diffRatio * 100)}% apart, ${apart(pair.daysApart)}`,
      })),
      ...legs.map(leg => ({
        key: leg.transactionId, [leg.direction === 'out' ? 'outId' : 'inId']: leg.transactionId, amount: leg.amount,
        why: leg.signals[0] ? LEG_WORDS[leg.signals[0]] : 'Looks like a transfer',
      })),
    ],
  };
}

/* ---- Refunds and fixes ---- */

type CategoryFix = Extract<TransactionFix, { kind: 'category_fix' }>;
export type RefundFix = Extract<TransactionFix, { kind: 'refund_match' }>;

/** A guess at a payment nobody filed belongs under No category, so it is not a fix here. */
export const isFixToFiled = (fix: TransactionFix): boolean =>
  fix.kind === 'refund_match' || !isUncategorisedTransaction({ category: fix.fromCategory });

export interface Refile {
  key: string;
  shop: string;
  from: string;
  to: string;
  total: number;
  fixes: CategoryFix[];
}

/** One line for each shop filed the same wrong way. */
export function refiles(fixes: readonly TransactionFix[]): Refile[] {
  const groups = new Map<string, Refile & { pence: number }>();
  for (const fix of fixes) {
    if (fix.kind !== 'category_fix' || !isFixToFiled(fix)) continue;
    const key = [fix.merchantName, fix.fromCategory, fix.toCategory].join('\n');
    const group = groups.get(key) ?? { key, shop: fix.merchantName, from: fix.fromCategory, to: fix.toCategory, total: 0, pence: 0, fixes: [] };
    group.fixes.push(fix);
    group.pence += Math.round(Math.abs(fix.amount) * 100);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ pence, ...group }) => ({ ...group, total: pence / 100 }));
}

/* ---- Rules ---- */

/** Each rule with the payments it files: the first rule to match a payment is the one that counts. Most used first. */
export function rulesByUse(transactions: readonly MockTransaction[], rules: readonly CategoryRule[]): { rule: CategoryRule; used: number }[] {
  const used = new Map<string, number>();
  for (const tx of transactions) {
    const rule = rules.find(candidate => matchesCategoryRule(tx, candidate));
    if (rule) used.set(rule.id, (used.get(rule.id) ?? 0) + 1);
  }
  return rules
    .map(rule => ({ rule, used: used.get(rule.id) ?? 0 }))
    .sort((a, b) => b.used - a.used || a.rule.merchant_pattern.localeCompare(b.rule.merchant_pattern));
}
