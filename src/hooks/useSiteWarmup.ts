import { useEffect } from 'react';
import { useIsRestoring, useQueryClient, type FetchQueryOptions } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { collections } from '@/collections/registry';
import { collectionQuery } from '@/collections/useCollection';
import { favouriteTitlesQuery } from '@/components/home/FactCards';
import { sectionChunks } from '@/features/finance/section-chunks';
import { bankSyncLogQuery } from '@/features/finance/useBankSyncLog';
import { merchantLogosQuery } from '@/features/finance/useMerchantLogos';
import { trueLayerConnectionQuery } from '@/features/finance/useTrueLayer';
import { travelJournalQuery } from '@/features/travel/useTravelJournal';
import { visitedCitiesQuery } from '@/features/travel/useVisitedCities';
import { visitedCountriesQuery } from '@/features/travel/useVisitedCountries';
import { collectionPartsQuery } from '@/features/watchlist/collection-parts-query';
import { diaryQueryOptions } from '@/features/watchlist/diary-query';
import { dismissedSuggestionsQuery } from '@/features/watchlist/useDismissedSuggestions';
import { notSeenQuery } from '@/features/watchlist/useNotSeen';
import { discoveryLoading } from '@/features/watchlist/discovery-idle';
import { watchlistLibraryQuery } from '@/features/watchlist/library-query';
import { watchlistRatingsQuery } from '@/features/watchlist/ratings-query';
import { scheduleQuery } from '@/features/watchlist/useSchedule';
import {
  pinnedTitleQuery,
  recentAnnouncementsQuery,
  recentEpisodesQuery,
  recentMoviesQuery,
  upcomingEpisodesQuery,
  upcomingMoviesQuery,
  watchlistEventsQuery,
} from '@/features/watchlist/useWatchlistNews';
import { viewingOrdersQueryOptions } from '@/features/watchlist/viewing-orders-query';
import { prefersSavedData } from '@/lib/idle';
import { imageCacheQuery, storedImageUrl, type ImageCacheRow } from '@/lib/images/image-cache';
import { EDUCATION_READ, EXPERIENCE_READ } from './useResume';
import { ABOUT_READ } from './useSiteContent';
import { supabaseTableQuery } from './useSupabaseTable';

import { useActiveApp } from '@/apps/useActiveApp';
import { inventoryCollection, type InventoryRow } from '@/collections/inventory';
import { linkChecksQuery } from '@/collections/components/LinkCheckStatus';
import { newsQueries } from '@/features/news/useNewsData';
import { isInEdc } from '@/features/inventory/edc/categories';
import { siteQueue, type Task } from './site-queue';

/** Warm owner destinations once per session. Public visits only signal intent. */
export function useSiteWarmup(requestFinance: (requested: boolean) => void) {
  const client = useQueryClient();
  const { session, isAdmin, isAuthLoading, mfaRequired, confirmedAdmin } = useAuth();
  const userId = session?.user.id;
  const owner = Boolean(userId && isAdmin && confirmedAdmin);
  const restoring = useIsRestoring();
  const app = useActiveApp();
  const eligible = !!app && (app.wildcard || app.basePath === window.location.pathname.replace(/\/$/, '') ||
    (app.basePath === '/' && window.location.pathname === '/') || app.subRoutes?.some(route => route.path === window.location.pathname) === true);

  useEffect(() => {
    if (!eligible || restoring || isAuthLoading || mfaRequired || (isAdmin && !owner) || prefersSavedData()) return;
    const queue = siteQueue();
    let stopped = false;
    const read = (options: FetchQueryOptions): Task => () => client.prefetchQuery({ ...options, meta: { ...options.meta, warm: true } });
    const chunks: Record<string, Task[]> = {
      '/watchlist/library': [() => import('@/features/watchlist/WatchlistPage')],
      '/watchlist/favourites': [() => import('@/pages/WatchlistFavourites')],
      '/watchlist/finished': [() => import('@/pages/WatchlistFinished')],
      '/watchlist/diary': [() => import('@/pages/WatchlistDiary')],
      '/watchlist/franchises': [() => import('@/pages/WatchlistFranchises')],
      '/watchlist/facts': [() => import('@/pages/WatchlistFacts')],
      '/thoughts/year-in-hours': [() => import('@/pages/YearInHours'), () => import('@/features/thoughts/YearInHours')],
      '/thoughts/money-hub': [() => import('@/pages/MoneyHub'), () => import('@/features/thoughts/MoneyHub')],
    };
    const library = [read(watchlistLibraryQuery), read(watchlistRatingsQuery)];
    const parts = read(collectionPartsQuery);
    const inventory = collectionQuery(inventoryCollection);
    const images = read(imageCacheQuery as FetchQueryOptions);
    const tasks: Record<string, Task[]> = {
      '/': [
        read(supabaseTableQuery('site_content', EXPERIENCE_READ)),
        read(supabaseTableQuery('site_content', EDUCATION_READ)),
        read(supabaseTableQuery('site_content', ABOUT_READ)),
        read(favouriteTitlesQuery),
      ],
      '/travel': [
        () => import('@/features/travel/TravelPage'),
        read(visitedCountriesQuery), read(visitedCitiesQuery),
        read(travelJournalQuery(userId, owner)),
        () => import('@/components/dot-matrix/DotMatrixGlobe').then(m => m.warmGlobeData()),
      ],
      '/watchlist': [
        ...library,
        read(scheduleQuery), read(pinnedTitleQuery), read(recentEpisodesQuery(30)), read(recentMoviesQuery(30)),
        read(upcomingEpisodesQuery), read(upcomingMoviesQuery), read(watchlistEventsQuery(30)), read(recentAnnouncementsQuery(30)),
      ],
      '/watchlist/discover': [...library, parts],
      '/watchlist/diary': [...library, read(diaryQueryOptions)],
      '/watchlist/franchises': [...library, parts, read(viewingOrdersQueryOptions)],
      '/news': [() => import('@/features/news/NewsPage'), ...newsQueries.map(read)],
    };
    for (const config of collections) {
      if (owner || !config.adminOnly) tasks[config.path] = [read(collectionQuery(config))];
    }
    tasks['/inventory'].push(images);
    tasks['/links'].push(images);
    tasks['/news'].push(...tasks['/inventory'].slice(0, 1));

    if (owner) {
      tasks['/finance'] = [
        async () => requestFinance(true),
        sectionChunks.dashboard,
        async () => {
          const status = await client.fetchQuery({ ...trueLayerConnectionQuery, meta: { warm: true } });
          if (status?.connections?.length) queue.add([read(bankSyncLogQuery as FetchQueryOptions)]);
        },
        read(merchantLogosQuery),
      ];
      tasks['/links'].push(read(linkChecksQuery));
      const answers = read(dismissedSuggestionsQuery);
      tasks['/watchlist/franchises'].push(answers);
      tasks['/watchlist/discover'].push(answers, read(notSeenQuery), async () => {
        const { prepareDiscovery } = await import('@/features/watchlist/discovery-warmup');
        if (stopped) return;
        await prepareDiscovery(client, picks => queue.add(picks, location.pathname.startsWith('/watchlist')));
      });
    }
    const destination = (path: string) => {
      if (owner && path.startsWith('/finance/')) {
        const section = Object.entries(sectionChunks).find(([key]) => path.endsWith('/' + key));
        return [...tasks['/finance'], ...(section ? [section[1]] : [])];
      }
      const data = tasks[path] ?? (path.startsWith('/watchlist/') ? library : []);
      return [...(chunks[path] ?? []), ...data];
    };
    const intent = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin || link.hasAttribute('download')) return;
      if (link.pathname !== location.pathname) queue.add(destination(link.pathname), true);
    };
    document.addEventListener('pointerover', intent);
    document.addEventListener('pointerdown', intent);
    document.addEventListener('focusin', intent);

    let timer: ReturnType<typeof setTimeout> | undefined;
    if (owner) {
      const path = location.pathname;
      const start = performance.now();
      const warm = () => {
        // Discover's first picks can need multiple round trips on a slow connection.
        if (discoveryLoading(client, location.pathname) || (performance.now() - start < 1200 && client.isFetching({ type: 'active' }))) {
          timer = setTimeout(warm, 100);
          return;
        }
        queue.add([
          ...(path.startsWith('/watchlist') ? destination('/watchlist/discover') : []),
          ...tasks['/finance'], ...tasks['/travel'], ...tasks['/inventory'],
          ...(path.startsWith('/watchlist/') ? destination(path) : []),
          ...destination('/watchlist/library'), ...tasks['/watchlist'], ...destination('/watchlist/discover'),
          ...destination('/watchlist/diary'), ...destination('/watchlist/franchises'),
          ...tasks['/'], ...collections.flatMap(c => tasks[c.path] ?? []),
          ...tasks['/news'], ...Object.values(sectionChunks),
          ...Object.entries(chunks).flatMap(([url, imports]) => url.startsWith('/watchlist/') ? imports : []),
          async () => {
            const rows = client.getQueryData<InventoryRow[]>(inventory.queryKey) ?? [];
            const cache = client.getQueryData<ImageCacheRow[]>(imageCacheQuery.queryKey) ?? [];
            const paths = new Map(cache.map(r => [r.source_url, r.storage_path]));
            for (const row of rows.filter(isInEdc).slice(0, 4)) {
              const copy = row.image && paths.get(row.image);
              if (!copy) continue;
              const image = new Image();
              image.fetchPriority = 'low';
              image.src = storedImageUrl(copy);
            }
          },
        ]);
      };
      timer = setTimeout(warm, 180);
    }
    return () => {
      stopped = true;
      clearTimeout(timer);
      queue.stop();
      document.removeEventListener('pointerover', intent);
      document.removeEventListener('pointerdown', intent);
      document.removeEventListener('focusin', intent);
    };
  }, [client, eligible, userId, owner, isAdmin, restoring, isAuthLoading, mfaRequired, requestFinance]);
}
