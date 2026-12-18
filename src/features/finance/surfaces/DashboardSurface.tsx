/**
 * Today — calm, exception-first Finance home screen.
 *
 * 1. Compact Ask Your Money bar
 * 2. One Hero: Safe to spend until payday + pacing curve (no repeated figures)
 * 3. Inline Copilot-style Assistant Stack (Transaction fixes, Budget suggestions, Spotted)
 *    — collapses to one "All caught up" line when there are no exceptions
 * 4. 2020-to-now Net Worth band (reconstructed vs snapshots, 12m attribution, Student loan toggle)
 * 5. Recent activity (6–8 rows) beside Coming up (next 14 days) + Next payday
 */

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Check, CheckCircle2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import { useFinanceData } from '../FinanceDataContext';
import { useFinanceTotals } from '../useFinanceTotals';
import { useSpendingLedger } from '../useSpendingLedger';
import { useFinanceAlerts } from '../useFinanceAlerts';
import { newestTransactions } from '../finance-rows';
import { useTrueLayer } from '../useTrueLayer';
import { useMerchantLogos } from '../useMerchantLogos';
import { useBalanceForecast } from '../useBalanceForecast';
import { getDueDateText, isDueThisMonth } from '../finance-defaults';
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
  detectBudgetDrift,
  resolveMerchant,
  toISODate,
} from '@/lib/finance';
import { settledBillIdsForCurrentMonth } from '@/lib/finance/bill-schedule';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { deriveFinanceInsights } from '@/lib/finance/insights';

export default function DashboardSurface({ toggleRecurringPaid }: { toggleRecurringPaid: (id: string) => void }) {
  const {
    bankAccounts,
    budgetCategories,
    mockTransactions,
    recurrings,
    transactionFixes,
    dismissedSuggestions,
    hiddenSuggestionsFailed,
    refreshAfterBankSync,
    hasLoaded,
    unloaded,
  } = useFinanceData();

  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const navigate = useNavigate();
  const todayDate = useMemo(() => new Date(), []);
  const todayIso = toISODate(todayDate);
  const todayDay = todayDate.getDate();
  const alerts = useFinanceAlerts(todayIso);
  const { trueLayerStatus, isSyncingTrueLayer, syncAvailableAt, syncTrueLayer } = useTrueLayer(refreshAfterBankSync);
  const merchantLogos = useMerchantLogos();
  // One forecast for the page: the card, the Ask bar and the bill list below share its bank matches.
  const balance = useBalanceForecast();
  const paymentEvidence = balance.payments;
  const setActiveTab = (tab: TabKey) => navigate(pathForTab(tab));

  const { breakdownRates, nextPayday, currentMonth } = useFinanceTotals();

  const rebalanceProposal = useMemo(
    () => detectBudgetDrift(budgetCategories, ledger, todayIso, dismissedSuggestions),
    [budgetCategories, ledger, todayIso, dismissedSuggestions],
  );

  const activeInsights = useMemo(() => {
    const radar = detectSubscriptionLifecycles(ledger, todayIso);
    return deriveFinanceInsights(ledger, radar.subscriptions, todayIso, dismissedSuggestions);
  }, [ledger, todayIso, dismissedSuggestions]);

  const settledBillIds = useMemo(() => {
    const map = new Map<string, string>();
    for (const [billId, ev] of paymentEvidence) {
      map.set(billId, ev.date);
    }
    return settledBillIdsForCurrentMonth(recurrings, todayIso, map);
  }, [paymentEvidence, recurrings, todayIso]);

  const bankAccountById = useMemo(
    () => new Map(bankAccounts.map(acc => [acc.id, acc])),
    [bankAccounts],
  );

  const recentTransactions = useMemo(() => newestTransactions(mockTransactions), [mockTransactions]);

  // Coming up in the next 14 days (plus any unpaid bills earlier this month)
  const comingUpBills = useMemo(
    () => recurrings
      .filter(r => (!r.status || r.status === 'active') && isDueThisMonth(r, currentMonth))
      .filter(r => r.dueDate <= todayDay + 14)
      .sort((a, b) => a.dueDate - b.dueDate),
    [recurrings, currentMonth, todayDay],
  );

  const hasAssistantCards =
    transactionFixes.length > 0 ||
    (!hiddenSuggestionsFailed && (Boolean(rebalanceProposal) || activeInsights.length > 0)) ||
    alerts.length > 0;

  const lastSyncedLabel = useMemo(() => {
    const timestamps = (trueLayerStatus?.connections ?? [])
      .map(c => c.last_synced_at)
      .filter((t): t is string => Boolean(t))
      .sort()
      .reverse();
    if (timestamps.length === 0) return null;
    return new Date(timestamps[0]!).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }, [trueLayerStatus]);

  return (
    <div className="space-y-6">
      {/* 1. Calm Command Bar */}
      {hasLoaded ? <AskMoneyBar balance={balance} /> : null}

      {exclusionsUnreliable && (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs font-sans text-destructive">
          Transfers could not load — totals, pacing and safe to spend may be off until they reload.
        </div>
      )}

      {/* 2. One Hero: Safe to spend until payday + Spend pacing curve */}
      <SpendPacingCard balance={balance} />

      {/* 3. Inline Copilot-style Assistant Stack (exceptions only) */}
      {hasLoaded && (
        hasAssistantCards ? (
          <section aria-label="Assistant stack" className="space-y-4">
            {alerts.length > 0 && <AlertList alerts={alerts} />}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              <TransactionFixesCard />
              <BudgetRebalanceCard />
            </div>
            <InsightsFeedCard />
          </section>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/35 bg-card/60 px-5 py-3">
            <div className="flex items-center gap-2 text-xs font-sans text-muted-foreground">
              {unloaded.length === 0 && <CheckCircle2 className="h-4 w-4 text-positive shrink-0" aria-hidden="true" />}
              <span className="font-medium text-foreground">
                {unloaded.length === 0 ? 'All caught up' : 'Suggestions may be missing until everything loads'}
              </span>
              {lastSyncedLabel && <span>· last synced <span className="font-mono">{lastSyncedLabel}</span></span>}
            </div>
            {trueLayerStatus?.connected && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={syncTrueLayer}
                disabled={isSyncingTrueLayer || syncAvailableAt !== null}
                className="h-8 rounded-xl px-3 text-xs font-sans text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isSyncingTrueLayer && 'animate-spin')} />
                {isSyncingTrueLayer
                  ? 'Syncing…'
                  : syncAvailableAt !== null
                    ? <CooldownCountdown until={syncAvailableAt} />
                    : 'Sync banks'}
              </Button>
            )}
          </div>
        )
      )}

      {/* 4. Net Worth Band (2020 -> now) */}
      <HistoricalNetWorthCard />

      {/* 5. Recent Activity + Coming Up (Next 14 Days) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 surface-card rounded-2xl border border-border/40 bg-card/70 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold font-sans text-foreground">Recent activity</h3>
              <p className="text-xs font-sans text-muted-foreground">Latest settled transactions</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('transactions')}
              className="inline-flex items-center gap-1 text-xs font-sans font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <p className="py-8 text-center text-sm font-sans text-muted-foreground">
              {unloaded.includes('transactions')
                ? 'Transactions did not load.'
                : 'No transactions yet — connect a bank or import a statement to get started.'}
            </p>
          ) : (
            <div className="divide-y divide-border/20">
              {recentTransactions.map(tx => {
                const isIncome = tx.amount < 0;
                const displayName = canonicalMerchantName(tx.merchant || tx.name);
                const logoKey = tx.merchant || tx.name;
                const account = bankAccountById.get(tx.bankAccountId || tx.accountId || '');
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setActiveTab('transactions')}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-muted/20 rounded-xl px-2 -mx-2 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MerchantAvatar
                        merchant={tx.merchant}
                        fallbackName={tx.name}
                        category={tx.category}
                        isIncome={isIncome}
                        cachedLogo={logoKey ? merchantLogos.get(resolveMerchant(logoKey).slug) : undefined}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-sans font-medium text-foreground truncate">{displayName}</div>
                        <div className="text-xs font-sans text-muted-foreground truncate">
                          <span className="font-mono">{formatDate(tx.date)}</span>
                          {tx.category ? ` · ${tx.category}` : ''}
                          {account ? ` · ${account.name}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className={cn(
                      'text-sm font-mono font-semibold tabular-nums shrink-0',
                      isIncome ? 'text-positive' : 'text-foreground',
                    )}>
                      {isIncome ? '+' : '-'}{formatGBP(Math.abs(tx.amount))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Coming up (next 14 days) + Next payday */}
        <div className="lg:col-span-5 space-y-4">
          {nextPayday && (
            <div className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-sans font-medium text-muted-foreground">Next payday</div>
                <div className="text-lg font-bold font-sans text-foreground mt-1">
                  {paydayCountdown(nextPayday.daysRemaining)}
                </div>
                <div className="text-xs font-sans text-muted-foreground">
                  {nextPayday.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-sans text-muted-foreground">Est. net</div>
                <div className="text-base font-mono font-bold tabular-nums text-positive">
                  {formatGBP(breakdownRates.postTax.monthly)}
                </div>
              </div>
            </div>
          )}

          <div className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold font-sans text-foreground">Coming up (14 days)</h3>
              <button
                type="button"
                onClick={() => setActiveTab('recurrings')}
                className="inline-flex items-center gap-1 text-xs font-sans text-muted-foreground hover:text-foreground"
              >
                All recurring <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {comingUpBills.length === 0 ? (
              <p className="text-xs font-sans text-muted-foreground py-2">No bills due in the next 14 days.</p>
            ) : (
              <div className="space-y-2">
                {comingUpBills.slice(0, 6).map(bill => {
                  const settledByBank = settledBillIds.has(bill.id);
                  const isPaid = bill.isPaid || settledByBank;
                  const isLate = !isPaid && bill.dueDate < todayDay;
                  return (
                    <div key={bill.id} className="flex items-center justify-between gap-2 py-2 border-b border-border/15 last:border-b-0">
                      <div className="min-w-0">
                        <div className={cn('text-sm font-sans font-medium truncate', isPaid ? 'text-muted-foreground line-through' : 'text-foreground')}>
                          {bill.name}
                        </div>
                        <div className="text-xs font-sans text-muted-foreground">
                          <span className="font-mono">{getDueDateText(bill, currentMonth)}</span>
                          {' · '}
                          {settledByBank ? (
                            <span className="text-positive font-medium">Paid · seen in bank</span>
                          ) : bill.isPaid ? (
                            <span className="text-positive font-medium">Paid</span>
                          ) : isLate ? (
                            <span className="text-destructive font-medium">Late?</span>
                          ) : (
                            <span>Due</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono font-semibold tabular-nums text-foreground">
                          {formatGBP(bill.amount)}
                        </span>
                        {!settledByBank && (
                          <button
                            type="button"
                            onClick={() => toggleRecurringPaid(bill.id)}
                            aria-label={bill.isPaid ? `Mark ${bill.name} unpaid` : `Mark ${bill.name} paid`}
                            className={cn(
                              'h-7 w-7 rounded-lg border flex items-center justify-center transition-colors',
                              bill.isPaid
                                ? 'bg-positive border-positive text-positive-foreground'
                                : 'border-border/50 hover:border-primary/60 hover:bg-primary/10 text-muted-foreground hover:text-primary',
                            )}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
