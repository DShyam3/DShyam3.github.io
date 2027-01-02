import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { buildCalendarEvents, calendarDateKey } from '@/features/watchlist/calendar';
import { MarkNextEpisode } from '@/features/watchlist/components/MarkNextEpisode';
import { pickForTonight, readTonightSnoozes } from '@/features/watchlist/tonight-picker';
import { useSchedule } from '@/features/watchlist/useSchedule';
import { titleSlug } from '@/features/watchlist/useTitleInAddress';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { WatchlistProvider } from '@/features/watchlist/WatchlistContext';
import { displayTitle } from '@/features/watchlist/watchlist-utils';
import { cn } from '@/lib/utils';
import { TodayCard } from './pieces';
import { tonightOf } from './tonight-title';

function TonightTitle() {
  const { watchlist, favourites, subscribedPlatforms, isEpisodeWatched } = useWatchlist();
  const { schedule } = useSchedule();
  const tonight = useMemo(() => {
    const now = new Date();
    // Watchlist's own plan, pick and "not tonight", so the two pages never disagree.
    const { picks } = pickForTonight({ watchlist, favourites, subscribedPlatforms, snoozedKeys: readTonightSnoozes(), limit: 1, today: now });
    return tonightOf(buildCalendarEvents(schedule, watchlist, isEpisodeWatched, now), picks[0], calendarDateKey(now));
  }, [watchlist, favourites, subscribedPlatforms, schedule, isEpisodeWatched]);
  if (!tonight) return null;
  const { item, detail } = tonight;
  return (
    <TodayCard app="watchlist" title="Watch tonight" to="/watchlist">
      <div className="flex items-center gap-3">
        <Link to={`/watchlist?title=${titleSlug(item)}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span data-section="watchlist" className={cn('aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-md', item.image_url ? 'bg-muted' : 'missing-art')}>
            {item.image_url && <img src={item.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
          </span>
          <span className="min-w-0">
            <span className="line-clamp-3 text-base font-bold [overflow-wrap:anywhere]">{displayTitle(item.title, item.year)}</span>
            <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>
          </span>
        </Link>
        <MarkNextEpisode item={item} icon />
      </div>
    </TodayCard>
  );
}

export const Tonight = () => <WatchlistProvider><TonightTitle /></WatchlistProvider>;
