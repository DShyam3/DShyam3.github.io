import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP } from '../utils/calculations';
import { toISODate } from '@/lib/finance/dates';
import { detectBudgetDrift } from '@/lib/finance/budget-drift';
import { cn } from '@/lib/utils';

const shortMonth = (ym: string): string => {
  const m = Number(ym.slice(5, 7));
  return ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][m - 1] ?? ym;
};

/**
 * Copilot-style "Spots trends, suggests fixes" Budget Rebalance card.
 * Shows a 6-month trend chart for shifted categories + 1-click Rebalance.
 */
export function BudgetRebalanceCard() {
  const {
    budgetCategories,
    setBudgetCategories,
    saveDataToSupabase,
    categoryLedger,
    dismissedSuggestions,
    hiddenSuggestionsFailed,
    dismissSuggestion,
  } = useFinanceData();
  const [busy, setBusy] = useState(false);

  const today = toISODate(new Date());
  const proposal = useMemo(
    () => detectBudgetDrift(budgetCategories, categoryLedger, today, dismissedSuggestions),
    [budgetCategories, categoryLedger, today, dismissedSuggestions],
  );

  const chartData = useMemo(() => {
    if (!proposal) return [];
    const primary = proposal.suggestions[0];
    const secondary = proposal.suggestions[1];
    return proposal.months.map((month, idx) => ({
      label: shortMonth(month),
      first: primary?.monthlyHistory[idx]?.spend ?? 0,
      second: secondary?.monthlyHistory[idx]?.spend ?? 0,
    }));
  }, [proposal]);

  if (!proposal || hiddenSuggestionsFailed) return null;

  const primary = proposal.suggestions[0]!;
  const secondary = proposal.suggestions[1];

  const handleRebalance = async () => {
    setBusy(true);
    try {
      const updates = new Map(proposal.suggestions.map(s => [s.categoryId, s.suggestedBudget]));
      const next = budgetCategories.map(cat => {
        const nextBudget = updates.get(cat.id);
        return nextBudget !== undefined ? { ...cat, budgeted: nextBudget } : cat;
      });
      setBudgetCategories(next);
      await saveDataToSupabase('budget', next);
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = async () => {
    setBusy(true);
    try {
      await dismissSuggestion(proposal.fingerprint);
    } finally {
      setBusy(false);
    }
  };

  const deltaCopy = proposal.netMonthlyDelta < 0
    ? `Your total budget will decrease by ${formatGBP(Math.abs(proposal.netMonthlyDelta))}/mo.`
    : proposal.netMonthlyDelta > 0
      ? `Your total budget will increase by ${formatGBP(proposal.netMonthlyDelta)}/mo.`
      : 'Your total monthly budget stays neutral.';

  return (
    <section
      aria-label="Budget suggestions"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-4"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm font-semibold font-sans text-primary">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>Budget suggestions</span>
        </div>
        <p className="text-xs text-muted-foreground font-sans">
          Recent 3-month spending shifted. {deltaCopy}
        </p>
      </div>

      {chartData.length > 0 && (
        <div className="rounded-xl border border-border/35 bg-background/45 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-xs font-sans text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-chart-4" />
              {primary.categoryName}
            </span>
            {secondary && (
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-chart-2" />
                {secondary.categoryName}
              </span>
            )}
          </div>
          <div className="h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={44} tickFormatter={v => `£${v}`} />
                <RechartsTooltip formatter={(v: number) => formatGBP(v)} />
                <Bar dataKey="first" name={primary.categoryName} fill="hsl(var(--chart-4))" radius={[4, 4, 0, 0]} />
                {secondary && (
                  <Bar dataKey="second" name={secondary.categoryName} fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {proposal.suggestions.map(item => (
          <div
            key={item.categoryId}
            className="flex items-center justify-between gap-3 rounded-lg border border-border/30 bg-background/40 px-3 py-2 text-xs font-mono"
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.emoji && <span>{item.emoji}</span>}
              <span className="font-semibold text-foreground truncate">{item.categoryName}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              <span className="text-muted-foreground">{formatGBP(item.currentBudget)}</span>
              <span className="text-muted-foreground">→</span>
              <span className="font-bold text-foreground">{formatGBP(item.suggestedBudget)}</span>
              {item.direction === 'down' ? (
                <ArrowDownRight className={cn('h-3.5 w-3.5 text-positive')} />
              ) : (
                <ArrowUpRight className={cn('h-3.5 w-3.5 text-chart-4')} />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void handleDismiss()}
          className="h-9 rounded-full text-xs font-mono text-muted-foreground"
        >
          Dismiss
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => void handleRebalance()}
          className="h-9 rounded-full text-xs font-mono bg-primary text-primary-foreground hover:bg-primary/90"
        >
          Rebalance
        </Button>
      </div>
    </section>
  );
}
