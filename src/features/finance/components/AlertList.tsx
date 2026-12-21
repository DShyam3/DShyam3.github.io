import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown, CircleAlert, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatGBP } from '@/features/finance/utils/calculations';
import type { AlertSeverity, FinanceAlert } from '@/lib/finance';
import { pathForTab } from '../surfaces';
import { pathForIncome } from '../next/income/paths';

/**
 * The phrasing layer for `deriveAlerts`, rendered as a collapsible Notification Stack
 * when 2+ alerts are active so urgent notices stay calm and never push the dashboard down.
 */

const ICON: Record<AlertSeverity, typeof Info> = {
  critical: CircleAlert,
  warning: AlertTriangle,
  info: Info,
};

const TONE: Record<AlertSeverity, string> = {
  critical: 'text-destructive',
  warning: 'text-chart-4',
  info: 'text-muted-foreground',
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "A", "A and B", "A, B and C". */
const listOf = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

function phrase(alert: FinanceAlert): string {
  switch (alert.code) {
    case 'emergency_fund_short':
      return `Emergency fund is ${formatGBP(alert.shortfall)} short of its ${formatGBP(alert.target)} target.`;
    case 'bills_overdue':
      return `${plural(alert.count, 'bill is', 'bills are')} past due, totalling ${formatGBP(alert.total)}.`;
    case 'bills_due_soon':
      return `${plural(alert.count, 'bill', 'bills')} due within ${alert.withinDays} days, totalling ${formatGBP(alert.total)}.`;
    case 'over_budget':
      return `Spending is ${formatGBP(alert.overBy)} over budget this month.`;
    case 'goal_off_track':
      return `${alert.goalName} needs ${plural(alert.monthsNeeded, 'month', 'months')} at the current rate but has ${alert.monthsAvailable}.`;
    case 'costly_debt_beside_cash':
      return alert.cashRatePercent === null
        ? `${formatGBP(alert.costlyDebtTotal)} of debt charges ${alert.aprThresholdPercent}% or more (highest: ${alert.highestAprDebtName} at ${alert.highestAprPercent}%), while ${formatGBP(alert.spareCash)} of cash sits above your emergency fund. A year's interest on the ${formatGBP(alert.coverable)} that cash could clear is about ${formatGBP(alert.annualInterestCovered)}.`
        : `${formatGBP(alert.costlyDebtTotal)} of debt charges more than the ${alert.cashRatePercent}% AER your best cash account pays (highest: ${alert.highestAprDebtName} at ${alert.highestAprPercent}%), while ${formatGBP(alert.spareCash)} of cash sits above your emergency fund. Clearing the ${formatGBP(alert.coverable)} that cash could clear would save about ${formatGBP(alert.annualInterestCovered)} a year, after the interest the cash stops earning.`;
    case 'credit_utilisation_high':
      return `Cards are ${alert.utilisationPercent}% used (${formatGBP(alert.totalOwed)} of ${formatGBP(alert.totalLimit)} in known limits), above ${alert.thresholdPercent}%. Highest: ${alert.highestCardName} at ${alert.highestCardPercent}%.`;
    case 'no_budget':
      return 'No budget set to measure spending against.';
    case 'unreviewed_transactions':
      return `${plural(alert.count, 'uncategorised transaction', 'uncategorised transactions')} to sort.`;
    case 'credit_scores_due':
      return `Credit scores not logged this month: ${listOf(alert.bureauNames)}.`;
    case 'people_paid_back':
      return `${plural(alert.count, 'payment', 'payments')} from people to match, ${formatGBP(alert.total)}.`;
    case 'people_share_open':
      return `${formatGBP(alert.total)} of shared costs still out.`;
    case 'payslips_to_match':
      return `${plural(alert.count, 'payslip matches', 'payslips match')} a bank deposit (${formatGBP(alert.total)}).`;
    case 'tax_code_check': {
      const direction = alert.monthlyDiff !== null && alert.monthlyDiff > 0 ? 'more' : 'less';
      if (alert.isEmergencyCode && alert.monthlyDiff !== null && alert.actualMonthlyTax !== null && alert.expectedMonthlyTax !== null) {
        return `Tax code ${alert.taxCode} is non-cumulative (emergency), and your latest payslip took ${formatGBP(Math.abs(alert.monthlyDiff))}/mo ${direction} income tax than expected (${formatGBP(alert.actualMonthlyTax)} vs ${formatGBP(alert.expectedMonthlyTax)}). Check with HR/payroll or HMRC.`;
      }
      if (alert.isEmergencyCode) {
        return `Tax code ${alert.taxCode} is non-cumulative (emergency) — PAYE taxes each month in isolation. Check with HR/payroll or HMRC if it should be updated.`;
      }
      return `Latest payslip took ${formatGBP(Math.abs(alert.monthlyDiff ?? 0))}/mo ${direction} income tax than expected (${formatGBP(alert.actualMonthlyTax ?? 0)} vs ${formatGBP(alert.expectedMonthlyTax ?? 0)}). Check your tax code (${alert.taxCode || 'unset'}) with HR/payroll or HMRC.`;
    }
  }
}

/** Where to go to clear an alert, for the few that have one place to fix them. */
const actionOf = (alert: FinanceAlert): { to: string; label: string } | null => {
  if (alert.code === 'credit_scores_due') return { to: pathForTab('accounts'), label: 'Log scores' };
  if (alert.code === 'unreviewed_transactions') return { to: pathForTab('transactions'), label: 'Categorise' };
  if (alert.code === 'people_paid_back') return { to: pathForIncome('people'), label: 'Match' };
  if (alert.code === 'people_share_open') return { to: pathForIncome('people'), label: 'See people' };
  if (alert.code === 'payslips_to_match') return { to: pathForIncome('payslips'), label: 'Match' };
  if (alert.code === 'tax_code_check') return { to: pathForIncome('payslips'), label: 'Check payslips' };
  return null;
};

/** The sentence plus its action link. Not for the collapsed stack's head,
 *  which is itself a button and cannot hold a link. */
function AlertBody({ alert }: { alert: FinanceAlert }) {
  const action = actionOf(alert);
  return (
    <div className="min-w-0">
      <p className="font-sans text-xs text-foreground [overflow-wrap:anywhere]">{phrase(alert)}</p>
      {action && (
        <Link
          to={action.to}
          className="inline-flex min-h-7 [@media(pointer:coarse)]:min-h-11 items-center font-mono text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}

/** A stable key: one alert of each kind exists at a time, bar goals. */
const keyOf = (a: FinanceAlert) => (a.code === 'goal_off_track' ? `${a.code}:${a.goalId}` : a.code);

export function AlertList({ alerts }: { alerts: FinanceAlert[] }) {
  const [expanded, setExpanded] = useState(false);

  if (alerts.length === 0) {
    return (
      <p className="font-sans text-xs text-muted-foreground">
        Nothing needs attention.
      </p>
    );
  }

  if (alerts.length === 1) {
    const alert = alerts[0];
    const Icon = ICON[alert.severity];
    return (
      <ul className="space-y-2">
        <li key={keyOf(alert)} className="flex items-start gap-2">
          <span className="flex h-4 shrink-0 items-center">
            <Icon className={cn('h-3.5 w-3.5', TONE[alert.severity])} aria-hidden />
          </span>
          <AlertBody alert={alert} />
        </li>
      </ul>
    );
  }

  const head = alerts[0];
  const HeadIcon = ICON[head.severity];
  const restCount = alerts.length - 1;

  return (
    <div className="space-y-2">
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          className="t-press group relative block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
        >
          {/* Stacked card depth underneath */}
          {restCount >= 2 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 -bottom-2 h-4 rounded-xl border border-border/50 bg-card/70"
            />
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 -bottom-1 h-4 rounded-xl border border-border/60 bg-card/85"
          />
          <div className="relative flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-popover p-3 shadow-sm">
            <div className="flex items-start gap-2 min-w-0">
              <span className="flex h-4 shrink-0 items-center">
                <HeadIcon className={cn('h-3.5 w-3.5', TONE[head.severity])} aria-hidden />
              </span>
              <span className="font-sans text-xs text-foreground">{phrase(head)}</span>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2 min-h-5 font-mono text-xs leading-5 text-foreground">
              +{restCount}
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
        </button>
      ) : (
        <div className="space-y-2">
          <ul className="space-y-2">
            {alerts.map(alert => {
              const Icon = ICON[alert.severity];
              return (
                <li
                  key={keyOf(alert)}
                  className="flex items-start gap-2 rounded-xl border border-border/60 bg-popover/90 p-3"
                >
                  <span className="flex h-4 shrink-0 items-center">
                    <Icon className={cn('h-3.5 w-3.5', TONE[alert.severity])} aria-hidden />
                  </span>
                  <AlertBody alert={alert} />
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-expanded={true}
            className="inline-flex min-h-7 [@media(pointer:coarse)]:min-h-11 items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md px-1"
          >
            <ChevronDown className="h-3 w-3 rotate-180" aria-hidden="true" />
            <span>Stack {alerts.length} alerts</span>
          </button>
        </div>
      )}
    </div>
  );
}
