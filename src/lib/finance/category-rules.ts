/**
 * Pure domain logic for category rules.
 *
 * Rules over rows (docs/finance/HISTORY.md 7.P, 7.I):
 * - No model output in arithmetic or categorization paths.
 * - Rules are applied at read time; user-modified transactions are never overridden.
 * - First matching rule wins.
 */

import { normaliseMerchant } from './merchant';
import { isUncategorisedTransaction } from './review';

// Bank text repeats heavily and the clean-up is several regex passes, run per
// field, per row, per rule: cached so a load with rules stays fast.
const cachedBy = (clean: (text: string) => string) => {
  const cache = new Map<string, string>();
  return (text: string): string => {
    let out = cache.get(text);
    if (out === undefined) {
      out = clean(text);
      cache.set(text, out);
    }
    return out;
  };
};
const cleaned = cachedBy(normaliseMerchant);
const spacedClean = cachedBy(text => ` ${normaliseMerchant(text)} `);
const lowered = cachedBy(text => normalizeMerchantPattern(text));

export interface CategoryRule {
  id: string;
  profile_id?: string;
  merchant_pattern: string; // pattern or name to match
  category: string;
  rename_to?: string | null; // optional clean display name override
  account_id?: string | null; // optional account scope
  min_amount?: number | null; // optional absolute GBP lower bound (inclusive)
  max_amount?: number | null; // optional absolute GBP upper bound (inclusive)
  direction?: 'spend' | 'income' | null; // optional direction filter
  created_at?: string;
  updated_at?: string;
}

export interface RuleImpactResult {
  matchingCount: number;
  unmodifiedCount: number; // rows whose category was not explicitly user-modified
  affectedTransactions: Array<{
    id: string;
    originalName: string;
    newName?: string;
    originalCategory?: string;
    newCategory: string;
  }>;
}

/**
 * Normalizes a merchant pattern or transaction name:
 * lowercases, trims outer whitespace, and collapses inner whitespace runs.
 */
export function normalizeMerchantPattern(pattern: string): string {
  if (!pattern) return '';
  return pattern.toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Determines whether a transaction matches a category rule.
 *
 * Matches if the normalized rule pattern is a substring or exact match
 * of the normalized merchant_name, name, or description.
 * Empty or whitespace-only patterns never match.
 */
export function matchesCategoryRule(
  tx: {
    name?: string | null;
    description?: string | null;
    merchant_name?: string | null;
    merchant?: string | null;
    amount?: number;
    accountId?: string | null;
    bankAccountId?: string | null;
  },
  rule: Pick<CategoryRule, 'merchant_pattern' | 'account_id' | 'min_amount' | 'max_amount' | 'direction'> | CategoryRule,
): boolean {
  if (!tx || !rule) return false;

  const pattern = normalizeMerchantPattern(rule.merchant_pattern);
  if (!pattern) return false;

  if (rule.account_id) {
    const txAccount = tx.bankAccountId || tx.accountId || null;
    if (txAccount !== rule.account_id) return false;
  }

  if (typeof tx.amount === 'number' && Number.isFinite(tx.amount)) {
    if (rule.direction === 'spend' && tx.amount <= 0) return false;
    if (rule.direction === 'income' && tx.amount >= 0) return false;
    const absAmount = Math.abs(tx.amount);
    if (typeof rule.min_amount === 'number' && Number.isFinite(rule.min_amount) && absAmount < rule.min_amount) {
      return false;
    }
    if (typeof rule.max_amount === 'number' && Number.isFinite(rule.max_amount) && absAmount > rule.max_amount) {
      return false;
    }
  }

  // A pattern already in the merchant clean-up's form (the merchant dialog
  // saves those) is also compared as whole words of the cleaned text, so
  // `subway lee` finds `SUBWAY 44424-0 LEE`. A hand-written `amazon.co.uk`
  // keeps its literal match only: cleaning it to `amazon` would widen it.
  const cleanedPattern = cleaned(rule.merchant_pattern);
  const words = cleanedPattern === pattern && cleanedPattern ? ` ${cleanedPattern} ` : '';
  const candidates = [tx.merchant, tx.merchant_name, tx.name, tx.description];
  for (const field of candidates) {
    if (field && typeof field === 'string') {
      const normalizedField = lowered(field);
      if (normalizedField.includes(pattern)) {
        return true;
      }
      if (words && spacedClean(field).includes(words)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * A category a person chose, which no rule overrides: one edited, or one
 * reviewed with a real category. A row reviewed while it still read
 * `Uncategorised` (or an old `Wants` bucket) was never filed, so a rule may.
 */
const isHandFiled = (tx: {
  category?: string | null;
  /** The stored category, when the shown one was chosen at read time. */
  storedCategory?: string;
  user_modified?: boolean;
  userModified?: boolean;
  isReviewed?: boolean;
  is_reviewed?: boolean;
}): boolean =>
  tx.user_modified === true ||
  tx.userModified === true ||
  ((tx.isReviewed === true || tx.is_reviewed === true)
    && !isUncategorisedTransaction({ category: tx.storedCategory ?? tx.category }));

/**
 * Pure mapping function applying category rules to transactions at read time.
 *
 * Rules:
 * - If `tx.user_modified === true` or `tx.userModified === true`: preserve `tx.category` and `tx.name`
 *   (a rule never overrides hand-assigned categories).
 * - First matching rule wins: set `category = rule.category`, and if `rule.rename_to` is non-empty, set `name = rule.rename_to`.
 * - If no rule matches, keep original `tx.category` and `tx.name`.
 */
export function applyCategoryRules<
  T extends {
    id: string;
    name: string;
    category?: string | null;
    user_modified?: boolean;
    userModified?: boolean;
    isReviewed?: boolean;
    is_reviewed?: boolean;
    merchant_name?: string | null;
    merchant?: string | null;
    description?: string | null;
  },
>(transactions: T[], rules: CategoryRule[]): T[] {
  if (!transactions) return [];
  if (!rules || rules.length === 0) {
    return transactions.map(tx => ({ ...tx }));
  }

  return transactions.map(tx => {
    if (isHandFiled(tx)) {
      return { ...tx };
    }

    for (const rule of rules) {
      if (matchesCategoryRule(tx, rule)) {
        const rename = rule.rename_to?.trim();
        return {
          ...tx,
          category: rule.category,
          name: rename && rename.length > 0 ? rename : tx.name,
        };
      }
    }

    return { ...tx };
  });
}

/**
 * Determines the impact of creating or updating a category rule:
 * - `matchingCount`: how many transactions match the merchant pattern.
 * - `unmodifiedCount`: how many matching rows have not been explicitly user-modified.
 * - `affectedTransactions`: list of eligible rows with their original and new values.
 */
export function calculateRuleImpact<
  T extends {
    id: string;
    name: string;
    category?: string | null;
    user_modified?: boolean;
    userModified?: boolean;
    isReviewed?: boolean;
    is_reviewed?: boolean;
    merchant_name?: string | null;
    merchant?: string | null;
    description?: string | null;
  },
>(
  transactions: T[],
  rule: Omit<CategoryRule, 'id'> | CategoryRule,
): RuleImpactResult {
  if (!transactions || transactions.length === 0) {
    return {
      matchingCount: 0,
      unmodifiedCount: 0,
      affectedTransactions: [],
    };
  }

  const matchingTransactions = transactions.filter(tx => matchesCategoryRule(tx, rule));
  const matchingCount = matchingTransactions.length;

  const unmodified = matchingTransactions.filter(tx => !isHandFiled(tx));
  const unmodifiedCount = unmodified.length;

  const rename = rule.rename_to?.trim();
  const affectedTransactions = unmodified.map(tx => {
    const item: RuleImpactResult['affectedTransactions'][number] = {
      id: tx.id,
      originalName: tx.name,
      newCategory: rule.category,
    };

    if (rename && rename.length > 0) {
      item.newName = rename;
    }

    if (tx.category !== undefined && tx.category !== null && tx.category.trim().length > 0) {
      item.originalCategory = tx.category;
    }

    return item;
  });

  return {
    matchingCount,
    unmodifiedCount,
    affectedTransactions,
  };
}
