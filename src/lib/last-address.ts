import { hasRoute, isAppActive, resolveAppByPath } from '@/apps/manifests';
import { ALL_APP_MANIFESTS } from '@/apps/useActiveApp';
import { recall, remember } from './remember';

/**
 * Where each app, and each page inside it, was last left. The shell writes it; the app menus and the apps'
 * own tabs link to it. A view kept in the address is therefore kept for free.
 */

/**
 * The parts of an address that say which view is open: fixed choices, dates, counts and row ids. Anything
 * else is dropped, so words typed into a search box, a name, an amount, or something that opens or runs
 * once is never kept. A new view choice needs its key here; last-address.test.ts looks for them.
 */
const VIEW_KEYS = new Set([
  // Shared by several pages
  'view', 'sort', 'type', 'kind', 'status', 'mode', 'period', 'scores', 'category', 'genre', 'owned', 'shown',
  // Inventory
  'kit',
  // Watchlist
  'shelf', 'platform', 'language', 'show', 'progress', 'tab', 'month', 'day', 'year', 'people', 'calendar', 'time', 'series',
  // Travel
  'trip', 'plan', 'wishlist', 'country', 'map', 'memberships', 'routes', 'route-period', 'route-mode', 'capitals', 'airports', 'ports', 'page',
  // Recipes. A tag is a word somebody typed, so it is left out
  'book', 'cooked',
  // News, Thoughts and Dev
  'benchmark', 'licence', 'ranked', 'source', 'headlines', 'found', 'catalogue', 'models', 'sizes', 'machine', 'fits', 'unit', 'sliders', 'calls', 'range', 'service',
]);
/** Finance has its own: there a category is a name somebody typed, and a payment link carries a shop. */
const FINANCE_KEYS = new Set(['day', 'range', 'show', 'view', 'group', 'account', 'kind', 'sort', 'from', 'to']);

const keysOf = (pathname: string) => (resolveAppByPath(pathname, ALL_APP_MANIFESTS)?.id === 'finance' ? FINANCE_KEYS : VIEW_KEYS);

/** The part of an address that may be kept. */
export const viewOf = (pathname: string, search: string): string => {
  const keys = keysOf(pathname);
  const view = new URLSearchParams([...new URLSearchParams(search)].filter(([key]) => keys.has(key))).toString();
  return view && `?${view}`;
};

/** An open title, person, record, city or booking, and a search, stand over the page as it was. Anything else that is not kept is a link asking for something. */
const OVER = new Set(['title', 'person', 'name', 'open', 'city', 'item', 'q', 'in']);

/** A link that asks for more than a view: a shop's payments, a goal, a dialog. */
export const asksForMore = (pathname: string, search: string): boolean =>
  [...new URLSearchParams(search).keys()].some((key) => !OVER.has(key) && !keysOf(pathname).has(key));

/** Finance's Plan is one page with an address for each part: a part is where a link lands, not a page to come back to. */
export const pageOf = (pathname: string): string =>
  pathname.replace(/^(\/finance\/plan)\/(goals|forecast|scenarios|retirement)$/, '$1');

/** A page that exists and that this visitor may open. Sign-in is not an app, so it is never one of them. */
export const mayKeep = (pathname: string, isAdmin: boolean): boolean => {
  const app = resolveAppByPath(pathname, ALL_APP_MANIFESTS);
  return !!app && hasRoute(app, pathname) && (isAdmin || !app.requiresAuth);
};

export const rememberAddress = (pathname: string, search: string): void => {
  const app = resolveAppByPath(pathname, ALL_APP_MANIFESTS);
  if (!app) return;
  const page = pageOf(pathname), address = page + viewOf(pathname, search);
  remember(`app:${app.id}`, address);
  remember(`page:${page}`, address);
};

const kept = (key: string, fits: (pathname: string) => boolean): string | null => {
  const address = recall(key);
  return address && fits(address.split('?')[0]) ? address : null;
};

/** For an app's menu link: as it was left, or its bare address when it is the app already open. */
export const appAddress = (basePath: string, here: string): string => {
  const app = resolveAppByPath(basePath, ALL_APP_MANIFESTS);
  if (!app || isAppActive(app, here)) return basePath;
  return kept(`app:${app.id}`, (pathname) => isAppActive(app, pathname) && hasRoute(app, pathname)) ?? basePath;
};

/** The same for one of an app's own tabs. */
export const tabAddress = (path: string, here: string): string =>
  (here === path ? null : kept(`page:${path}`, (pathname) => pathname === path)) ?? path;
