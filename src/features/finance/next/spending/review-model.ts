/** What Spending, Review lists, and the words for it. Pure: rows in, rows out. */

import type { BankAccount } from '@/lib/finance/types';
import { isCashbackTransaction } from '@/lib/finance/cashback';
import { matchesCategoryRule, type CategoryRule } from '@/lib/finance/category-rules';
import { bankWording, canonicalMerchantName } from '@/lib/finance/merchant';
import { merchantPatternFor, unfiledMerchants, wordsAfterBankWording, type UnfiledMerchant } from '@/lib/finance/merchant-category';
import { logoKey, payeeMark, type PayeeMark } from '@/lib/finance/payee-mark';
import { parsePayee } from '@/lib/finance/people';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import {
  findCrossCurrencyTransferCandidates, findSingleLegTransferCandidates, findTransferCycles, findTransferPairCandidates,
  isHighConfidenceTransferPair, TRANSFER_MATCH_WINDOW_DAYS,
  type SingleLegSignal, type TransferCandidateTransaction, type TransferCycle, type TransferSignal,
} from '@/lib/finance/transfer-detection';
import type { TransactionFix } from '@/lib/finance/tx-fixes';
import type { MockTransaction } from '../../finance-types';
import { CASHBACK, FRIENDS, OWN_MONEY, type CategoryOption } from './categories';

/* ---- No category ---- */

export interface UnfiledShop extends UnfiledMerchant {
  key: string;
  /** What the classifier made of most of its payments, or Friends for a person. */
  guess?: string;
  /** Its payments still to file. */
  ids: string[];
  /** Money going to a card company from an account that is not a card. */
  paysCard: boolean;
}

export interface Unfiled {
  shops: UnfiledShop[];
  payments: number;
  /** Payments whose bank text names no shop a rule could safely match. */
  loose: number;
}

/** Not what a card company charges for: a fee or interest is spending. */
const CARD_COMPANY = /^(?!.*\b(?:fees?|interest|charges?)\b).*\b(?:barclaycard|american\s+express|amex|mbna|capital\s+one|vanquis|credit\s+card)\b/i;

const shopKey = (pattern: string, direction: string): string => `${direction}:${pattern}`;

export function unfiledShops(
  transactions: readonly MockTransaction[],
  /** Rows answered elsewhere: own money, possible transfers and split payments. */
  answered: ReadonlySet<string>,
  guesses: ReadonlyMap<string, string>,
  /** Card accounts: money leaving one is a purchase, not a repayment. */
  cards: ReadonlySet<string> = new Set(),
): Unfiled {
  const open = transactions.filter(tx => isUncategorisedTransaction(tx) && !answered.has(tx.id));
  const votes = new Map<string, Map<string, number>>();
  const payments = new Map<string, MockTransaction[]>();
  for (const tx of open) {
    const key = shopKey(merchantPatternFor(tx.merchant || tx.name), tx.amount > 0 ? 'spend' : 'income');
    payments.set(key, [...(payments.get(key) ?? []), tx]);
    const guess = guesses.get(tx.id);
    if (!guess) continue;
    const tally = votes.get(key) ?? new Map<string, number>();
    votes.set(key, tally.set(guess, (tally.get(guess) ?? 0) + 1));
  }
  const onCard = (tx: MockTransaction) => cards.has(tx.bankAccountId || tx.accountId || '');
  const shops = unfiledMerchants(open, answered).map(shop => {
    const key = shopKey(shop.pattern, shop.direction);
    const [best] = [...(votes.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
    const rows = payments.get(key) ?? [];
    const cashbackGuess = shop.direction === 'income' && rows.length > 0 && rows.every(tx => isCashbackTransaction(tx)) ? CASHBACK : undefined;
    return {
      ...shop,
      key,
      guess: best?.[0] ?? cashbackGuess ?? (rows.length > 0 && rows.every(tx => parsePayee(tx, onCard(tx))) ? FRIENDS : undefined),
      ids: rows.map(tx => tx.id),
      paysCard: shop.direction === 'spend' && rows.every(tx => !onCard(tx) && CARD_COMPANY.test(tx.merchant || tx.name)),
    };
  });
  return { shops, payments: open.length, loose: open.length - shops.reduce((sum, shop) => sum + shop.count, 0) };
}

/** What a shop's payments can be filed as: a category, or the owner's own money, which is neither spending nor income. */
export const choicesFor = (shop: UnfiledShop, categories: readonly CategoryOption[]): CategoryOption[] => [
  ...categories,
  { name: OWN_MONEY, label: shop.paysCard ? 'Paying my credit card' : 'My own money', group: shop.direction === 'spend' ? 'not spending' : 'not income' },
];

/** What to put first in that list. */
export const likeOf = (shop: UnfiledShop) => ({ text: shop.example, moneyIn: shop.direction === 'income', guess: shop.paysCard ? OWN_MONEY : shop.guess });

/* ---- No logo ---- */

export interface ShopWithoutLogo {
  /** Where its logo would be saved (`logoKey`). */
  key: string;
  /** As much of the name as its payments agree on, so `Harris Barbers Leeds` where every one says so. */
  label: string;
  count: number;
}

/** A person, who has no logo: a name the money went to or came from, or one with a title. */
const PERSON = /^(?:(?:bill\s+)?payment\s+|transfer\s+|sent\s+|fpi\s+|fpo\s+)?(?:to|from)\s|^(?:fpi|fpo|mr|mrs|ms|miss|dr)\s/i;

const capitalised = (words: readonly string[]): string => words.map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

/** The shops that show initials, most used first. */
export function shopsWithoutLogo(
  transactions: readonly MockTransaction[],
  ownMoney: ReadonlySet<string>,
  hasLogo: (mark: PayeeMark, key: string) => boolean,
): ShopWithoutLogo[] {
  const shops = new Map<string, { key: string; brand?: string; words: string[]; count: number }>();
  for (const tx of transactions) {
    const raw = (tx.merchant || tx.name).trim();
    if (ownMoney.has(tx.id) || PERSON.test(raw)) continue;
    const mark = payeeMark(raw);
    const key = logoKey(mark);
    const words = wordsAfterBankWording(raw);
    const seen = shops.get(key);
    if (seen) {
      seen.count += 1;
      const differs = seen.words.findIndex((word, i) => word !== words[i]);
      if (differs >= 0) seen.words.length = differs;
    } else if (key && !hasLogo(mark, key)) shops.set(key, { key, brand: mark.kind === 'brand' ? mark.label : undefined, words, count: 1 });
  }
  return [...shops.values()].map(({ key, brand, words, count }) => {
    const own = shopOfKey(key);
    // A reference in front of the name leaves the shared words without it.
    const shared = capitalised(words);
    return { key, label: brand ?? (shared.startsWith(own) ? shared : own), count };
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** A `logoKey` as a name. A shop's is only capitalised: the pub Three Greyhounds is not the phone network. */
export const shopOfKey = (key: string): string =>
  key.startsWith('shop:') ? capitalised(key.slice(5).split('-')) : canonicalMerchantName(key);

/** A request any AI agent can act on. Names only: no amounts, dates or accounts. */
export const logoPrompt = (shops: readonly ShopWithoutLogo[]): string => `Find the official logo for each UK shop or company below.

For each one:
- Prefer the square app icon or social media picture. Otherwise use the logo from its official website.
- Give me a PNG, JPEG or WebP file, not SVG. At least 256 x 256 pixels, square, with the whole logo showing on a plain background.
- Attach the file, or give a link that opens the picture itself, and the official page it came from.
- Name the file after the shop, exactly as I wrote it.

The names come from bank statements, so some are cut short, misspelt or followed by a town. Work out the real company first and tell me who you think it is. If you are not sure, or it is a person or has no logo, say so and skip it. Do not guess, and do not draw or generate a logo.

${shops.map(shop => `- ${shop.label}`).join('\n')}
`;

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
      id: tx.id, date: tx.date, name: bankWording(tx), amount: tx.amount, accountId,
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

/* ---- What Today asks ---- */

/** Days back Today asks about. Bank history can go back years; sorting that is Review's job. */
export const ASK_DAYS = 14;

/** The transfers and shops with a payment on or after `since`, and how many questions are left for Review. */
export function recentQuestions(
  rows: readonly PossibleTransfer[],
  shops: readonly UnfiledShop[],
  transactions: readonly Pick<MockTransaction, 'id' | 'date'>[],
  since: string,
): { rows: PossibleTransfer[]; shops: UnfiledShop[]; older: number } {
  const recent = new Set(transactions.filter(tx => tx.date >= since).map(tx => tx.id));
  const asked = {
    rows: rows.filter(row => [row.outId, row.inId].some(id => id !== undefined && recent.has(id))),
    shops: shops.filter(shop => shop.latest >= since),
  };
  return { ...asked, older: rows.length + shops.length - asked.rows.length - asked.shops.length };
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
