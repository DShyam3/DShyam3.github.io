import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { detectBudgetDrift } from '@/lib/finance/budget-drift';
import { toISODate } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../FinanceDataContext';
import { FOCUS } from '../next/links/pieces';
import { CARD } from '../next/ui';
import { formatGBP, getCategoryDefaultEmoji } from '../utils/calculations';

/** Budgets that no longer fit what goes, with the amounts that would. Folded on a phone, where it stands above the list. */
export function BudgetRebalanceCard({ onGone }: {
  /** The card has gone, and what was pressed with it. */
  onGone: () => void;
}) {
  const {
    budgetCategories,
    setBudgetCategories,
    datedBudget,
    saveDataToSupabase,
    categoryLedger,
    dismissedSuggestions,
    hiddenSuggestionsFailed,
    dismissSuggestion,
  } = useFinanceData();
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 1160px)').matches);
  const [busy, setBusy] = useState(false);

  const today = toISODate(new Date());
  const proposal = useMemo(
    () => detectBudgetDrift(budgetCategories, categoryLedger, today, dismissedSuggestions),
    [budgetCategories, categoryLedger, today, dismissedSuggestions],
  );
  if (!proposal || hiddenSuggestionsFailed) return null;
  const { suggestions, netMonthlyDelta, fingerprint } = proposal;

  const run = async (work: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    try { if (await work()) onGone(); } finally { setBusy(false); }
  };
  const rebalance = async () => {
    const amounts = new Map(suggestions.map(s => [s.categoryId, s.suggestedBudget]));
    const next = datedBudget(budgetCategories.map(c => (amounts.has(c.id) ? { ...c, budgeted: amounts.get(c.id)! } : c)));
    setBudgetCategories(next);
    const saved = await saveDataToSupabase('budget', next);
    if (!saved) setBudgetCategories(now => (now === next ? budgetCategories : now));
    return saved;
  };

  return (
    <section aria-label="Rebalance" className={cn(CARD, 'min-w-0 p-4 sm:p-6')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn('-my-2 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl text-left', FOCUS)}>
        <span className="min-w-0">
          <span className="block text-base font-bold">Rebalance {suggestions.length === 1 ? 'a budget' : `${suggestions.length} budgets`}</span>
          <span className="block truncate text-xs text-muted-foreground">{suggestions.map(s => s.categoryName).join(', ')}</span>
        </span>
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-4 flex flex-col gap-4">
          <ul className="flex flex-col gap-2 text-sm">
            {suggestions.map(s => (
              <li key={s.categoryId} className="flex flex-wrap items-baseline gap-x-3">
                <span aria-hidden="true" className="w-6 text-center">{s.emoji || getCategoryDefaultEmoji(s.categoryName)}</span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s.categoryName}</span>
                <span className="ml-auto inline-flex items-center gap-2 whitespace-nowrap tabular-nums">
                  <span className="text-muted-foreground">{formatGBP(s.currentBudget)}</span>
                  <ArrowRight aria-label="to" className="size-4 text-muted-foreground" />
                  <b>{formatGBP(s.suggestedBudget)}</b>
                </span>
              </li>
            ))}
          </ul>
          {netMonthlyDelta !== 0 && <p className="text-xs tabular-nums text-muted-foreground">{formatGBP(Math.abs(netMonthlyDelta))} {netMonthlyDelta > 0 ? 'more' : 'less'} a month in all</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 aria-disabled:opacity-50" aria-disabled={busy} onClick={() => void run(() => dismissSuggestion(fingerprint))}>Not now</Button>
            <Button type="button" className="h-11 flex-1 aria-disabled:opacity-50" aria-disabled={busy} onClick={() => void run(rebalance)}>Rebalance</Button>
          </div>
        </div>
      )}
    </section>
  );
}
