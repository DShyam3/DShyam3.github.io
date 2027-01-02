/**
 * The five finance surfaces (docs/finance/HISTORY.md 7.C), in menu order.
 *
 * Each surface is one item in the finance menu and each tab inside it a sub
 * tab. Spending has no row of them: its first tab is the page, and the others
 * open from the part of it they belong to.
 * (Time Spent has since left Finance for Thoughts, as "A year in hours": it
 * never read a figure from the ledger.)
 *
 * Each surface is a route, so a view is linkable and the back button works.
 */

export const SURFACES = [
  { key: 'home', label: 'Today', tabs: ['dashboard'] },
  { key: 'spending', label: 'Spending', tabs: ['transactions', 'review', 'budget', 'recurrings', 'subscriptions', 'cash-flow', 'merchants', 'transfers'] },
  { key: 'income', label: 'Income', tabs: ['tax-income'] },
  { key: 'wealth', label: 'Net worth', tabs: ['accounts', 'investments', 'debts', 'student-loan'] },
  { key: 'plan', label: 'Plan', tabs: ['goals', 'forecast', 'scenarios', 'retirement'] },
] as const;

export type SurfaceKey = (typeof SURFACES)[number]['key'];
export type TabKey = (typeof SURFACES)[number]['tabs'][number];

/** Sub tab labels, shown under a surface's title. */
export const TAB_LABELS: Record<TabKey, string> = {
  dashboard: 'Today',
  transactions: 'Payments',
  review: 'Review',
  budget: 'Budgets',
  recurrings: 'Bills',
  subscriptions: 'Subscriptions',
  transfers: 'Between profiles',
  'cash-flow': 'Cash flow',
  merchants: 'Shops',
  forecast: 'Forecast',
  goals: 'Goals',
  scenarios: 'What if',
  accounts: 'Accounts',
  debts: 'Debts',
  'student-loan': 'Student loan',
  investments: 'Investments',
  retirement: 'Retirement',
  'tax-income': 'Income',
};

export const DEFAULT_TAB: TabKey = 'dashboard';

const surfaceFor = (tab: TabKey) =>
  SURFACES.find(s => (s.tabs as readonly string[]).includes(tab)) ?? SURFACES[0];

/**
 * The URL for a section. A surface with one section has no section segment,
 * so Today is `/finance` rather than `/finance/home/dashboard`, and Income is
 * `/finance/income`, whose page owns the segments below it for its sub pages.
 */
export const pathForTab = (tab: TabKey): string => {
  const surface = surfaceFor(tab);
  if (surface.key === 'home') return '/finance';
  if (surface.tabs.length === 1) return `/finance/${surface.key}`;
  return `/finance/${surface.key}/${tab}`;
};

/** Your credit, further down the Accounts page. */
export const CREDIT_PATH = `${pathForTab('accounts')}#your-credit`;

export const pathForSurface = (surface: SurfaceKey): string =>
  surface === 'home' ? '/finance' : `/finance/${surface}`;

/**
 * Reads a section out of the URL. An unknown surface or section falls back
 * rather than rendering nothing, so a stale bookmark still lands somewhere.
 */
const LEGACY_SECTION_REDIRECTS: Partial<Record<string, TabKey>> = {
  'plan/cash-flow': 'cash-flow',
  'wealth/retirement': 'retirement',
  'spending/year-review': 'cash-flow',
};

export const tabFromPath = (surfaceSeg?: string, sectionSeg?: string): TabKey => {
  if (surfaceSeg && sectionSeg) {
    const redirected = LEGACY_SECTION_REDIRECTS[`${surfaceSeg}/${sectionSeg}`];
    if (redirected) return redirected;
  }
  const surface = SURFACES.find(s => s.key === surfaceSeg);
  if (!surface) return DEFAULT_TAB;
  const section = surface.tabs.find(t => t === sectionSeg);
  return (section ?? surface.tabs[0]) as TabKey;
};

export const surfaceForTab = (tab: TabKey): SurfaceKey => surfaceFor(tab).key;
