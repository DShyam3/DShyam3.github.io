/**
 * Finance Overview — Copilot + Monarch simplicity-first home screen.
 *
 * 1. Sleek 1-line Ask Your Money bar
 * 2. 3 calm KPI tiles (Safe to Spend · Spent this cycle · Net Worth)
 * 3. Quiet "Needs you" pill strip (opens Action Center drawer on click — zero wall-of-boxes clutter)
 * 4. Twin charts: Spend Pacing + 2020-Now Net Worth
 * 5. Recent Activity beside Next Payday, Upcoming Bills & Goals
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bell, Check, Lightbulb, RefreshCw, Sparkles, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MetricProgress } from '@/components/ui/metric-progress';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import { useFinanceData } from '../FinanceDataContext';
import { useFinanceTotals } from '../useFinanceTotals';
import { useSpendingLedger } from '../useSpendingLedger';
import { useFinanceAlerts } from '../useFinanceAlerts';
import { useTrueLayer } from '../useTrueLayer';
import { useMerchantLogos } from '../useMerchantLogos';
import { getBudgetItemSpent, getDueDateText, isDueThisMonth } from '../finance-defaults';
import { formatGBP } from '@/features/finance/utils/calculations';
import { formatDate } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { pathForTab, type TabKey } from '../surfaces';
import { MerchantAvatar } from '../components/MerchantAvatar';
import { AskMoneyBar } from '../components/AskMoneyBar';
import { SpendPacingCard } from '../components/SpendPacingCard';
import { HistoricalNetWorthCard } from '../components/HistoricalNetWorthCard';
import { TransactionFixesCard } from '../components/TransactionFixesCard';
import { BudgetRebalanceCard } from '../components/BudgetRebalanceCard';
import { InsightsFeedCard } from '../components/InsightsFeedCard';
import { AlertList } from '../components/AlertList';
import { paydayCountdown } from '../components/PaydaySummary';
import {
  canonicalMerchantName,
  computeSafeToSpend,
  computeSpendPacing,
  detectBudgetDrift,
  resolveMerchant,
  toISODate,
} from '@/lib/finance';

type ActionDrawerTab = 'fixes' | 'rebalance' | 'insights' | 'alerts' | null;

export default function DashboardSurface({ toggleRecurringPaid }: { toggleRecurringPaid: (id: string) => void }) {
  const {
    bankAccounts,
    budgetCategories,
    goals,
    mockTransactions,
    recurrings,
    settings,
    transactionFixes,
    dismissedSuggestions,
    fetchSupabaseData,
    hasLoaded,
    unloaded,
  } = useFinanceData();

  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const navigate = useNavigate();
  const todayIso = toISODate(new Date());
  const alerts = useFinanceAlerts(todayIso);
  const { trueLayerStatus, isSyncingTrueLayer, syncAvailableAt, syncTrueLayer } = useTrueLayer(fetchSupabaseData);
  const merchantLogos = useMerchantLogos();
  const setActiveTab = (tab: TabKey) => navigate(pathForTab(tab));

  const { breakdownRates, nextPayday, currentMonth, totalBudget, unpaidRecurrings, netWorth, totalAssets, totalDebt } = useFinanceTotals();
  const [actionDrawer, setActionDrawer] = useState<ActionDrawerTab>(null);

  const safeToSpend = useMemo(
    () => computeSafeToSpend({ accounts: bankAccounts, unpaidBillsAmount: unpaidRecurrings }),
    [bankAccounts, unpaidRecurrings],
  );

  const pacing = useMemo(
    () => computeSpendPacing({
      transactions: ledger,
      today: todayIso,
      cycleMode: 'payday',
      payDayOfMonth: settings.payDayOfMonth ?? 25,
      monthlyBudget: totalBudget > 0 ? totalBudget : 1500,
    }),
    [ledger, todayIso, settings.payDayOfMonth, totalBudget],
  );

  const rebalanceProposal = useMemo(
    () => detectBudgetDrift(budgetCategories, ledger, todayIso, dismissedSuggestions),
    [budgetCategories, ledger, todayIso, dismissedSuggestions],
  );

  const bankAccountById = useMemo(
    () => new Map(bankAccounts.map(acc => [acc.id, acc])),
    [bankAccounts],
  );

  const recentTransactions = useMemo(() => mockTransactions.slice(0, 8), [mockTransactions]);

  const upcomingUnpaidBills = useMemo(
    () => recurrings
      .filter(r => isDueThisMonth(r, currentMonth) && !r.isPaid)
      .sort((a, b) => a.dueDate - b.dueDate),
    [recurrings, currentMonth],
  );

  const paceDelta = pacing.deltaVsHistorical ?? pacing.deltaVsBudget;
  const paceTarget = pacing.deltaVsHistorical !== null ? 'usual pace' : 'budget pace';

  const hasActions = transactionFixes.length > 0 || Boolean(rebalanceProposal) || alerts.length > 0;

  return (
    <div className="space-y-6">
      {/* 1. Calm Command Bar */}
      {hasLoaded ? <AskMoneyBar /> : null}

      {/* 2. Three Calm Hero KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className="surface-card text-left rounded-2xl border border-border/40 bg-card/80 p-5 space-y-2 hover:border-border/80 transition-colors"
        >
          <div className="text-xs font-sans font-medium text-muted-foreground">Safe to spend</div>
          <div className={cn('text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight', safeToSpend.safeToSpend < 0 ? 'text-destructive' : 'text-foreground')}>
            {safeToSpend.safeToSpend < 0 ? `-${formatGBP(Math.abs(safeToSpend.safeToSpend))}` : formatGBP(safeToSpend.safeToSpend)}
          </div>
          <div className="text-xs font-sans text-muted-foreground">
            After {formatGBP(safeToSpend.liveCreditCardDebt)} cards &amp; {formatGBP(safeToSpend.unpaidBills)} bills
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('budget')}
          className="surface-card text-left rounded-2xl border border-border/40 bg-card/80 p-5 space-y-2 hover:border-border/80 transition-colors"
        >
          <div className="text-xs font-sans font-medium text-muted-foreground">Spent this cycle</div>
          <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-foreground">
            {formatGBP(pacing.actualToDate)}
          </div>
          <div className={cn('text-xs font-sans font-medium', paceDelta <= 0 ? 'text-positive' : 'text-chart-4')}>
            {formatGBP(Math.abs(paceDelta))} {paceDelta <= 0 ? 'under' : 'over'} {paceTarget}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className="surface-card text-left rounded-2xl border border-border/40 bg-card/80 p-5 space-y-2 hover:border-border/80 transition-colors"
        >
          <div className="text-xs font-sans font-medium text-muted-foreground">Net worth</div>
          <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-foreground">
            {netWorth < 0 ? `-${formatGBP(Math.abs(netWorth))}` : formatGBP(netWorth)}
          </div>
          <div className="text-xs font-sans text-muted-foreground">
            Assets {formatGBP(totalAssets)} · Debt {formatGBP(totalDebt)}
          </div>
        </button>
      </div>

      {/* 3. Quiet Action Strip (opens clean drawers instead of stacking walls of boxes) */}
      {hasLoaded && (hasActions || exclusionsUnreliable) && (
        <div className="flex flex-wrap items-center gap-2">
          {exclusionsUnreliable && (
            <span role="alert" className="text-xs font-sans text-destructive px-3 py-1 rounded-full bg-destructive/10 border border-destructive/20">
              Transfers could not load — totals may be overstated
            </span>
          )}
          {transactionFixes.length > 0 && (
            <button
              type="button"
              onClick={() => setActionDrawer('fixes')}
              className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-sans font-medium text-primary hover:bg-primary/15 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{transactionFixes.length} quick {transactionFixes.length === 1 ? 'fix' : 'fixes'}</span>
            </button>
          )}
          {rebalanceProposal && (
            <button
              type="button"
              onClick={() => setActionDrawer('rebalance')}
              className="inline-flex items-center gap-2 rounded-full border border-chart-2/40 bg-chart-2/10 px-4 py-2 text-xs font-sans font-medium text-foreground hover:bg-chart-2/15 transition-colors"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-chart-2" />
              <span>
                Rebalance budget ({rebalanceProposal.netMonthlyDelta <= 0 ? '-' : '+'}{formatGBP(Math.abs(rebalanceProposal.netMonthlyDelta))}/mo)
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActionDrawer('insights')}
            className="inline-flex items-center gap-2 rounded-full border border-border/50 bg-card/70 px-4 py-2 text-xs font-sans font-medium text-muted-foreground hover:text-foreground hover:border-border/80 transition-colors"
          >
            <Lightbulb className="h-3.5 w-3.5 text-chart-4" />
            <span>Insights</span>
          </button>
          {alerts.length > 0 && (
            <button
              type="button"
              onClick={() => setActionDrawer('alerts')}
              className="inline-flex items-center gap-2 rounded-full border border-border/50 bg-card/70 px-4 py-2 text-xs font-sans font-medium text-muted-foreground hover:text-foreground hover:border-border/80 transition-colors"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{alerts.length} {alerts.length === 1 ? 'alert' : 'alerts'}</span>
            </button>
          )}
        </div>
      )}

      {/* 4. Primary Charts Row */}
      {hasLoaded && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
          <div className="lg:col-span-7 min-w-0">
            <SpendPacingCard />
          </div>
          <div className="lg:col-span-5 min-w-0">
            <HistoricalNetWorthCard />
          </div>
        </div>
      )}

      {/* 5. Clean Activity & Right Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
        {/* Recent Activity (8 cols) */}
        <section className="lg:col-span-8 surface-card rounded-2xl border border-border/40 bg-card/80 p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-sans font-semibold text-foreground">Recent transactions</h3>
              <p className="text-xs font-sans text-muted-foreground">Latest settled activity across your accounts</p>
            </div>
            <div className="flex items-center gap-2">
              {trueLayerStatus?.connected && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={syncTrueLayer}
                  disabled={isSyncingTrueLayer || syncAvailableAt !== null}
                  className="h-8 rounded-full text-xs font-sans gap-1"
                >
                  <RefreshCw className={cn('h-3 w-3', isSyncingTrueLayer && 'animate-spin')} />
                  {isSyncingTrueLayer
                    ? 'Syncing…'
                    : syncAvailableAt !== null
                      ? <CooldownCountdown until={syncAvailableAt} />
                      : 'Sync'}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab('transactions')}
                className="h-8 rounded-full text-xs font-sans text-muted-foreground hover:text-foreground gap-1"
              >
                See all <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="divide-y divide-border/20">
            {recentTransactions.map(tx => {
              const cleanName = canonicalMerchantName(tx.merchant || tx.name);
              const account = bankAccountById.get(tx.bankAccountId || tx.accountId || '');
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => navigate(`${pathForTab('transactions')}?tx=${encodeURIComponent(tx.id)}`)}
                  className="w-full flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-xl hover:bg-muted/30 transition-colors text-left"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <MerchantAvatar
                      merchant={tx.merchant}
                      fallbackName={cleanName}
                      category={tx.category}
                      isIncome={tx.amount < 0}
                      cachedLogo={merchantLogos.get(resolveMerchant(tx.merchant || tx.name).slug)}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-sans font-medium text-foreground truncate">{cleanName}</div>
                      <div className="text-xs font-sans text-muted-foreground truncate">
                        {formatDate(tx.date)}
                        {tx.category ? ` · ${tx.category}` : ''}
                        {account ? ` · ${account.name}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className={cn('text-sm font-mono font-semibold tabular-nums shrink-0', tx.amount < 0 ? 'text-positive' : 'text-foreground')}>
                    {tx.amount < 0 ? `+${formatGBP(Math.abs(tx.amount))}` : formatGBP(tx.amount)}
                  </span>
                </button>
              );
            })}
            {recentTransactions.length === 0 && (
              <p className="text-xs font-sans text-muted-foreground text-center py-8">No transactions yet.</p>
            )}
          </div>
        </section>

        {/* Right Rail (4 cols): Next Payday, Upcoming Bills, Top Budgets, Goals */}
        <div className="lg:col-span-4 space-y-6 min-w-0">
          <section className="surface-card rounded-2xl border border-border/40 bg-card/80 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-sans font-semibold text-foreground">Next payday</h3>
              <button
                type="button"
                onClick={() => setActiveTab('tax-income')}
                className="text-xs font-sans text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              >
                Pay &amp; tax <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-xl font-bold font-mono text-foreground">
                  {nextPayday.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </div>
                <div className="text-xs font-mono text-positive font-medium tabular-nums">
                  +{formatGBP(breakdownRates.postTax.monthly)} expected
                </div>
              </div>
              <span className="rounded-full bg-muted/60 px-3 py-1 text-xs font-sans font-medium text-muted-foreground">
                {paydayCountdown(nextPayday.daysRemaining)}
              </span>
            </div>
          </section>

          <section className="surface-card rounded-2xl border border-border/40 bg-card/80 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-sans font-semibold text-foreground">Upcoming bills</h3>
              <button
                type="button"
                onClick={() => setActiveTab('recurrings')}
                className="text-xs font-sans text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              >
                Subscriptions <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
            <div className="space-y-2">
              {upcomingUnpaidBills.slice(0, 4).map(bill => (
                <div key={bill.id} className="flex items-center justify-between gap-3 py-2 border-b border-border/20 last:border-b-0">
                  <div className="min-w-0">
                    <div className="text-xs font-sans font-medium text-foreground truncate">{bill.name}</div>
                    <div className="text-xs font-mono text-muted-foreground">{getDueDateText(bill, currentMonth)}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono font-semibold tabular-nums">{formatGBP(bill.amount)}</span>
                    <button
                      type="button"
                      onClick={() => toggleRecurringPaid(bill.id)}
                      aria-label={`Mark ${bill.name} as paid`}
                      className="h-6 w-6 rounded-full border border-border/50 flex items-center justify-center text-transparent hover:text-positive hover:border-positive/50 transition-colors"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
              {upcomingUnpaidBills.length === 0 && (
                <p className="text-xs font-sans text-muted-foreground py-2">All bills covered for this cycle.</p>
              )}
            </div>
          </section>

          <section className="surface-card rounded-2xl border border-border/40 bg-card/80 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-sans font-semibold text-foreground">Top budgets</h3>
              <button
                type="button"
                onClick={() => setActiveTab('budget')}
                className="text-xs font-sans text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              >
                Budget <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
            <div className="space-y-3">
              {budgetCategories
                .map((cat, idx) => {
                  const budget = cat.budgeted !== undefined ? cat.budgeted : cat.items.reduce((s, i) => s + i.budgeted, 0);
                  const spent = cat.items.reduce((s, i) => s + getBudgetItemSpent(i, bankAccounts, recurrings), 0);
                  return { id: cat.id || `${cat.name}-${idx}`, name: cat.name, budget, spent };
                })
                .sort((a, b) => b.spent - a.spent)
                .slice(0, 3)
                .map(cat => (
                  <div key={cat.id} className="space-y-1">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="font-sans font-medium text-foreground truncate">{cat.name}</span>
                      <span className="font-mono text-muted-foreground tabular-nums shrink-0">
                        {formatGBP(cat.spent)} / {formatGBP(cat.budget)}
                      </span>
                    </div>
                    <MetricProgress
                      label={`${cat.name} spending`}
                      value={cat.spent}
                      target={cat.budget}
                      intent="budget"
                      valueText={`${formatGBP(cat.spent)} / ${formatGBP(cat.budget)}`}
                    />
                  </div>
                ))}
            </div>
          </section>

          {goals.length > 0 && (
            <section className="surface-card rounded-2xl border border-border/40 bg-card/80 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-sans font-semibold text-foreground">Goals</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('goals')}
                  className="text-xs font-sans text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                >
                  All goals <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
              <div className="space-y-3">
                {goals.slice(0, 2).map(goal => {
                  const progress = goal.targetAmount > 0 ? (goal.currentAmount / goal.targetAmount) * 100 : 0;
                  return (
                    <div key={goal.id} className="space-y-1">
                      <div className="flex justify-between gap-2 text-xs">
                        <span className="font-sans font-medium text-foreground truncate">{goal.name}</span>
                        <span className="font-mono font-semibold text-positive tabular-nums">{progress.toFixed(0)}%</span>
                      </div>
                      <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-positive rounded-full" style={{ width: `${Math.min(100, progress)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {goals.length === 0 && unloaded.includes('goals') && (
            <p className="text-xs font-sans text-muted-foreground">Goals did not load.</p>
          )}
        </div>
      </div>

      {/* Action Center Dialog (keeps Home clean until you click a pill) */}
      <Dialog open={actionDrawer !== null} onOpenChange={open => { if (!open) setActionDrawer(null); }}>
        <DialogContent className="sm:rounded-2xl border border-border/50 bg-card max-w-xl max-h-[85vh] overflow-y-auto p-6 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-sans font-semibold">
              {actionDrawer === 'fixes'
                ? 'Quick fixes'
                : actionDrawer === 'rebalance'
                  ? 'Budget rebalance'
                  : actionDrawer === 'insights'
                    ? 'Personal insights'
                    : 'Alerts'}
            </DialogTitle>
            <DialogDescription className="text-xs font-sans text-muted-foreground">
              Review and apply in one click — everything is reversible.
            </DialogDescription>
          </DialogHeader>
          {actionDrawer === 'fixes' && <TransactionFixesCard />}
          {actionDrawer === 'rebalance' && <BudgetRebalanceCard />}
          {actionDrawer === 'insights' && <InsightsFeedCard />}
          {actionDrawer === 'alerts' && <AlertList alerts={alerts} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
