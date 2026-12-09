/**
 * Copilot-style Budget Drift & Rebalance engine.
 *
 * Compares each budget category's rolling 3-month completed actual spend
 * against its current monthly budget target. When spending has consistently
 * shifted (>= 20% and >= £15/mo), produces a 1-click Rebalance proposal with
 * 6-month trend history and net monthly budget delta.
 */

export interface BudgetDriftCategory {
  id: string;
  name: string;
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
  monthlyHistory: Array<{ month: string; spend: number }>;
}

export interface BudgetRebalanceProposal {
  fingerprint: string;
  suggestions: CategoryRebalanceSuggestion[];
  netMonthlyDelta: number;
  months: string[];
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
  const recent3 = months.slice(-3);
  const monthSet = new Set(months);

  // Index spend by (lowercased category -> YYYY-MM -> total)
  const spendByCatMonth = new Map<string, Map<string, number>>();
  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    const month = tx.date.slice(0, 7);
    if (!monthSet.has(month)) continue;
    const cat = (tx.category ?? '').trim().toLowerCase();
    if (!cat) continue;
    let mMap = spendByCatMonth.get(cat);
    if (!mMap) {
      mMap = new Map<string, number>();
      spendByCatMonth.set(cat, mMap);
    }
    mMap.set(month, (mMap.get(month) ?? 0) + tx.amount);
  }

  const suggestions: CategoryRebalanceSuggestion[] = [];
  for (const cat of categories) {
    if (cat.budgeted <= 0) continue;
    const mMap = spendByCatMonth.get(cat.name.trim().toLowerCase());
    if (!mMap) continue;

    const recentSpends = recent3.map(m => Math.round((mMap.get(m) ?? 0) * 100) / 100);
    // Require spending data in at least 2 of the last 6 months so unused categories don't spam
    const activeMonths = months.filter(m => (mMap.get(m) ?? 0) > 0).length;
    if (activeMonths < 2) continue;

    const avg3 = recentSpends.reduce((sum, v) => sum + v, 0) / 3;
    const suggested = roundTo5(avg3);
    const diff = suggested - cat.budgeted;
    const absDiff = Math.abs(diff);
    const pctDiff = absDiff / Math.max(cat.budgeted, 1);

    if (absDiff < 15 || pctDiff < 0.2) continue;

    // Require consistency: at least 2 of the last 3 months on the same side of the current budget
    const consistentCount = recentSpends.filter(v => (diff > 0 ? v > cat.budgeted : v < cat.budgeted)).length;
    if (consistentCount < 2) continue;

    suggestions.push({
      categoryId: cat.id,
      categoryName: cat.name,
      emoji: cat.emoji,
      currentBudget: cat.budgeted,
      suggestedBudget: suggested,
      delta: Math.round(diff * 100) / 100,
      threeMonthAvg: Math.round(avg3 * 100) / 100,
      direction: diff > 0 ? 'up' : 'down',
      monthlyHistory: months.map(m => ({ month: m, spend: Math.round((mMap.get(m) ?? 0) * 100) / 100 })),
    });
  }

  if (suggestions.length === 0) return null;

  suggestions.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.categoryName.localeCompare(b.categoryName));
  const top = suggestions.slice(0, 4);
  const netMonthlyDelta = Math.round(top.reduce((sum, s) => sum + s.delta, 0) * 100) / 100;
  const fingerprint = `rebalance:${recent3[2]}:${top.map(s => `${s.categoryId}=${s.suggestedBudget}`).join(',')}`;

  if (dismissedFingerprints.has(fingerprint)) return null;

  return {
    fingerprint,
    suggestions: top,
    netMonthlyDelta,
    months,
  };
}
