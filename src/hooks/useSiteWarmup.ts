import { useEffect } from 'react';
import { useIsRestoring, useQueryClient, type FetchQueryOptions } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { collections } from '@/collections/registry';
import type { CollectionRow } from '@/collections/types';
import { collectionQuery } from '@/collections/useCollection';
import { favouriteTitlesQuery } from '@/features/about/FactCards';
import { sectionChunks } from '@/features/finance/section-chunks';
import { tabFromPath } from '@/features/finance/surfaces';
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
import { listsQuery, viewingOrdersQueryOptions } from '@/features/watchlist/viewing-orders-query';
import { prefersSavedData } from '@/lib/idle';
import { financeReading, promoteFinanceReads } from '@/integrations/supabase/write-tracking-fetch';
import { imageCacheQuery, type ImageCacheRow } from '@/lib/images/image-cache';
import { EDUCATION_READ, EXPERIENCE_READ } from './useResume';
import { ABOUT_READ } from './useSiteContent';
import { supabaseTableQuery } from './useSupabaseTable';

import { hasRoute } from '@/apps/manifests';
import { useActiveApp } from '@/apps/useActiveApp';
import { linkChecksQuery } from '@/features/links/LinkCheckStatus';
import { newsQueries } from '@/features/news/useNewsData';
import { siteQueue, type Task } from './site-queue';
import { firstPictures, pictureTasks } from './warm-pictures';
import { frequentPages, recordVisit } from './warm-visits';

const optionalPages = [
  '/watchlist', '/watchlist/discover', '/watchlist/diary', '/watchlist/franchises',
  '/watchlist/favourites', '/watchlist/finished', '/watchlist/facts', '/watchlist/lists', '/',
  ...collections.map(c => c.path).filter(path => path !== '/inventory'), '/news',
];

/** Warm owner destinations once per session. Public visits only signal intent. */
export function useSiteWarmup(requestFinance: (requested: boolean) => void) {
  const client = useQueryClient();
  const { session, isAdmin, isAuthLoading, mfaRequired, confirmedAdmin } = useAuth();
  const userId = session?.user.id;
  const owner = Boolean(userId && isAdmin && confirmedAdmin);
  const restoring = useIsRestoring();
  const app = useActiveApp();
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const eligible = !!app && hasRoute(app, path);
  const ready = eligible && !restoring && !isAuthLoading && !mfaRequired && (!isAdmin || owner);

  useEffect(() => {
    if (ready && owner && path.startsWith('/finance')) promoteFinanceReads();
  }, [ready, owner, path]);

  useEffect(() => {
    if (!ready || !owner || !userId || !optionalPages.includes(path) || prefersSavedData()) return;
    const timer = setTimeout(() => {
      if (!document.hidden) recordVisit(userId, optionalPages, path);
    }, 1000);
    return () => clearTimeout(timer);
  }, [ready, owner, userId, path]);

  useEffect(() => {
    if (!ready) return;
    const queue = siteQueue(() => {
      const current = location.pathname;
      if (current.startsWith('/finance') && financeReading()) return true;
      // The Library uses fetchQuery without an observer, so active queries miss it.
      if (current.startsWith('/watchlist')) {
        const library = client.getQueryState(watchlistLibraryQuery.queryKey);
        if (library?.status === 'pending' && library.fetchStatus === 'fetching') return true;
      }
      return discoveryLoading(client, current) ||
        client.isFetching({ type: 'active', predicate: query => query.state.status === 'pending' }) > 0;
    });
    let stopped = false;
    const read = (options: FetchQueryOptions): Task => () => client.prefetchQuery({ ...options, meta: { ...options.meta, warm: true } });
    const chunks: Record<string, Task[]> = {
      '/watchlist/library': [() => import('@/features/watchlist/WatchlistPage')],
      '/watchlist/favourites': [() => import('@/features/watchlist/pages/WatchlistFavourites')],
      '/watchlist/finished': [() => import('@/features/watchlist/pages/WatchlistFinished')],
      '/watchlist/diary': [() => import('@/features/watchlist/pages/WatchlistDiary')],
      '/watchlist/franchises': [() => import('@/features/watchlist/pages/WatchlistFranchises')],
      '/watchlist/lists': [() => import('@/features/watchlist/pages/WatchlistLists')],
      '/watchlist/facts': [() => import('@/features/watchlist/pages/WatchlistFacts')],
      '/thoughts/year-in-hours': [() => import('@/features/thoughts/YearInHoursPage'), () => import('@/features/thoughts/YearInHours')],
      '/thoughts/money-hub': [() => import('@/features/thoughts/MoneyHubPage'), () => import('@/features/thoughts/MoneyHub')],
    };
    const library = [read(watchlistLibraryQuery), read(watchlistRatingsQuery)];
    const parts = read(collectionPartsQuery);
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
        () => import('@/features/travel/globe/DotMatrixGlobe').then(m => m.warmGlobeData()),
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
      tasks['/watchlist/lists'] = [...library, read(listsQuery)];
      const answers = read(dismissedSuggestionsQuery);
      tasks['/watchlist/franchises'].push(answers);
      tasks['/watchlist/discover'].push(answers, read(notSeenQuery), async () => {
        const { prepareDiscovery } = await import('@/features/watchlist/discovery-warmup');
        if (stopped) return;
        await prepareDiscovery(client, picks => queue.add(picks, location.pathname.startsWith('/watchlist') ? 'background' : 'idle'));
      });
    }
    const destination = (path: string) => {
      if (owner && path.startsWith('/finance/')) {
        const [, , surface, section] = path.split('/');
        return [...tasks['/finance'], sectionChunks[tabFromPath(surface, section)]];
      }
      const data = tasks[path] ?? (path.startsWith('/watchlist/') ? library : []);
      return [...(chunks[path] ?? []), ...data];
    };
    const intent = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin || link.hasAttribute('download')) return;
      if (link.pathname !== location.pathname && !prefersSavedData()) queue.add(destination(link.pathname), 'intent');
    };
    document.addEventListener('pointerover', intent);
    document.addEventListener('pointerdown', intent);
    document.addEventListener('focusin', intent);

    let timer: ReturnType<typeof setTimeout> | undefined;
    if (owner && userId) {
      timer = setTimeout(() => {
        const current = location.pathname.replace(/\/$/, '') || '/';
        queue.add([
          ...destination(current),
          ...tasks['/finance'], ...destination('/watchlist/library'), ...tasks['/travel'], ...tasks['/inventory'],
          ...(current.startsWith('/watchlist') ? destination('/watchlist/discover') : []),
          ...frequentPages(userId, optionalPages).flatMap(destination),
        ]);
        // Every collection's list, then the pictures their pages open on, then the rest. In this order a slow
        // picture holds up no list.
        queue.add([...collections.flatMap(config => tasks[config.path]), async () => {
          const copies = client.getQueryData<ImageCacheRow[]>(imageCacheQuery.queryKey) ?? [];
          queue.add(pictureTasks(collections.flatMap(config =>
            firstPictures(config, client.getQueryData<CollectionRow[]>(collectionQuery(config).queryKey) ?? [], copies))), 'idle');
          queue.add([...optionalPages.flatMap(destination), ...Object.values(sectionChunks), () => import('@/features/dev/DevPage')], 'idle');
        }], 'idle');
      }, 180);
    }
    return () => {
      stopped = true;
      clearTimeout(timer);
      queue.stop();
      document.removeEventListener('pointerover', intent);
      document.removeEventListener('pointerdown', intent);
      document.removeEventListener('focusin', intent);
    };
  }, [client, ready, userId, owner, requestFinance]);
}
