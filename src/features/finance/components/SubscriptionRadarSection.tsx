import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';
import { MerchantAvatar } from './MerchantAvatar';
import { useMerchantLogos } from '../useMerchantLogos';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP } from '../utils/calculations';
import { formatDate } from '@/lib/format-date';
import { toISODate } from '@/lib/finance/dates';
import { resolveMerchant } from '@/lib/finance/merchant';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { cn } from '@/lib/utils';

type FilterTab = 'active' | 'cancelled' | 'all';

export function SubscriptionRadarSection() {
  const { spendingLedger } = useFinanceData();
  const merchantLogos = useMerchantLogos();
  const [filter, setFilter] = useState<FilterTab>('active');
  const [expanded, setExpanded] = useState(false);

  const today = toISODate(new Date());
  const radar = useMemo(
    () => detectSubscriptionLifecycles(spendingLedger, today),
    [spendingLedger, today],
  );

  if (radar.subscriptions.length === 0) return null;

  const filtered = radar.subscriptions.filter(sub => {
    if (filter === 'active') return sub.status !== 'cancelled';
    if (filter === 'cancelled') return sub.status === 'cancelled';
    return true;
  });

  const visible = expanded ? filtered : filtered.slice(0, 8);

  // Timeline bounds (earliest subscription year -> current year)
  const earliestYear = radar.subscriptions.reduce(
    (min, sub) => Math.min(min, Number(sub.firstPaidDate.slice(0, 4)) || min),
    Number(today.slice(0, 4)),
  );
  const currentYear = Number(today.slice(0, 4));
  const spanMonths = Math.max(12, (currentYear - earliestYear + 1) * 12);

  const monthOffset = (iso: string): number => {
    const y = Number(iso.slice(0, 4));
    const m = Number(iso.slice(5, 7));
    return Math.max(0, (y - earliestYear) * 12 + (m - 1));
  };

  return (
    <section
      aria-label="Subscription radar"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <h4 className="text-sm font-semibold font-sans text-foreground">
            Subscription radar <span className="font-mono font-normal text-xs text-muted-foreground">({earliestYear}–{currentYear})</span>
          </h4>
          <InfoTip title="Subscription radar">
            <p>Auto-detected across all accounts by canonical merchant, including switched cards, price changes, and cancelled subscriptions.</p>
          </InfoTip>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-border/40 bg-muted/30 p-1 font-sans text-xs">
          {([
            ['active', `Active (${radar.activeCount})`],
            ['cancelled', `Cancelled (${radar.cancelledCount})`],
            ['all', `All (${radar.subscriptions.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => { setFilter(key); setExpanded(false); }}
              className={cn(
                'px-3 py-1 rounded-lg transition-colors',
                filter === key
                  ? 'bg-card text-foreground font-semibold shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border/35 bg-background/45 p-3">
          <div className="text-xs text-muted-foreground font-sans">Active</div>
          <div className="text-base font-bold font-mono tabular-nums text-foreground">{radar.activeCount}</div>
        </div>
        <div className="rounded-xl border border-border/35 bg-background/45 p-3">
          <div className="text-xs text-muted-foreground font-sans">Monthly burn</div>
          <div className="text-base font-bold font-mono tabular-nums text-foreground">{formatGBP(radar.monthlyBurn)}</div>
        </div>
        <div className="rounded-xl border border-border/35 bg-background/45 p-3">
          <div className="text-xs text-muted-foreground font-sans">Annualised</div>
          <div className="text-base font-bold font-mono tabular-nums text-foreground">{formatGBP(radar.annualBurn)}</div>
        </div>
        <div className="rounded-xl border border-border/35 bg-background/45 p-3">
          <div className="text-xs text-muted-foreground font-sans">Lifetime total</div>
          <div className="text-base font-bold font-mono tabular-nums text-muted-foreground">{formatGBP(radar.lifetimeTotal)}</div>
        </div>
      </div>

      <div className="space-y-2">
        {visible.map(sub => {
          const startPct = (monthOffset(sub.firstPaidDate) / spanMonths) * 100;
          const endMonth = sub.status === 'cancelled' ? monthOffset(sub.lastPaidDate) + 1 : monthOffset(today) + 1;
          const widthPct = Math.max(3, ((endMonth - monthOffset(sub.firstPaidDate)) / spanMonths) * 100);
          const latestPriceChange = sub.priceHistory[sub.priceHistory.length - 1];

          return (
            <div
              key={sub.slug}
              className="rounded-xl border border-border/30 bg-background/45 px-4 py-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <MerchantAvatar
                    merchant={sub.canonicalName}
                    fallbackName={sub.canonicalName}
                    isIncome={false}
                    cachedLogo={merchantLogos.get(resolveMerchant(sub.canonicalName).slug)}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-sans font-medium text-foreground truncate">{sub.canonicalName}</span>
                      <span className="text-xs font-sans text-muted-foreground lowercase">{sub.frequency}</span>
                      {sub.status === 'cancelled' && (
                        <Badge variant="outline" className="text-xs font-sans border-border/40 text-muted-foreground">
                          Cancelled
                        </Badge>
                      )}
                      {sub.status === 'paused_restarted' && (
                        <Badge variant="outline" className="text-xs font-sans border-chart-4/40 text-chart-4">
                          Restarted
                        </Badge>
                      )}
                      {sub.daysUntilRenewal !== null && sub.daysUntilRenewal <= 14 && (
                        <Badge variant="outline" className="text-xs font-sans border-primary/40 text-primary">
                          Renews in {sub.daysUntilRenewal}d
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs font-sans text-muted-foreground">
                      <span className="font-mono">{formatDate(sub.firstPaidDate)} → {sub.status === 'cancelled' ? formatDate(sub.lastPaidDate) : 'Present'}</span>
                      {' · '}{sub.paymentCount} payments · <span className="font-mono">{formatGBP(sub.lifetimeSpend)}</span> lifetime
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono shrink-0">
                  <div className="text-xs font-bold tabular-nums text-foreground">
                    {formatGBP(sub.currentAmount)}
                    <span className="font-normal text-muted-foreground">/{sub.frequency === 'annually' ? 'yr' : sub.frequency === 'quarterly' ? 'qtr' : sub.frequency === 'weekly' ? 'wk' : 'mo'}</span>
                  </div>
                  {latestPriceChange && (
                    <div className={cn('text-xs tabular-nums', latestPriceChange.deltaPercent > 0 ? 'text-destructive' : 'text-positive')}>
                      {formatGBP(latestPriceChange.from)} → {formatGBP(latestPriceChange.to)} ({latestPriceChange.deltaPercent > 0 ? '+' : ''}{latestPriceChange.deltaPercent}%)
                    </div>
                  )}
                </div>
              </div>

              {/* 2020-Now lifecycle bar */}
              <div className="relative h-2 w-full rounded-full bg-muted/40 overflow-hidden" aria-hidden="true">
                <div
                  className={cn(
                    'absolute top-0 bottom-0 rounded-full',
                    sub.status === 'cancelled' ? 'bg-muted-foreground/40' : 'bg-primary/70',
                  )}
                  style={{ left: `${Math.min(97, startPct)}%`, width: `${Math.min(100 - startPct, widthPct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length > 8 && (
        <button
          type="button"
          onClick={() => setExpanded(open => !open)}
          className="text-xs font-sans font-medium text-muted-foreground hover:text-foreground"
        >
          {expanded ? 'Show fewer' : `Show all ${filtered.length} subscriptions`}
        </button>
      )}
    </section>
  );
}
