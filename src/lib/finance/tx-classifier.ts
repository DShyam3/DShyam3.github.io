/**
 * In-browser personal transaction classifier.
 *
 * Learns locally from the profile's already-categorised rows -- zero external
 * APIs, zero network calls, zero PII leaving the browser (docs/finance/PLAN.md 7.I,
 * 7.P). It guesses from two kinds of evidence only:
 *
 *  1. The merchant's own history, when its rows agree.
 *  2. Words that mean the same category across several different merchants
 *     ("parking", "petrol"), counted once per merchant so one busy shop cannot
 *     teach that its town means groceries.
 *
 * With no evidence, or evidence pointing two ways, it does not guess. A Naive
 * Bayes model over every word, amount and account type was replaced: on the
 * owner's ledger it was right 18-53% of the time for merchants it had not seen,
 * because town names carried the prediction.
 */

import { NOISE_WORDS, PROCESSOR_WORDS, resolveMerchant } from './merchant';
import { merchantPatternFor, namesOtherBusiness, wordsAfterBankWording } from './merchant-category';
import { isUncategorisedTransaction } from './review';

export interface ClassifiableTransaction {
  id: string;
  name: string;
  merchant?: string | null;
  category?: string | null;
  amount: number;
  date: string;
  /** The bank feed's own label; `atm` marks cash from a machine. */
  providerCategory?: string | null;
  userModified?: boolean;
}

export interface CategoryPrediction {
  category: string;
  /** Agreement of the evidence in [0, 1], discounted when it is thin. */
  confidence: number;
}

type Counts = ReadonlyMap<string, ReadonlyMap<string, number>>;

export interface TransactionClassifier {
  readonly totalDocs: number;
  readonly categoryCount: number;
  /** Training rows per ("out:" or "in:" + the merchant's own name -> category -> count). */
  readonly merchantHistory: Counts;
  /** Distinct merchants per ("out:word" or "in:word" -> category -> count). */
  readonly wordMerchantCounts: Counts;
  /** Words ending the card text of merchants filed two or more ways: towns. */
  readonly places: ReadonlySet<string>;
}

const TRANSFER_CATEGORIES = new Set(['transfers', 'transfer']);

// Words that say nothing about what a merchant sells.
const FILLER_WORDS = new Set([
  ...NOISE_WORDS, ...PROCESSOR_WORDS,
  'new', 'com', 'www', 'card', 'payment', 'purchase', 'store', 'stores', 'shop', 'online',
  'retail', 'services', 'group', 'from', 'with', 'for',
]);
const COUNTRY_CODE = /^(gb|gbr|uk|us|usa|ie|fr|de|es|it|nl|be|ch|at|pt|in|ca|au|lu|se|dk|no|pl|cz|hu)$/;

/** Minimum share of merchants (or rows) that must agree before a guess. */
const MIN_AGREEMENT = 0.8;
// Full confidence takes two of the merchant's own rows, or a word shared by four
// merchants: a town where the owner only ever ate ("NEWTON ABBOT") can look
// like a word for food across three, so three only suggests.
const HISTORY_FULL = 3;
const WORD_FULL = 5;

const splitWords = (raw: string): { words: string[]; last?: string } => {
  const words = wordsAfterBankWording(raw).filter(w => !/\d/.test(w));
  while (words.length > 0 && COUNTRY_CODE.test(words[words.length - 1]!)) words.pop();
  const last = words.length >= 2 ? words[words.length - 1] : undefined;
  if (words.length >= 3) words.pop();
  return { words: [...new Set(words.filter(w => w.length >= 3 && !FILLER_WORDS.has(w)))], last };
};

/**
 * The words that say what a merchant is, not where: bank wording, digits,
 * country codes and filler go, and with three or more words left so does the
 * last, since card text ends with the town ("AUNTIES ANNES BASINGSTOKE GB").
 */
export const merchantWords = (raw: string): string[] => splitWords(raw).words;

const rawName = (tx: ClassifiableTransaction): string => (tx.merchant || tx.name || '').trim();
const directionOf = (tx: ClassifiableTransaction): 'out' | 'in' => (tx.amount >= 0 ? 'out' : 'in');

// The merchant itself, finer than the brand: `CLUB LLOYDS` is not `LLOYDS ULTRA`.
const identityOf = (raw: string): string => merchantPatternFor(raw) || resolveMerchant(raw).slug;

// A brand's bank, betting arm or cash machine says nothing about its shop.
const isOtherBusiness = (tx: ClassifiableTransaction): boolean =>
  tx.providerCategory?.toLowerCase() === 'atm' || namesOtherBusiness(rawName(tx)) || namesOtherBusiness(tx.name);

const bump = (counts: Map<string, Map<string, number>>, key: string, category: string) => {
  let inner = counts.get(key);
  if (!inner) counts.set(key, inner = new Map());
  inner.set(category, (inner.get(category) ?? 0) + 1);
};

export interface Consensus {
  category: string;
  count: number;
  share: number;
  total: number;
}

// Ties need no breaking: a tie is a share of at most a half, below MIN_AGREEMENT.
const leader = (counts: ReadonlyMap<string, number>): Consensus => {
  let category = '';
  let count = 0;
  let total = 0;
  for (const [name, n] of counts) {
    total += n;
    if (n > count) {
      count = n;
      category = name;
    }
  }
  return { category, count, share: total > 0 ? count / total : 0, total };
};

const confidenceOf = (share: number, support: number, full: number): number =>
  Math.round(share * Math.min(1, support / full) * 1000) / 1000;

/**
 * Learns from every transaction carrying a real category (not uncategorised,
 * not a transfer, not a brand's bank or cash machine).
 */
export function trainTransactionClassifier(
  transactions: readonly ClassifiableTransaction[],
): TransactionClassifier {
  const merchantHistory = new Map<string, Map<string, number>>();
  const wordsByMerchantCategory = new Map<string, { direction: string; category: string; words: Set<string> }>();
  const lastWordSeen = new Map<string, { merchants: Set<string>; categories: Set<string> }>();
  const categories = new Set<string>();
  let totalDocs = 0;

  for (const tx of transactions) {
    const category = tx.category?.trim() ?? '';
    if (isUncategorisedTransaction(tx) || TRANSFER_CATEGORIES.has(category.toLowerCase())) continue;
    if (isOtherBusiness(tx)) continue;
    totalDocs += 1;
    categories.add(category);

    const raw = rawName(tx);
    const direction = directionOf(tx);
    const merchant = `${direction}:${identityOf(raw)}`;
    bump(merchantHistory, merchant, category);

    // Keyed by merchant and category, so petrol rows at a supermarket teach
    // "petrol" while its shop rows teach nothing about the town.
    const { words, last } = splitWords(raw);
    const key = `${merchant}|${category}`;
    let entry = wordsByMerchantCategory.get(key);
    if (!entry) wordsByMerchantCategory.set(key, entry = { direction, category, words: new Set() });
    for (const word of words) entry.words.add(word);
    if (last) {
      let seen = lastWordSeen.get(last);
      if (!seen) lastWordSeen.set(last, seen = { merchants: new Set(), categories: new Set() });
      seen.merchants.add(merchant);
      seen.categories.add(category);
    }
  }

  // A town ends the text of merchants of every kind; "parking" ends only car
  // parks. A town also turns up mid-text ("U P S U BAR PLYMOUTH"), where it
  // would otherwise teach whatever the owner bought there.
  const places = new Set(
    [...lastWordSeen].filter(([, seen]) => seen.merchants.size >= 2 && seen.categories.size >= 2).map(([word]) => word),
  );
  const wordMerchantCounts = new Map<string, Map<string, number>>();
  for (const { direction, category, words } of wordsByMerchantCategory.values()) {
    for (const word of words) if (!places.has(word)) bump(wordMerchantCounts, `${direction}:${word}`, category);
  }

  return { totalDocs, categoryCount: categories.size, merchantHistory, wordMerchantCounts, places };
}

/**
 * How this merchant's own past rows in the same direction were filed, or null
 * when it has none or is a brand's bank or cash machine.
 */
export function merchantConsensus(
  classifier: TransactionClassifier,
  tx: ClassifiableTransaction,
): Consensus | null {
  if (isOtherBusiness(tx)) return null;
  const history = classifier.merchantHistory.get(`${directionOf(tx)}:${identityOf(rawName(tx))}`);
  return history ? leader(history) : null;
}

/**
 * The likely category and how far the evidence agrees, or null when there is
 * no evidence, it disagrees, or the model knows fewer than 2 categories.
 */
export function predictTransactionCategory(
  classifier: TransactionClassifier,
  tx: ClassifiableTransaction,
): CategoryPrediction | null {
  if (classifier.totalDocs < 3 || classifier.categoryCount < 2 || isOtherBusiness(tx)) return null;

  const history = merchantConsensus(classifier, tx);
  if (history) {
    // A merchant filed two ways is the owner's call, not a word's.
    if (history.share < MIN_AGREEMENT) return null;
    return { category: history.category, confidence: confidenceOf(history.share, history.total + 1, HISTORY_FULL) };
  }

  let best: CategoryPrediction | null = null;
  for (const word of merchantWords(rawName(tx))) {
    if (classifier.places.has(word)) continue;
    const counts = classifier.wordMerchantCounts.get(`${directionOf(tx)}:${word}`);
    if (!counts) continue;
    const { category, share, total } = leader(counts);
    if (total < 2 || share < MIN_AGREEMENT) continue;
    if (best && best.category !== category) return null;
    const confidence = confidenceOf(share, total + 1, WORD_FULL);
    if (!best || confidence > best.confidence) best = { category, confidence };
  }
  return best;
}

/**
 * Applies high-confidence ML predictions to uncategorised rows at read time.
 * Never overrides user-modified rows or rows that already carry a real category.
 */
export function applyMlCategories<T extends ClassifiableTransaction>(
  transactions: readonly T[],
  classifier: TransactionClassifier,
  minConfidence: number = 0.85,
): Array<T & { mlPredicted?: boolean; mlConfidence?: number }> {
  if (classifier.totalDocs < 3 || classifier.categoryCount < 2) {
    return transactions.map(tx => ({ ...tx }));
  }

  return transactions.map(tx => {
    if (tx.userModified === true || !isUncategorisedTransaction(tx)) {
      return { ...tx };
    }
    const prediction = predictTransactionCategory(classifier, tx);
    if (!prediction || prediction.confidence < minConfidence) {
      return { ...tx };
    }
    return {
      ...tx,
      category: prediction.category,
      mlPredicted: true,
      mlConfidence: prediction.confidence,
    };
  });
}
