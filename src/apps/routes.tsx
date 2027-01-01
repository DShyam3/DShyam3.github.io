import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Outlet, Route } from 'react-router-dom';
import { RecordPage } from '@/collections/components/RecordPage';
import { projectsCollection } from '@/features/projects/projects';
import { thoughtsCollection } from '@/features/thoughts/thoughts';
import { AppShell } from '@/components/layout/AppShell';
import { PageLoader } from '@/components/layout/PageLoader';
import { FinanceRoute } from '@/features/finance/FinanceSession';
import { AddressedTitle } from '@/features/watchlist/components/AddressedTitle';
import { WatchlistProvider } from '@/features/watchlist/WatchlistContext';
import { ALL_APP_MANIFESTS } from './useActiveApp';
import { PORTABLE_APPS } from './portable';
import type { AppManifest, AppRouteBinding } from './types';

/**
 * Eagerly loaded light pages (see historical rationale: eleven 1–8 kB chunks
 * cost a network round trip each on first visit, so keeping them in the entry
 * chunk makes switching between collections instantaneous).
 */
import Index from '@/features/about/AboutPage';
// Travel's styles load here, not with its page: the shared theme must come after them, or ties go the other way.
import '@/features/travel/TravelPage.css';
import Inventory from '@/features/inventory/InventoryPage';
import Links from '@/features/links/LinksPage';
import Projects from '@/features/projects/ProjectsPage';
import Books from '@/features/books/BooksPage';
import Beliefs from '@/features/beliefs/BeliefsPage';
import Thoughts from '@/features/thoughts/ThoughtsPage';
import Inspiration from '@/features/inspiration/InspirationPage';
import Photos from '@/features/photos/PhotosPage';
import Articles from '@/features/articles/ArticlesPage';
import Recipes from '@/features/recipes/RecipesPage';
import WatchlistNews from '@/features/watchlist/pages/WatchlistNews';
const WatchlistFacts = lazy(() => import('@/features/watchlist/pages/WatchlistFacts'));

/** Heavy feature apps stay code-split and are prefetched on idle by `useSiteWarmup`. */
const Travel = lazy(() => import('@/features/travel/TravelPage'));
const YearInHours = lazy(() => import('@/features/thoughts/YearInHoursPage'));
const MoneyHub = lazy(() => import('@/features/thoughts/MoneyHubPage'));
const Watchlist = lazy(() => import('@/features/watchlist/WatchlistPage'));
const WatchlistFavourites = lazy(() => import('@/features/watchlist/pages/WatchlistFavourites'));
const WatchlistFinished = lazy(() => import('@/features/watchlist/pages/WatchlistFinished'));
const WatchlistDiary = lazy(() => import('@/features/watchlist/pages/WatchlistDiary'));
const WatchlistFranchises = lazy(() => import('@/features/watchlist/pages/WatchlistFranchises'));
const Dev = lazy(() => import('@/features/dev/DevPage'));
const News = lazy(() => import('@/features/news/NewsPage'));

/**
 * Shared provider layout for all `/watchlist/*` routes so moving between News,
 * Library, Favourites, Diary, Franchises, and Facts never refetches.
 */
function WatchlistLayout() {
  return (
    <WatchlistProvider>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
        <AddressedTitle />
      </Suspense>
    </WatchlistProvider>
  );
}

/**
 * Wraps a standalone portable page in the standard AppShell (Header, Sidebar,
 * scrollable middle card, Footer) so drop-in pages need zero shell boilerplate.
 */
function PortableAppFrame({ app, children }: { app: AppManifest; children: ReactNode }) {
  return (
    <AppShell title={app.name} subtitle={app.tagline}>
      {children}
    </AppShell>
  );
}

const CORE_ROUTE_BINDINGS: Record<string, AppRouteBinding> = {
  about: { id: 'about', element: <Index /> },
  finance: { id: 'finance', element: <FinanceRoute /> },
  travel: { id: 'travel', element: <Travel /> },
  news: { id: 'news', element: <News /> },
  watchlist: {
    id: 'watchlist',
    layout: WatchlistLayout,
    element: <WatchlistNews panel="today" />,
    subRouteElements: {
      '/watchlist/discover': <WatchlistNews panel="discover" />,
      '/watchlist/library': <Watchlist />,
      '/watchlist/favourites': <WatchlistFavourites />,
      '/watchlist/finished': <WatchlistFinished />,
      '/watchlist/diary': <WatchlistDiary />,
      '/watchlist/franchises': <WatchlistFranchises />,
      '/watchlist/facts': <WatchlistFacts />,
    },
  },
  projects: { id: 'projects', element: <Projects />, recordElement: <RecordPage config={projectsCollection} /> },
  inventory: { id: 'inventory', element: <Inventory /> },
  links: { id: 'links', element: <Links /> },
  books: { id: 'books', element: <Books /> },
  articles: { id: 'articles', element: <Articles /> },
  inspiration: { id: 'inspiration', element: <Inspiration /> },
  photos: { id: 'photos', element: <Photos /> },
  recipes: { id: 'recipes', element: <Recipes /> },
  beliefs: { id: 'beliefs', element: <Beliefs /> },
  thoughts: {
    id: 'thoughts',
    element: <Thoughts />,
    subRouteElements: {
      '/thoughts/year-in-hours': <YearInHours />,
      '/thoughts/money-hub': <MoneyHub />,
    },
    recordElement: <RecordPage config={thoughtsCollection} />,
  },
  dev: { id: 'dev', element: <Dev /> },
};

function bindingFor(app: AppManifest): AppRouteBinding | undefined {
  const core = CORE_ROUTE_BINDINGS[app.id];
  if (core) return core;
  const portable = PORTABLE_APPS.find((entry) => entry.id === app.id);
  if (!portable) return undefined;
  return {
    id: portable.id,
    element: portable.element,
    wrapInShell: portable.wrapInShell,
  };
}

function wrapElement(app: AppManifest, binding: AppRouteBinding, element: ReactNode): ReactNode {
  if (!binding.wrapInShell) return element;
  return <PortableAppFrame app={app}>{element}</PortableAppFrame>;
}

/**
 * Generates React Router `<Route>` elements for every registered app (built-in
 * and portable drop-ins), including nested sub-routes and legacy redirects.
 */
export function renderAppRoutes(): ReactNode[] {
  const routes: ReactNode[] = [];

  for (const app of ALL_APP_MANIFESTS) {
    const binding = bindingFor(app);
    if (!binding) continue;

    const rootPath = app.wildcard ? `${app.basePath}/*` : app.basePath;
    const rootElement = wrapElement(app, binding, binding.element);

    if (binding.layout) {
      const Layout = binding.layout;
      routes.push(
        <Route key={`layout:${app.id}`} element={<Layout />}>
          <Route path={rootPath} element={rootElement} />
          {app.subRoutes?.map((sub) => {
            const subElement = binding.subRouteElements?.[sub.path];
            if (!subElement) return null;
            return (
              <Route
                key={sub.path}
                path={sub.path}
                element={wrapElement(app, binding, subElement)}
              />
            );
          })}
        </Route>,
      );
    } else {
      routes.push(<Route key={app.id} path={rootPath} element={rootElement} />);
      if (app.subRoutes) {
        for (const sub of app.subRoutes) {
          const subElement = binding.subRouteElements?.[sub.path];
          if (!subElement) continue;
          routes.push(
            <Route
              key={sub.path}
              path={sub.path}
              element={wrapElement(app, binding, subElement)}
            />,
          );
        }
      }
    }

    if (binding.recordElement) {
      // The router ranks a sub route's own address above this one.
      routes.push(<Route key={`record:${app.id}`} path={`${app.basePath}/:slug`} element={binding.recordElement} />);
    }

    if (app.redirects) {
      for (const from of app.redirects) {
        routes.push(
          <Route
            key={`redirect:${from}`}
            path={from}
            element={<Navigate to={app.basePath} replace />}
          />,
        );
      }
    }
  }

  return routes;
}
