/**
 * Copilot-style Budget Drift & Rebalance engine.
 *
 * Compares each budget category's rolling 3-month completed actual spend
 * against its current monthly budget target. When spending has consistently
 * shifted (>= 20% and >= £15/mo), produces a 1-click Rebalance proposal with
 * the net monthly budget delta.
 */

import { buildBudgets, type BudgetedCategory } from './budget-carry';

export interface BudgetDriftCategory extends BudgetedCategory {
  budgeted: number;
  emoji?: string;
}

export interface BudgetDriftTransaction {
  date: string;
  amount: number;
  category?: string | null;
}

export interface CategoryRebalanceSuggestion {
  categoryId: string;
  categoryName: string;
  emoji?: string;
  currentBudget: number;
  suggestedBudget: number;
  delta: number;
  threeMonthAvg: number;
  direction: 'up' | 'down';
}

export interface BudgetRebalanceProposal {
  fingerprint: string;
  suggestions: CategoryRebalanceSuggestion[];
  netMonthlyDelta: number;
}

const roundTo5 = (n: number): number => Math.max(0, Math.round(n / 5) * 5);

const previousCompletedMonths = (today: string, count: number): string[] => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return [];
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)); // 1..12
  const months: string[] = [];
  for (let offset = count; offset >= 1; offset -= 1) {
    const d = new Date(Date.UTC(year, month - 1 - offset, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return months;
};

/** The last six finished months, and the average of the newest three. Null until two of the six have spending in them. */
const recentSpend = (spentIn: (month: string) => number, today: string) => {
  const months = previousCompletedMonths(today, 6).map(spentIn);
  if (months.filter(spend => spend > 0).length < 2) return null;
  const recent = months.slice(-3);
  return { recent, average: recent.reduce((sum, v) => sum + v, 0) / 3 };
};

/** What usually goes in a month, to the nearest £5: the amount a rebalance would suggest. Null with too little to go on. */
export const usualSpend = (spentIn: (month: string) => number, today: string): number | null => {
  const spend = recentSpend(spentIn, today);
  return spend ? roundTo5(spend.average) || null : null;
};

/**
 * Evaluates the last 6 completed calendar months (using the newest 3 for drift
 * detection) and proposes a budget rebalance when >= 1 category has drifted
 * meaningfully from its target.
 */
export function detectBudgetDrift(
  categories: readonly BudgetDriftCategory[],
  transactions: readonly BudgetDriftTransaction[],
  today: string,
  dismissedFingerprints: ReadonlySet<string> = new Set(),
): BudgetRebalanceProposal | null {
  const months = previousCompletedMonths(today, 6);
  if (months.length < 6) return null;
  const { spent } = buildBudgets(categories, () => 0, transactions, today);

  const suggestions: CategoryRebalanceSuggestion[] = [];
  for (const cat of categories) {
    // Money put away is budgeted line by line.
    if (cat.budgeted <= 0 || cat.group === 'savings') continue;
    const spend = recentSpend(m => spent(cat.id, m), today);
    if (!spend) continue;

    const suggested = roundTo5(spend.average);
    const diff = suggested - cat.budgeted;
    const absDiff = Math.abs(diff);
    const pctDiff = absDiff / Math.max(cat.budgeted, 1);

    if (absDiff < 15 || pctDiff < 0.2) continue;

    // Require consistency: at least 2 of the last 3 months on the same side of the current budget
    const consistentCount = spend.recent.filter(v => (diff > 0 ? v > cat.budgeted : v < cat.budgeted)).length;
    if (consistentCount < 2) continue;

    suggestions.push({
      categoryId: cat.id,
      categoryName: cat.name,
      emoji: cat.emoji,
      currentBudget: cat.budgeted,
      suggestedBudget: suggested,
      delta: Math.round(diff * 100) / 100,
      threeMonthAvg: Math.round(spend.average * 100) / 100,
      direction: diff > 0 ? 'up' : 'down',
    });
  }

  if (suggestions.length === 0) return null;

  suggestions.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.categoryName.localeCompare(b.categoryName));
  const top = suggestions.slice(0, 4);
  const netMonthlyDelta = Math.round(top.reduce((sum, s) => sum + s.delta, 0) * 100) / 100;
  const fingerprint = `rebalance:${months[5]}:${top.map(s => `${s.categoryId}=${s.suggestedBudget}`).join(',')}`;

  if (dismissedFingerprints.has(fingerprint)) return null;

  return {
    fingerprint,
    suggestions: top,
    netMonthlyDelta,
  };
}
