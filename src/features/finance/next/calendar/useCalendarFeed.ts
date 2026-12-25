import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SITE } from '@/config/site';
import { useAuth } from '@/contexts/AuthContext';
import { calendarFile, feedEvents } from '@/lib/finance/calendar-feed';
import { addMonths, epochDay, isoOfEpochDay, toISODate } from '@/lib/finance/dates';
import { listFeeds, refreshFeed } from '../../calendar-feed-storage';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForSurface } from '../../surfaces';
import { useThings } from '../links/context';
import { keyOf } from '../links/things';

/** As far as the calendar itself steps. */
const MONTHS = 12;
/** Several changes in a row are one new file. */
const SETTLE_MS = 3000;
/** What each file last had, so the same one is not sent again. */
const sent = new Map<string, string>();

export function useCalendarFeed() {
  const { isAdmin } = useAuth();
  const { profileId, unloaded, loadingDb, recurringDataReady } = useFinanceData();
  const { links } = useThings();
  const queryKey = ['finance', 'calendar-feed', profileId];
  const feeds = useQuery({ queryKey, queryFn: () => listFeeds(profileId!), enabled: isAdmin && Boolean(profileId), staleTime: Infinity });
  // A list that did not load would empty the owner's calendar.
  const ready = isAdmin && !loadingDb && recurringDataReady && unloaded.length === 0;

  const write = useCallback(() => {
    const today = toISODate(new Date());
    const month = today.slice(0, 7);
    const last = isoOfEpochDay(epochDay(`${addMonths(month, MONTHS)}-01`)! - 1);
    const events = feedEvents(links().days(`${month}-01`, last), id => links().brief(keyOf('bill', id))?.name);
    return calendarFile(events, today, date => `${SITE.url}${pathForSurface('home')}?day=${date}`);
  }, [links]);

  return { profileId, paths: feeds.data, failed: feeds.isError, ready, write, queryKey };
}

/** Keeps the file a calendar app reads up to date while Finance is open. Draws nothing. */
export function CalendarFeedKeeper() {
  const { profileId, paths, ready, write, queryKey } = useCalendarFeed();
  const client = useQueryClient();
  const path = paths?.[0];
  const key = JSON.stringify(queryKey);
  useEffect(() => {
    if (!profileId || !path || !ready) return;
    const timer = window.setTimeout(() => {
      const text = write();
      if (sent.get(path) === text) return;
      sent.set(path, text);
      refreshFeed(profileId, path, text).catch(() => {
        // Offline, or replaced on another device: look again, and the next change or visit sends it.
        sent.delete(path);
        void client.invalidateQueries({ queryKey: JSON.parse(key) as unknown[] });
      });
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [profileId, path, ready, write, client, key]);
  return null;
}
