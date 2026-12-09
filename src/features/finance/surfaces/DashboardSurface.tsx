/**
 * Dashboard — the Finance Home cockpit (Monarch + Copilot bento layout).
 *
 * Hierarchy:
 *  1. Ask Your Money bar (Treasury.sh-style instant deterministic Q&A)
 *  2. Primary Bento Row: Copilot Spend Pacing & Safe-to-Spend (7 cols) +
 *     Monarch/Kubera 2020-now Historical Net Worth & UK Tax Wrappers (5 cols)
 *  3. Proactive Action Row: Transaction fixes, Budget Rebalance, Insights
 *     (collapses to zero height when empty)
 *  4. Lower Workspace Row: Recent Transactions + Top Spending Categories (8 cols)
 *     beside Next Payday, What Changed, Alerts, Upcoming Bills, and Goals (4 cols)
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MetricProgress } from '@/components/ui/metric-progress';
import { useFinanceData } from '../FinanceDataContext';
import { getBudgetItemSpent, getDueDateText, isDueThisMonth } from '../finance-defaults';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatGBP } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import { ArrowUpRight, Check, CheckCircle2, RefreshCw } from 'lucide-react';
import { useFinanceTotals } from '../useFinanceTotals';
import { AlertList } from '../components/AlertList';
import { TransactionFixesCard } from '../components/TransactionFixesCard';
import { BudgetRebalanceCard } from '../components/BudgetRebalanceCard';
import { InsightsFeedCard } from '../components/InsightsFeedCard';
import { AskMoneyBar } from '../components/AskMoneyBar';
import { SpendPacingCard } from '../components/SpendPacingCard';
import { HistoricalNetWorthCard } from '../components/HistoricalNetWorthCard';
import { WhatChangedCard } from '../components/WhatChangedCard';
import { useSpendingLedger } from '../useSpendingLedger';
import { useFinanceAlerts } from '../useFinanceAlerts';
import { useTrueLayer } from '../useTrueLayer';
import { useMerchantLogos } from '../useMerchantLogos';
import { MerchantAvatar } from '../components/MerchantAvatar';
import { pathForTab, type TabKey } from '../surfaces';
import { deriveFinanceChangeSummary, isUncategorisedTransaction, resolveMerchant, toISODate } from '@/lib/finance';
import { paydayCountdown } from '../components/PaydaySummary';

const DASHBOARD_TX_PAGE = 12;

export default function DashboardSurface({ toggleRecurringPaid }: { toggleRecurringPaid: (id: string) => void }) {
  const {
    bankAccounts,
    budgetCategories,
    goals,
    mockTransactions,
    recurrings,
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

  const { breakdownRates, nextPayday, currentMonth } = useFinanceTotals();

  const [selectedAccountFilter, setSelectedAccountFilter] = useState<string>('all');
  const [showUncategorisedOnly, setShowUncategorisedOnly] = useState(false);
  const [visibleTxLimit, setVisibleTxLimit] = useState(DASHBOARD_TX_PAGE);

  const bankAccountById = useMemo(
    () => new Map(bankAccounts.map(acc => [acc.id, acc])),
    [bankAccounts],
  );

  const { displayedTransactions, uncategorisedCount } = useMemo(() => {
    const inAccount = selectedAccountFilter === 'all'
      ? mockTransactions
      : mockTransactions.filter(tx =>
        tx.bankAccountId === selectedAccountFilter || tx.accountId === selectedAccountFilter,
      );
    const uncategorised = inAccount.filter(isUncategorisedTransaction);
    return {
      displayedTransactions: showUncategorisedOnly ? uncategorised : inAccount,
      uncategorisedCount: uncategorised.length,
    };
  }, [mockTransactions, selectedAccountFilter, showUncategorisedOnly]);

  const visibleTransactions = useMemo(
    () => displayedTransactions.slice(0, visibleTxLimit),
    [displayedTransactions, visibleTxLimit],
  );

  const openTransactions = (txId?: string) => {
    const params = new URLSearchParams();
    if (txId) {
      params.set('tx', txId);
    } else {
      if (showUncategorisedOnly) params.set('status', 'uncategorised');
      if (selectedAccountFilter !== 'all') params.set('account', selectedAccountFilter);
    }
    const query = params.toString();
    navigate(query ? `${pathForTab('transactions')}?${query}` : pathForTab('transactions'));
  };

  const changeSummary = useMemo(
    () => deriveFinanceChangeSummary(ledger, todayIso),
    [ledger, todayIso],
  );

  const upcomingUnpaidBills = useMemo(
    () => recurrings
      .filter(r => isDueThisMonth(r, currentMonth) && !r.isPaid)
      .sort((a, b) => a.dueDate - b.dueDate),
    [recurrings, currentMonth],
  );

  return (
    <div className="space-y-6">
      {/* 1. Command Bar */}
      {hasLoaded ? <AskMoneyBar /> : null}

      {/* 2. Primary Bento Cockpit: Copilot Spend Pacing + 2020-Now Net Worth */}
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

      {/* 3. Proactive Action & Intelligence Strip (collapses when empty) */}
      {hasLoaded && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 min-w-0 empty:hidden">
          <TransactionFixesCard />
          <BudgetRebalanceCard />
          <InsightsFeedCard />
        </div>
      )}

      {/* 4. Lower Workspace Row */}
      <div className="ultrawide-finance-home">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
          {/* Left Column (8 cols): Recent Activity & Top Categories */}
          <div className="lg:col-span-8 space-y-6 min-w-0">
            <Card className="rounded-2xl border border-border/40 bg-card/70 p-5 hover:border-border/80 transition-colors">
              <CardHeader className="p-0 pb-4 border-b border-border/30 flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
                <div>
                  <CardTitle className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    <button
                      type="button"
                      onClick={() => openTransactions()}
                      className="hover:text-primary transition-colors flex items-center gap-1 text-left font-mono"
                    >
                      Recent Activity <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground font-mono mt-1">
                    Settled bank &amp; card activity across all accounts
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {bankAccounts.length > 0 && (
                    <Select
                      value={selectedAccountFilter}
                      onValueChange={(value) => {
                        setSelectedAccountFilter(value);
                        setVisibleTxLimit(DASHBOARD_TX_PAGE);
                      }}
                    >
                      <SelectTrigger className="w-auto min-w-[140px] max-w-[220px] text-xs font-mono h-8 rounded-lg border-border/40 bg-muted/20">
                        <SelectValue placeholder="All Accounts" />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border-border/40 font-mono">
                        <SelectItem value="all" className="text-xs">All Accounts</SelectItem>
                        {bankAccounts.map(acc => (
                          <SelectItem key={acc.id} value={acc.id} className="text-xs">
                            {acc.emoji} {acc.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {trueLayerStatus?.connected && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={syncTrueLayer}
                      disabled={isSyncingTrueLayer || syncAvailableAt !== null}
                      className="text-xs rounded-lg hover:bg-muted font-mono h-8 text-primary border-border/40 gap-1"
                    >
                      <RefreshCw className={cn('h-3 w-3', isSyncingTrueLayer && 'animate-spin')} />
                      {isSyncingTrueLayer
                        ? 'Syncing...'
                        : syncAvailableAt !== null
                          ? <CooldownCountdown until={syncAvailableAt} />
                          : ((trueLayerStatus?.connections?.length ?? 0) > 1 ? `Sync Banks (${trueLayerStatus!.connections!.length})` : 'Sync Bank')}
                    </Button>
                  )}

                  {uncategorisedCount > 0 && (
                    <Button
                      variant={showUncategorisedOnly ? 'default' : 'ghost'}
                      size="sm"
                      onClick={() => {
                        setShowUncategorisedOnly(v => !v);
                        setVisibleTxLimit(DASHBOARD_TX_PAGE);
                      }}
                      className="text-xs rounded-lg font-mono h-8"
                    >
                      {showUncategorisedOnly ? 'Show All' : `Uncategorised (${uncategorisedCount})`}
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-0 pt-4">
                <div className="ultrawide-finance-queue space-y-2">
                  {visibleTransactions.map(tx => {
                    const linkedAccount = bankAccountById.get(tx.bankAccountId || tx.accountId || '');
                    const accountColor = linkedAccount?.color || 'hsl(var(--chart-5))';
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => openTransactions(tx.id)}
                        title="Open in Transactions"
                        className="group w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-border/30 bg-background/40 hover:bg-muted/20 hover:border-border/60 transition-colors text-left font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <MerchantAvatar
                            merchant={tx.merchant}
                            fallbackName={tx.name}
                            category={tx.category}
                            isIncome={tx.amount < 0}
                            cachedLogo={merchantLogos.get(resolveMerchant(tx.merchant || tx.name).slug)}
                          />
                          <span className="block space-y-1 min-w-0">
                            <span className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold block truncate text-foreground group-hover:underline underline-offset-2">
                                {tx.name}
                              </span>
                              {linkedAccount && (
                                <span
                                  className="text-xs leading-5 font-mono font-semibold px-2 rounded-sm border flex items-center gap-1 shrink-0 select-none"
                                  style={{
                                    backgroundColor: `color-mix(in srgb, ${accountColor} 8%, transparent)`,
                                    color: accountColor,
                                    borderColor: `color-mix(in srgb, ${accountColor} 22%, transparent)`,
                                  }}
                                >
                                  <span>{linkedAccount.emoji || '💰'}</span>
                                  <span>{linkedAccount.name}</span>
                                </span>
                              )}
                            </span>
                            <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span>{tx.date}</span>
                              <span>·</span>
                              <span className="uppercase tracking-wider font-semibold text-primary">{tx.category}</span>
                            </span>
                          </span>
                        </div>
                        <span className={cn(
                          'text-xs font-bold tabular-nums shrink-0',
                          tx.amount < 0 ? 'text-positive' : 'text-foreground',
                        )}>
                          {tx.amount < 0 ? '+' : '-'}{formatGBP(Math.abs(tx.amount))}
                        </span>
                      </button>
                    );
                  })}

                  {displayedTransactions.length > visibleTxLimit && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/30 font-mono">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        Showing {visibleTransactions.length} of {displayedTransactions.length}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setVisibleTxLimit(prev => prev + DASHBOARD_TX_PAGE)}
                          className="h-8 text-xs font-mono rounded-lg"
                        >
                          Show {Math.min(DASHBOARD_TX_PAGE, displayedTransactions.length - visibleTxLimit)} more
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openTransactions()}
                          className="h-8 text-xs font-mono rounded-lg text-muted-foreground hover:text-foreground gap-1"
                        >
                          All transactions <ArrowUpRight className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  )}

                  {displayedTransactions.length === 0 && (
                    <p className="text-xs text-muted-foreground font-mono text-center py-8">
                      {showUncategorisedOnly ? 'Every transaction is categorised.' : 'No transactions recorded yet.'}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Top Spending Categories */}
            <Card className="rounded-2xl border border-border/40 bg-card/70 p-5 hover:border-border/80 transition-colors">
              <CardHeader className="p-0 pb-4 border-b border-border/30 flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground">
                    Top Spending Categories
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground font-mono mt-1">
                    Highest spend across your active budget groups
                  </CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('budget')}
                  className="text-xs font-mono font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors uppercase"
                >
                  Budget <ArrowUpRight className="h-3 w-3" />
                </button>
              </CardHeader>
              <CardContent className="p-0 pt-4 space-y-4 font-mono">
                {budgetCategories
                  .map((cat, idx) => {
                    const budget = cat.budgeted !== undefined ? cat.budgeted : cat.items.reduce((s, i) => s + i.budgeted, 0);
                    const spent = cat.items.reduce((s, i) => s + getBudgetItemSpent(i, bankAccounts, recurrings), 0);
                    return { id: cat.id || `${cat.name}-${idx}`, name: cat.name, emoji: cat.emoji || '📂', budget, spent };
                  })
                  .sort((a, b) => b.spent - a.spent)
                  .slice(0, 4)
                  .map(cat => (
                    <div key={cat.id} className="space-y-1 text-xs">
                      <div className="flex justify-between gap-2 font-medium min-w-0 items-center">
                        <span className="truncate flex items-center gap-2 text-foreground font-semibold">
                          <span className="text-base leading-none shrink-0">{cat.emoji}</span>
                          <span className="truncate">{cat.name}</span>
                        </span>
                        <span className="font-mono text-muted-foreground shrink-0 whitespace-nowrap text-xs tabular-nums">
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
              </CardContent>
            </Card>
          </div>

          {/* Right Column (4 cols): Payday, What Changed, Alerts, Bills & Goals */}
          <div className="lg:col-span-4 space-y-6 min-w-0">
            <Card data-palette="peach" className="rounded-2xl border border-border/40 bg-card/70 p-5 hover:border-border/80 transition-colors space-y-3 text-left font-mono">
              <div className="flex items-center justify-between border-b border-border/30 pb-2">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Next Payday</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('tax-income')}
                  className="text-xs font-mono font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors uppercase"
                >
                  Tax &amp; Income <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <span className="font-bold text-xl text-foreground block font-mono">
                    {nextPayday.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </span>
                  <span className="text-xs text-positive font-mono font-semibold block tabular-nums">
                    +{formatGBP(breakdownRates.postTax.monthly)} expected
                  </span>
                </div>
                <span className={cn(
                  'font-mono px-2 rounded-md font-bold text-xs leading-5 select-none',
                  nextPayday.daysRemaining === 0 ? 'bg-positive/10 text-positive' : 'bg-muted/60 text-muted-foreground',
                )}>
                  {paydayCountdown(nextPayday.daysRemaining)}
                </span>
              </div>
            </Card>

            <WhatChangedCard summary={changeSummary} loading={!hasLoaded} />

            <Card className="rounded-2xl border border-border/40 bg-card/70 p-5 hover:border-border/80 transition-colors">
              <CardHeader className="p-0 pb-4 border-b border-border/30">
                <CardTitle className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground">
                  Needs Attention
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 pt-4">
                {exclusionsUnreliable && (
                  <p role="alert" className="mb-3 font-sans text-xs text-destructive">
                    Confirmed transfers could not load, so own-account moves count as spending.
                  </p>
                )}
                {hasLoaded ? <AlertList alerts={alerts} /> : null}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border/40 bg-card/70 p-5 hover:border-border/80 transition-colors">
              <CardHeader className="p-0 pb-4 border-b border-border/30 flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground">Upcoming Bills</CardTitle>
                  <CardDescription className="text-xs text-muted-foreground font-mono mt-1">Due this cycle</CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('recurrings')}
                  className="text-xs font-mono font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors uppercase"
                >
                  Recurrings <ArrowUpRight className="h-3 w-3" />
                </button>
              </CardHeader>
              <CardContent className="p-0 pt-4 space-y-3">
                {upcomingUnpaidBills.slice(0, 4).map(bill => (
                  <div key={bill.id} className="flex items-center justify-between text-xs p-3 rounded-xl bg-background/40 border border-border/30 gap-3 font-mono">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-semibold text-foreground min-w-0">
                        {bill.emoji && <span className="shrink-0 text-sm">{bill.emoji}</span>}
                        <span className="truncate">{bill.name}</span>
                      </div>
                      <span className="text-xs text-muted-foreground block uppercase tracking-wider">
                        {getDueDateText(bill, currentMonth)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-bold text-xs tabular-nums">{formatGBP(bill.amount)}</span>
                      <button
                        type="button"
                        onClick={() => toggleRecurringPaid(bill.id)}
                        className="h-6 w-6 rounded-md flex items-center justify-center border border-border/40 hover:border-positive/50 hover:bg-positive/10 text-transparent hover:text-positive transition-colors shrink-0"
                        title="Mark as Paid"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {upcomingUnpaidBills.length === 0 && (
                  <p className="text-xs text-muted-foreground font-mono text-center py-4">No upcoming bills left to pay.</p>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border/40 bg-card/70 p-5 hover:border-border/80 transition-colors">
              <CardHeader className="p-0 pb-4 border-b border-border/30 flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground">Goals</CardTitle>
                  <CardDescription className="text-xs text-muted-foreground font-mono mt-1">Active savings targets</CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('goals')}
                  className="text-xs font-mono font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors uppercase"
                >
                  Goals <ArrowUpRight className="h-3 w-3" />
                </button>
              </CardHeader>
              <CardContent className="p-0 pt-4 space-y-4 font-mono">
                {goals.slice(0, 3).map(goal => {
                  const progress = goal.targetAmount > 0 ? (goal.currentAmount / goal.targetAmount) * 100 : 0;
                  return (
                    <div key={goal.id} className="space-y-1 text-xs">
                      <div className="flex justify-between gap-2 font-semibold min-w-0">
                        <span className="truncate text-foreground">{goal.name}</span>
                        <span className="text-positive font-bold tabular-nums">{progress.toFixed(0)}%</span>
                      </div>
                      <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                        <span>{formatGBP(goal.currentAmount)}</span>
                        <span>Target: {formatGBP(goal.targetAmount)}</span>
                      </div>
                      <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-positive rounded-full" style={{ width: `${Math.min(100, progress)}%` }} />
                      </div>
                    </div>
                  );
                })}
                {goals.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    {unloaded.includes('goals') ? 'Goals did not load.' : 'No active savings goals set up.'}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
