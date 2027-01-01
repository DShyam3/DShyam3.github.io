import type { SearchEntry } from '@/collections/record-search';
import { visibleLibraryFor } from './library-state';
import type { TitleDetails } from './title-details-query';
import { titleKey } from './title-ref';
import { titleSlug } from './useTitleInAddress';
import type { WatchlistItem } from './watchlist-types';

/** Films and shows for the site search: by title and, once the details are loaded, by who made them or is in them. */
export function titleEntries(watchlist: WatchlistItem[] | undefined, details: TitleDetails | undefined, isAdmin: boolean): SearchEntry[] {
  return visibleLibraryFor(watchlist ?? [], isAdmin).map((item) => {
    const detail = details?.titles[titleKey(item)];
    const people = [...(detail?.directors ?? []), ...(detail?.creators ?? []), ...(detail?.top_cast ?? [])].join(', ');
    return {
      key: `/watchlist:${titleKey(item)}`,
      title: item.title,
      subtitle: [item.category === 'TV Shows' ? 'Show' : 'Film', item.year].filter(Boolean).join(' · '),
      app: 'Watchlist',
      to: `/watchlist/library?title=${titleSlug(item)}`,
      texts: [item.title, people],
    };
  });
}
