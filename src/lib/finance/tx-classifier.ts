/**
 * In-browser personal transaction classifier (Multinomial Naive Bayes).
 *
 * Trains locally in milliseconds on the profile's already-categorised ledger
 * rows — zero external APIs, zero network calls, zero PII leaving the browser.
 * Pure TypeScript (REHAUL_PLAN.md 7.I, 7.P).
 */

import { canonicalMerchantName, normaliseMerchant, resolveMerchant } from './merchant';
import { isUncategorisedTransaction } from './review';

export interface ClassifiableTransaction {
  id: string;
  name: string;
  merchant?: string | null;
  category?: string | null;
  amount: number;
  date: string;
  providerCategory?: string | null;
  accountType?: 'checking' | 'savings' | 'credit' | 'investment';
  userModified?: boolean;
}

export interface CategoryPrediction {
  category: string;
  /** Softmax posterior probability in [0, 1]. */
  confidence: number;
  runnerUp?: { category: string; confidence: number };
}

export interface TransactionClassifier {
  readonly totalDocs: number;
  readonly vocabSize: number;
  readonly classDocCounts: ReadonlyMap<string, number>;
  readonly classTokenTotals: ReadonlyMap<string, number>;
  readonly classTokenCounts: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Count of training examples per (canonical merchant slug -> category -> count). */
  readonly merchantCategoryCounts: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

const IGNORED_TRAINING_CATEGORIES = new Set([
  '',
  'uncategorised',
  'uncategorized',
  'general',
  'to review',
  'transfers',
  'transfer',
]);

const amountBucket = (amount: number): string => {
  const abs = Math.abs(amount);
  if (abs < 5) return 'amt:micro';
  if (abs < 20) return 'amt:small';
  if (abs < 60) return 'amt:med';
  if (abs < 200) return 'amt:large';
  return 'amt:xl';
};

/**
 * Extracts bag-of-features tokens from a transaction.
 * Merchant tokens are weighted (repeated twice) so brand identity dominates
 * over generic amount/direction buckets.
 */
export function extractTransactionFeatures(tx: ClassifiableTransaction): string[] {
  const features: string[] = [];
  const rawMerchant = (tx.merchant || tx.name || '').trim();
  const resolved = resolveMerchant(rawMerchant);
  const canonical = canonicalMerchantName(rawMerchant).toLowerCase();
  const normalised = normaliseMerchant(rawMerchant);

  if (resolved.slug) {
    features.push(`slug:${resolved.slug}`, `slug:${resolved.slug}`);
  }

  const words = normalised.split(' ').filter(w => w.length >= 2);
  for (const w of words) {
    features.push(`w:${w}`, `w:${w}`);
  }
  for (let i = 0; i < words.length - 1; i += 1) {
    features.push(`bi:${words[i]}_${words[i + 1]}`);
  }

  // Character 3-grams on the first 24 chars of canonical name catch spelling variants
  const compact = canonical.replace(/[^a-z0-9]/g, '').slice(0, 24);
  for (let i = 0; i <= compact.length - 3; i += 1) {
    features.push(`g3:${compact.slice(i, i + 3)}`);
  }

  features.push(tx.amount >= 0 ? 'dir:out' : 'dir:in');
  features.push(amountBucket(tx.amount));
  if (tx.accountType) features.push(`acc:${tx.accountType}`);
  if (tx.providerCategory) features.push(`pcat:${tx.providerCategory.toLowerCase().trim()}`);

  return features;
}

/**
 * Trains a Multinomial Naive Bayes model on all transactions carrying a real
 * category (excluding uncategorised, general, and transfers).
 */
export function trainTransactionClassifier(
  transactions: readonly ClassifiableTransaction[],
): TransactionClassifier {
  const classDocCounts = new Map<string, number>();
  const classTokenTotals = new Map<string, number>();
  const classTokenCounts = new Map<string, Map<string, number>>();
  const merchantCategoryCounts = new Map<string, Map<string, number>>();
  const vocab = new Set<string>();
  let totalDocs = 0;

  for (const tx of transactions) {
    const rawCat = tx.category?.trim() ?? '';
    if (IGNORED_TRAINING_CATEGORIES.has(rawCat.toLowerCase())) continue;

    totalDocs += 1;
    classDocCounts.set(rawCat, (classDocCounts.get(rawCat) ?? 0) + 1);

    let tokenMap = classTokenCounts.get(rawCat);
    if (!tokenMap) {
      tokenMap = new Map<string, number>();
      classTokenCounts.set(rawCat, tokenMap);
    }

    const features = extractTransactionFeatures(tx);
    let added = 0;
    for (const token of features) {
      vocab.add(token);
      tokenMap.set(token, (tokenMap.get(token) ?? 0) + 1);
      added += 1;
    }
    classTokenTotals.set(rawCat, (classTokenTotals.get(rawCat) ?? 0) + added);

    const slug = resolveMerchant((tx.merchant || tx.name || '').trim()).slug;
    if (slug) {
      let mMap = merchantCategoryCounts.get(slug);
      if (!mMap) {
        mMap = new Map<string, number>();
        merchantCategoryCounts.set(slug, mMap);
      }
      mMap.set(rawCat, (mMap.get(rawCat) ?? 0) + 1);
    }
  }

  return {
    totalDocs,
    vocabSize: vocab.size,
    classDocCounts,
    classTokenTotals,
    classTokenCounts,
    merchantCategoryCounts,
  };
}

/**
 * Predicts the most likely category and its calibrated softmax confidence.
 * Returns null when the model has fewer than 2 categories or 3 training rows.
 */
export function predictTransactionCategory(
  classifier: TransactionClassifier,
  tx: ClassifiableTransaction,
): CategoryPrediction | null {
  if (classifier.totalDocs < 3 || classifier.classDocCounts.size < 2) return null;

  const features = extractTransactionFeatures(tx);
  if (features.length === 0) return null;

  const alpha = 1;
  const denomBase = classifier.vocabSize * alpha;
  const scored: Array<{ category: string; logProb: number }> = [];

  for (const [category, docCount] of classifier.classDocCounts) {
    let logProb = Math.log(docCount / classifier.totalDocs);
    const tokenCounts = classifier.classTokenCounts.get(category);
    const tokenTotal = classifier.classTokenTotals.get(category) ?? 0;
    const denom = tokenTotal + denomBase;

    for (const token of features) {
      const count = tokenCounts?.get(token) ?? 0;
      logProb += Math.log((count + alpha) / denom);
    }
    scored.push({ category, logProb });
  }

  scored.sort((a, b) => b.logProb - a.logProb || a.category.localeCompare(b.category));
  const maxLog = scored[0]!.logProb;

  // Temperature-scaled softmax prevents extreme overconfidence from correlated n-grams.
  const temperature = 2.0;
  let sumExp = 0;
  const exps = scored.map(item => {
    const e = Math.exp((item.logProb - maxLog) / temperature);
    sumExp += e;
    return { category: item.category, exp: e };
  });

  const top = exps[0]!;
  const second = exps[1];
  const confidence = Math.round((top.exp / sumExp) * 1000) / 1000;
  return {
    category: top.category,
    confidence,
    runnerUp: second
      ? { category: second.category, confidence: Math.round((second.exp / sumExp) * 1000) / 1000 }
      : undefined,
  };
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
  if (classifier.totalDocs < 3 || classifier.classDocCounts.size < 2) {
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
