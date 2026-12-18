import { useMemo } from 'react';
import { Lightbulb, X } from 'lucide-react';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP } from '../utils/calculations';
import { formatDate } from '@/lib/format-date';
import { toISODate } from '@/lib/finance/dates';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { deriveFinanceInsights, type FinanceInsight } from '@/lib/finance/insights';

const phraseInsight = (insight: FinanceInsight): string => {
  switch (insight.code) {
    case 'duplicate_charge':
      return `${insight.merchantName} charged ${formatGBP(insight.amount)} ${insight.count} times on ${formatDate(insight.date)}.`;
    case 'subscription_price_hike':
      return `${insight.merchantName} rose from ${formatGBP(insight.from)} to ${formatGBP(insight.to)} (+${insight.deltaPercent}%) on ${formatDate(insight.changedOn)}.`;
    case 'annual_renewal_soon':
      return `${insight.merchantName} annual renewal (${formatGBP(insight.amount)}) is due in ${insight.daysUntilRenewal} ${insight.daysUntilRenewal === 1 ? 'day' : 'days'} (${formatDate(insight.nextExpectedDate)}).`;
    case 'fee_leak':
      return `You paid ${formatGBP(insight.total12m)} across ${insight.count} FX, interest, or bank fee ${insight.count === 1 ? 'charge' : 'charges'} in the last 12 months.`;
  }
};

export function InsightsFeedCard() {
  const { spendingLedger, dismissedSuggestions, hiddenSuggestionsFailed, dismissSuggestion } = useFinanceData();
  const today = toISODate(new Date());

  const insights = useMemo(() => {
    const radar = detectSubscriptionLifecycles(spendingLedger, today);
    return deriveFinanceInsights(spendingLedger, radar.subscriptions, today, dismissedSuggestions);
  }, [spendingLedger, today, dismissedSuggestions]);

  if (insights.length === 0 || hiddenSuggestionsFailed) return null;

  return (
    <section
      aria-label="Personal finance insights"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-3"
    >
      <div className="flex items-center gap-2 text-xs font-semibold font-mono text-foreground">
        <Lightbulb className="h-3.5 w-3.5 text-chart-4 shrink-0" />
        <span>Insights ({insights.length})</span>
      </div>
      <div className="space-y-2">
        {insights.map(insight => (
          <div
            key={insight.fingerprint}
            className="flex items-start justify-between gap-3 rounded-lg border border-border/30 bg-background/40 px-3 py-2"
          >
            <p className="text-xs font-sans text-foreground leading-relaxed">
              {phraseInsight(insight)}
            </p>
            <button
              type="button"
              onClick={() => void dismissSuggestion(insight.fingerprint)}
              aria-label="Dismiss insight"
              className="text-muted-foreground hover:text-foreground shrink-0 p-1"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
