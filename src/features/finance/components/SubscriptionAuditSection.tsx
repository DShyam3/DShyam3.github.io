import { useMemo, useState } from 'react';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP } from '../utils/calculations';
import { formatDate } from '@/lib/format-date';
import { toISODate } from '@/lib/finance/dates';
import { auditSubscriptions } from '@/lib/finance/subscription-audit';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { cn } from '@/lib/utils';

const EVERY = { weekly: 'week', monthly: 'month', quarterly: 'quarter', annually: 'year' } as const;
const COLLAPSED_ROWS = 10;
const HEAD = 'whitespace-nowrap py-2 pl-3 font-normal';
// max-w-0 + w-full lets the name column take the leftover width and truncate.
const NAME = 'w-full max-w-0 text-left font-normal';

export function SubscriptionAuditSection() {
  const { spendingLedger } = useFinanceData();
  const [expanded, setExpanded] = useState(false);

  const today = toISODate(new Date());
  const audit = useMemo(
    () => auditSubscriptions(detectSubscriptionLifecycles(spendingLedger, today).subscriptions, today),
    [spendingLedger, today],
  );

  if (audit.byYearlyCost.length === 0) return null;

  const costRows = expanded ? audit.byYearlyCost : audit.byYearlyCost.slice(0, COLLAPSED_ROWS);

  return (
    <section
      aria-label="Subscription audit"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-6 space-y-5"
    >
      <h4 className="text-sm font-semibold font-sans text-foreground">Subscription audit</h4>

      <div className="space-y-2">
        <h5 className="text-xs font-sans font-medium text-muted-foreground">Price rises in the last 12 months</h5>
        {audit.priceRises.length === 0 ? (
          <p className="text-sm font-sans text-muted-foreground">No price rises in the last 12 months.</p>
        ) : (
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-right text-xs text-muted-foreground">
                <th scope="col" className={cn(NAME, 'py-2')}>Subscription</th>
                <th scope="col" className={cn(HEAD, 'hidden sm:table-cell')}>Was</th>
                <th scope="col" className={HEAD}>Now</th>
                <th scope="col" className={cn(HEAD, 'hidden sm:table-cell')}>Change</th>
                <th scope="col" className={HEAD}>Extra a year</th>
                <th scope="col" className={cn(HEAD, 'hidden sm:table-cell')}>Changed</th>
              </tr>
            </thead>
            <tbody>
              {audit.priceRises.map(r => (
                <tr key={r.slug} className="border-t border-border text-right">
                  <th scope="row" className={cn(NAME, 'py-3')}>
                    <span className="block truncate" title={r.canonicalName}>{r.canonicalName}</span>
                  </th>
                  <td className="hidden py-3 pl-3 text-muted-foreground sm:table-cell">{formatGBP(r.from)}</td>
                  <td className="whitespace-nowrap py-3 pl-3">{formatGBP(r.to)}</td>
                  <td className="hidden whitespace-nowrap py-3 pl-3 sm:table-cell">
                    +{formatGBP(r.delta)} <span className="text-muted-foreground">· {r.changePercent}%</span>
                  </td>
                  <td className="whitespace-nowrap py-3 pl-3 font-bold">{formatGBP(r.extraPerYear)}</td>
                  <td className="hidden py-3 pl-3 text-muted-foreground sm:table-cell">{formatDate(r.lastChangedOn)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border text-right">
                <th scope="row" className={cn(NAME, 'py-3')}>Total</th>
                <td className="hidden sm:table-cell" />
                <td />
                <td className="hidden sm:table-cell" />
                <td className="whitespace-nowrap py-3 pl-3 font-bold">{formatGBP(audit.riseExtraPerYear)}</td>
                <td className="hidden sm:table-cell" />
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      <div className="space-y-2">
        <h5 className="text-xs font-sans font-medium text-muted-foreground">What each one costs a year</h5>
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-right text-xs text-muted-foreground">
              <th scope="col" className={cn(NAME, 'py-2')}>Subscription</th>
              <th scope="col" className={cn(HEAD, 'hidden sm:table-cell')}>Every</th>
              <th scope="col" className={cn(HEAD, 'hidden sm:table-cell')}>Price</th>
              <th scope="col" className={HEAD}>A year</th>
              <th scope="col" className={HEAD}>Share</th>
            </tr>
          </thead>
          <tbody>
            {costRows.map(r => (
              <tr key={r.slug} className="border-t border-border text-right">
                <th scope="row" className={cn(NAME, 'py-3')}>
                  <span className="block truncate" title={r.canonicalName}>{r.canonicalName}</span>
                </th>
                <td className="hidden py-3 pl-3 text-muted-foreground sm:table-cell">{EVERY[r.frequency]}</td>
                <td className="hidden whitespace-nowrap py-3 pl-3 sm:table-cell">{formatGBP(r.currentAmount)}</td>
                <td className="whitespace-nowrap py-3 pl-3 font-bold">{formatGBP(r.annualisedCost)}</td>
                <td className="whitespace-nowrap py-3 pl-3 text-muted-foreground">{r.sharePercent}%</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border text-right">
              <th scope="row" className={cn(NAME, 'py-3')}>Total</th>
              <td colSpan={2} className="hidden sm:table-cell" />
              <td colSpan={2} className="py-3 pl-3">
                <span className="whitespace-nowrap font-bold">{formatGBP(audit.annualTotal)}</span>{' '}
                <span className="whitespace-nowrap text-muted-foreground">· {formatGBP(audit.monthlyTotal)} a month</span>
              </td>
            </tr>
          </tfoot>
        </table>
        {audit.byYearlyCost.length > COLLAPSED_ROWS && (
          <button
            type="button"
            onClick={() => setExpanded(open => !open)}
            className="min-h-11 rounded-lg px-2 text-xs font-sans font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {expanded ? 'Show fewer' : `Show all ${audit.byYearlyCost.length}`}
          </button>
        )}
      </div>
    </section>
  );
}
