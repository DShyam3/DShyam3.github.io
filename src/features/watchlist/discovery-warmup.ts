import type { QueryClient } from '@tanstack/react-query';
import type { Task } from '@/hooks/site-queue';
import { todayLocal } from './watched-when';
import { discoverySeeds, takeTurns, weekIndex, type DiscoverySource } from './discovery';
import { readDiscoverSection, readNewsType } from './discovery-idle';
import {
  discoveryPeople, hasPageHeadroom, historyFilmsQuery, personCreditsQuery, request, seedSources, upcomingQuery, wildcardSources,
} from './discovery-requests';
import { discoverySourceOptions } from './discovery-source-cache';
import { watchlistLibraryQuery } from './library-query';
import { titleDetailsQuery } from './title-details-query';
import { titleKey } from './title-ref';
import { applyRatings, watchlistRatingsQuery } from './ratings-query';
import { buildTasteProfiles, tasteTitles } from './taste-profile';
import { dismissedSuggestionsQuery } from './useDismissedSuggestions';

// Warm only raw pages. Discover still applies current answers, local edits and
// visibility rules when it constructs the grid.
export function recommendationTasks(client: QueryClient, sources: DiscoverySource[], ahead = false): Task[] {
  return sources.map(({ endpoint, params }) => async () => {
    if (!hasPageHeadroom()) return;
    await client.prefetchQuery({
      ...discoverySourceOptions(endpoint, params, async () => {
        const page = await request(endpoint, params);
        return ahead ? { ...page, prepared: true } : page;
      }),
      meta: { warm: true },
    });
  });
}

export async function prepareDiscovery(client: QueryClient, enqueue: (tasks: Task[]) => void) {
  const meta = { warm: true };
  const today = new Date();
  const type = readNewsType();
  const start = todayLocal(today);
  const upcoming = readDiscoverSection() === 'coming_soon';
  const media = (['movie', 'tv'] as const).filter(kind => type === 'all' || type === kind);

  // The library can start title matches while answers load.
  const library = Promise.all([
    client.fetchQuery({ ...watchlistLibraryQuery, meta }),
    client.fetchQuery({ ...watchlistRatingsQuery, meta }),
  ]).then(([{ watchlist, favourites }, ratings]) => {
    const rated = applyRatings(watchlist, ratings);
    // Match the grid's cached credits without fetching details or rebuilding episode lists.
    const titles = client.getQueryData(titleDetailsQuery.queryKey)?.titles;
    const withCredits = titles ? rated.map(item => {
      const credits = titles[titleKey(item)];
      return credits ? { ...item, directors: credits.directors, creators: credits.creators, top_cast: credits.top_cast } : item;
    }) : rated;
    const sources = media.map(kind => seedSources(discoverySeeds(withCredits, favourites, today, kind), 0, kind));
    const tasks = recommendationTasks(client, takeTurns(sources));
    if (!upcoming && type !== 'tv') {
      tasks.push(async () => {
        const rows = await client.fetchQuery({ ...historyFilmsQuery(true), meta });
        const people = discoveryPeople(rows, rated, favourites, weekIndex(today), false).filter(person => person.loved);
        enqueue(people.map(person => () => client.prefetchQuery({ ...personCreditsQuery(person, start), meta })));
      });
    }
    enqueue(tasks);
    return { rated, favourites };
  });
  const [{ rated, favourites }, answers] = await Promise.all([
    library, client.fetchQuery({ ...dismissedSuggestionsQuery, meta }),
  ]);
  const taste = buildTasteProfiles(tasteTitles(rated, favourites, new Map(answers.flatMap(block => block.entries)), true, today));
  const wildcards = media.flatMap(kind => wildcardSources(taste[kind], kind, 0, weekIndex(today)));
  const tasks = recommendationTasks(client, wildcards);
  if (upcoming) {
    const query = upcomingQuery(type, start, taste);
    tasks.unshift(() => client.prefetchInfiniteQuery({ ...query, meta }));
  }
  enqueue(tasks);
}
