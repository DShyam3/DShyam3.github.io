import {
  Coins,
  Library,
  Compass,
  Radio,
  Mug,
  Globe,
  ToolCase,
  Feather,
  Link2,
  Script,
  User,
  Camera,
  Backpack,
  DiamondGem,
  Clapperboard,
  Terminal,
  Sun,
} from '@/components/ui/icons';
import { SITE } from '@/config/site';
import { defineApp, type AppManifest } from './types';

/**
 * Canonical registry of every app and page in the suite.
 *
 * Sidebar page list, mobile App Switcher, ⌘K command palette, section icons,
 * app-first header identity, and browser/OG route metadata all derive from this
 * single list.
 *
 * To add a new portable drop-in page without touching routing or chrome, register
 * it in `src/apps/portable.tsx` (or add a manifest here + route in `src/apps/routes.tsx`).
 */
export const CORE_APP_MANIFESTS: readonly AppManifest[] = [
  defineApp({
    id: 'about',
    basePath: '/',
    name: 'About',
    tagline: SITE.tagline,
    description: SITE.description,
    icon: User,
    group: 'hub',
  }),
  defineApp({
    id: 'today',
    basePath: '/today',
    name: 'Today',
    tagline: 'The day in one place',
    description: 'One private page for the day: the next trip, bills and pay, tonight, and what needs doing.',
    icon: Sun,
    group: 'app',
    requiresAuth: true,
    noindex: true,
  }),
  defineApp({
    id: 'projects',
    basePath: '/projects',
    name: 'Projects',
    tagline: 'Builds & Experiments',
    description: 'Engineering, robotics, and software projects.',
    icon: ToolCase,
    group: 'collection',
    // Each project has its own address, which is a row and not in this list.
    wildcard: true,
  }),
  defineApp({
    id: 'finance',
    basePath: '/finance',
    name: 'Finance',
    tagline: 'Personal Ledger',
    description: 'Personal finance dashboard for accounts, budgets, cash flow, tax, and forecasts.',
    icon: Coins,
    group: 'app',
    requiresAuth: true,
    noindex: true,
    wildcard: true,
  }),
  defineApp({
    id: 'travel',
    basePath: '/travel',
    name: 'Travel',
    tagline: 'World Atlas',
    description: 'Interactive dot-matrix globe and log of visited countries, territories, and cities.',
    icon: Globe,
    group: 'app',
  }),
  defineApp({
    id: 'news',
    basePath: '/news',
    name: 'News',
    tagline: 'AI Models & Headlines',
    description: 'New AI models, leaderboard scores and prices, open-model sizes against my own hardware, and the latest AI headlines.',
    icon: Radio,
    group: 'app',
  }),
  defineApp({
    id: 'inventory',
    basePath: '/inventory',
    name: 'Inventory',
    tagline: 'Gear & Everyday Carry',
    description: 'Everyday carry, hardware, wardrobe, and kitchen gear.',
    icon: Backpack,
    group: 'collection',
  }),
  defineApp({
    id: 'links',
    basePath: '/links',
    name: 'Links',
    tagline: 'Web Bookmarks',
    description: 'Curated bookmarks, tools, and useful corners of the web.',
    icon: Link2,
    group: 'collection',
  }),
  defineApp({
    id: 'books',
    basePath: '/books',
    name: 'Books',
    tagline: 'Reading Library',
    description: 'Reading list, notes, and favourite books.',
    icon: Library,
    group: 'collection',
  }),
  defineApp({
    id: 'articles',
    basePath: '/articles',
    name: 'Articles',
    tagline: 'Saved Reading',
    description: 'Long-form reads, essays, and papers.',
    icon: Script,
    group: 'collection',
  }),
  defineApp({
    id: 'inspiration',
    basePath: '/inspiration',
    name: 'Inspiration',
    tagline: 'Visual Archive',
    description: 'Design, art, photography, and creative references.',
    icon: DiamondGem,
    group: 'collection',
  }),
  defineApp({
    id: 'photos',
    basePath: '/photos',
    name: 'Photos',
    tagline: 'Photography Archive',
    description: 'Photography archive and favourite frames.',
    icon: Camera,
    group: 'collection',
  }),
  defineApp({
    id: 'recipes',
    basePath: '/recipes',
    name: 'Recipes',
    tagline: 'Kitchen Notes',
    description: 'Home-cooked recipes and kitchen notes.',
    icon: Mug,
    group: 'collection',
  }),
  defineApp({
    id: 'beliefs',
    basePath: '/beliefs',
    name: 'Beliefs',
    tagline: 'Principles & Models',
    description: 'Core principles, ideas, and mental models.',
    icon: Compass,
    group: 'collection',
    noindex: true,
  }),
  defineApp({
    id: 'thoughts',
    basePath: '/thoughts',
    name: 'Thoughts',
    tagline: 'Essays & Notes',
    description: 'Short essays, reflections, and working notes.',
    icon: Feather,
    group: 'collection',
    // Each piece has its own address, which is a row and not in this list.
    wildcard: true,
    subRoutes: [
      {
        path: '/thoughts/year-in-hours',
        title: 'A Year in Hours · Thoughts',
        description: 'Visualizing how 8,760 hours of a year are spent across sleep, work, and life.',
      },
      {
        path: '/thoughts/money-hub',
        title: 'Money Hub · Thoughts',
        description: 'Compare take-home pay and living costs between cities in different countries.',
      },
    ],
  }),
  defineApp({
    id: 'watchlist',
    basePath: '/watchlist',
    name: 'Watchlist',
    tagline: 'Film & TV Tracker',
    description: 'Upcoming film and TV releases, watch library, franchises, and viewing stats.',
    icon: Clapperboard,
    group: 'app',
    redirects: ['/watchlist/news'],
    subRoutes: [
      {
        path: '/watchlist/discover',
        title: 'Discover · Watchlist',
        description: 'Coming soon, franchise gaps, and personalised film and series recommendations.',
      },
      {
        path: '/watchlist/library',
        title: 'Library · Watchlist',
        description: 'Complete library of watched, active, and queued films and TV series.',
      },
      {
        path: '/watchlist/favourites',
        title: 'Favourites · Watchlist',
        description: 'All-time favourite films and television series.',
      },
      {
        path: '/watchlist/finished',
        title: 'Finished · Watchlist',
        description: 'Watched films and completed television series.',
      },
      {
        path: '/watchlist/diary',
        title: 'Diary · Watchlist',
        description: 'Chronological film and television watch diary.',
      },
      {
        path: '/watchlist/franchises',
        title: 'Franchises · Watchlist',
        description: 'Film and television franchises and shared universes.',
      },
      {
        path: '/watchlist/lists',
        title: 'Lists · Watchlist',
        description: 'The owner’s own lists of films and series.',
        noindex: true,
      },
      {
        path: '/watchlist/facts',
        title: 'Stats · Watchlist',
        description: 'Viewing statistics, runtime totals, and genre breakdowns.',
      },
    ],
  }),

  // ── System ───────────────────────────────────────────────────────────────
  defineApp({
    id: 'dev',
    basePath: '/dev',
    name: 'Dev Status',
    tagline: 'Service Diagnostics',
    description: 'Internal service health, telemetry, and diagnostics.',
    icon: Terminal,
    group: 'system',
    requiresAuth: true,
    noindex: true,
    showInNav: false,
  }),
];

const normalizePath = (pathname: string): string => {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
};

/** Resolve which app owns `pathname` (exact match or nested prefix). */
export function resolveAppByPath(
  pathname: string,
  manifests: readonly AppManifest[] = CORE_APP_MANIFESTS,
): AppManifest | undefined {
  const clean = normalizePath(pathname).toLowerCase();
  if (clean === '/') {
    return manifests.find((app) => app.basePath === '/');
  }
  return manifests.find(
    (app) =>
      app.basePath !== '/' &&
      (clean === app.basePath.toLowerCase() ||
        clean.startsWith(`${app.basePath.toLowerCase()}/`)),
  );
}

/** Check whether `pathname` is currently inside `app`. */
export function isAppActive(app: AppManifest, pathname: string): boolean {
  const clean = normalizePath(pathname).toLowerCase();
  const base = app.basePath.toLowerCase();
  if (base === '/') return clean === '/';
  return clean === base || clean.startsWith(`${base}/`);
}

/** Whether `pathname` opens a page of `app`, rather than "not found". */
export function hasRoute(app: AppManifest, pathname: string): boolean {
  const clean = normalizePath(pathname).toLowerCase();
  return clean === app.basePath
    || (app.wildcard === true && isAppActive(app, clean))
    || app.subRoutes?.some((route) => route.path === clean) === true;
}
