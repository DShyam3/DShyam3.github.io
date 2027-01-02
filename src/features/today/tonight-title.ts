import type { CalendarEvent } from '@/features/watchlist/calendar';
import type { TonightPick } from '@/features/watchlist/tonight-picker';
import type { WatchlistItem } from '@/features/watchlist/watchlist-types';

export interface Tonight { item: WatchlistItem; detail: string }

/** What is planned for today, else the first pick Watchlist would offer. One title: the rest is a press away. */
export function tonightOf(events: readonly CalendarEvent[], pick: TonightPick | undefined, today: string): Tonight | null {
  const plan = events.find((event) => event.kind === 'plan' && event.date === today && !event.unreleased
    // A plan for one day stays in the calendar once it has been watched.
    && !event.item.watched && event.item.status !== 'Watched' && event.item.status !== 'Completed');
  if (plan) return { item: plan.item, detail: `Planned · ${plan.label}` };
  return pick ? { item: pick.item, detail: pick.reason } : null;
}
