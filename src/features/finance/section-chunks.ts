import type { TabKey } from './surfaces';

/**
 * Asks once more when a download fails. A lazy() section keeps its first
 * failure until the page reloads, so one dropped connection would cost a reload.
 */
export const again = <T>(load: () => Promise<T>) => () => load().catch(load);

/**
 * Every finance section's chunk, keyed by the tab that shows it.
 *
 * Each section is split out so Home does not download the charting and dialog
 * code the others need -- but split and never warmed meant the first visit to
 * every section waited on its own round trip. The page's lazy() calls and the
 * idle warm-up both read this map, so a new section cannot be added to one and
 * forgotten in the other; `satisfies` fails the build if a tab has no chunk.
 */
export const sectionChunks = {
  dashboard: again(() => import('./next/today/TodayPage')),
  transactions: again(() => import('./next/spending/SpendingPage')),
  review: again(() => import('./next/spending/ReviewPage')),
  budget: again(() => import('./next/spending/BudgetsPage')),
  recurrings: again(() => import('./next/spending/BillsPage')),
  subscriptions: again(() => import('./next/spending/SubscriptionsPage')),
  transfers: again(() => import('./surfaces/TransfersSurface')),
  'cash-flow': again(() => import('./next/spending/CashFlowPage')),
  merchants: again(() => import('./next/spending/MerchantsPage')),
  // Plan is one page with four addresses.
  goals: again(() => import('./next/plan/PlanPage')),
  forecast: again(() => import('./next/plan/PlanPage')),
  scenarios: again(() => import('./next/plan/PlanPage')),
  retirement: again(() => import('./next/plan/PlanPage')),
  accounts: again(() => import('./surfaces/AccountsSurface')),
  debts: again(() => import('./surfaces/DebtsSurface')),
  'student-loan': again(() => import('./surfaces/StudentLoanSurface')),
  investments: again(() => import('./tabs/InvestmentsTab')),
  'tax-income': again(() => import('./next/income/IncomePage')),
} satisfies Record<TabKey, () => Promise<unknown>>;
