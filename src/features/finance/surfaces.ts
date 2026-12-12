/**
 * The five finance surfaces (REHAUL_PLAN.md 7.C).
 *
 * Ten top-level tabs was the other half of why finance read as a different
 * product bolted to the site. Nothing is deleted -- the tabs become sections
 * inside a surface, so Budget stops being a destination and becomes part of
 * Spending. (Time Spent has since left Finance for Thoughts, as "A year in
 * hours": it never read a figure from the ledger.)
 *
 * Each surface is a route, so a view is linkable and the back button works.
 * Code splitting per surface is not here yet -- the page is still one
 * component, so it is still one chunk. That lands in 7.2c, and is what finally
 * stops every section paying for `recharts` (excluded from `manualChunks` in
 * vite.config.ts, so it sits in the finance chunk).
 */

export const SURFACES = [
  { key: 'home', label: 'Overview', tabs: ['dashboard'] },
  { key: 'spending', label: 'Spending', tabs: ['transactions', 'recurrings', 'budget', 'cash-flow', 'transfers'] },
  { key: 'wealth', label: 'Wealth', tabs: ['accounts', 'investments', 'debts', 'student-loan'] },
  { key: 'plan', label: 'Plan', tabs: ['forecast', 'goals', 'scenarios', 'retirement'] },
  { key: 'income', label: 'Income', tabs: ['tax-income', 'tax-calculator', 'money-hub'] },
] as const;

export type SurfaceKey = (typeof SURFACES)[number]['key'];
export type TabKey = (typeof SURFACES)[number]['tabs'][number];

/** Section labels, shown in a surface's second-level nav. */
export const TAB_LABELS: Record<TabKey, string> = {
  dashboard: 'Overview',
  transactions: 'Transactions',
  budget: 'Budget',
  recurrings: 'Subscriptions & Bills',
  transfers: 'Transfers',
  'cash-flow': 'Cash Flow',
  forecast: 'Forecast',
  goals: 'Goals',
  scenarios: 'What if',
  accounts: 'Accounts',
  debts: 'Debts',
  'student-loan': 'Student Loan',
  investments: 'Investments',
  retirement: 'Retirement',
  'tax-income': 'Tax & Pay',
  'tax-calculator': 'Tax Calculator',
  'money-hub': 'Money Hub',
};

export const DEFAULT_TAB: TabKey = 'dashboard';

const surfaceFor = (tab: TabKey) =>
  SURFACES.find(s => (s.tabs as readonly string[]).includes(tab)) ?? SURFACES[0];

/**
 * The URL for a section. A surface with one section has no section segment,
 * so Home is `/finance` rather than `/finance/home/dashboard`.
 */
export const pathForTab = (tab: TabKey): string => {
  const surface = surfaceFor(tab);
  // Home is the only single-section surface, so it needs no section segment.
  if (surface.key === 'home') return '/finance';
  // The Income & tax page's own sub pages use the segments below /finance/income.
  if (tab === 'tax-income') return '/finance/income';
  return `/finance/${surface.key}/${tab}`;
};

export const pathForSurface = (surface: SurfaceKey): string =>
  surface === 'home' ? '/finance' : `/finance/${surface}`;

/**
 * Reads a section out of the URL. An unknown surface or section falls back
 * rather than rendering nothing, so a stale bookmark still lands somewhere.
 */
const LEGACY_SECTION_REDIRECTS: Partial<Record<string, TabKey>> = {
  'plan/cash-flow': 'cash-flow',
  'wealth/retirement': 'retirement',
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

/**
 * Sections that lead with their own headline figure.
 *
 * The surface hero answers "what is this surface about", which is usually what
 * a section wants above it too. Retirement does not: it opens on a projected
 * pot, and stacking net worth on top of it puts two large unrelated figures in
 * the same eyeline and makes the reader choose which one matters. Debts and
 * Student Loan open on what is owed, for the same reason. The Tax Calculator
 * opens on the take-home of whatever salary you type, not the one you earn,
 * and Money Hub on a comparison of scenarios, where a figure about your own
 * finances would answer a question nobody on that screen asked.
 */
export const SECTIONS_WITH_OWN_HERO: readonly TabKey[] = ['dashboard', 'retirement', 'transfers', 'debts', 'student-loan', 'tax-calculator', 'money-hub'];

export const showsSurfaceHero = (tab: TabKey): boolean =>
  !SECTIONS_WITH_OWN_HERO.includes(tab);
