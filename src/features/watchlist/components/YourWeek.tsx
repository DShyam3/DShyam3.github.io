import { useState, type ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Film, Tv } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import type { ScheduleItem as ScheduleEntry } from '@/features/watchlist/useSchedule';
import type { WatchlistItem } from '@/features/watchlist/useWatchlist';
import { isSameTitle } from '@/features/watchlist/title-ref';
import { buildCalendarEvents, calendarDateKey, calendarWeekStart, type CalendarEvent } from '@/features/watchlist/calendar';
import { ScheduleItem } from './ScheduleItem';
import { SmartScheduleDialog } from './SmartScheduleDialog';
import { WatchlistDetailDialog } from './WatchlistDetailDialog';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { cn } from '@/lib/utils';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const DECLINED_RELEASES_KEY = 'watchlist:declined-releases:v1';
type ScheduleActions = Pick<ComponentProps<typeof ScheduleItem>, 'removeFromSchedule' | 'updateScheduleDay' | 'toggleEpisodeWatched' | 'isEpisodeWatched' | 'isSeasonWatched' | 'getAutoStatus' | 'addToSchedule' | 'isInSchedule'>;

interface YourWeekProps extends ScheduleActions {
  schedule: ScheduleEntry[];
  watchlist: WatchlistItem[];
  loading: boolean;
  declined?: string[];
  onDeclineChange?: (ids: string[]) => void;
}

export function readDeclinedReleases(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DECLINED_RELEASES_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string' && id.startsWith('suggestion:')) : [];
  } catch { return []; }
}

export function YourWeek({ schedule, watchlist, loading, declined: controlledDeclined, onDeclineChange, ...actions }: YourWeekProps) {
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState(() => new Date());
  const [pickedDayKey, setPickedDayKey] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [scheduleEvent, setScheduleEvent] = useState<CalendarEvent | null>(null);
  const [localDeclined, setLocalDeclined] = useState<string[]>(readDeclinedReleases);
  const declined = controlledDeclined ?? localDeclined;
  const [declineError, setDeclineError] = useState('');
  const saveDeclined = (ids: string[]) => {
    try {
      localStorage.setItem(DECLINED_RELEASES_KEY, JSON.stringify(ids));
      setLocalDeclined(ids);
      onDeclineChange?.(ids);
      setDeclineError('');
    } catch {
      setDeclineError('Could not save your choice. Allow browser storage and try again.');
    }
  };
  const declineRelease = (event: CalendarEvent) => saveDeclined([...new Set([...declined, event.id])]);
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const today = new Date();
  const todayKey = calendarDateKey(today);
  const events = buildCalendarEvents(schedule, watchlist, actions.isEpisodeWatched, today)
    .filter((event) => event.kind === 'plan' || !declined.includes(event.id));
  const selectedItem = selectedEvent && (watchlist.find((item) => isSameTitle(item, selectedEvent.item)) ?? selectedEvent.item);

  const datesFrom = (start: Date, count: number) => Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    return date;
  });
  const weekDates = datesFrom(calendarWeekStart(anchor), 7);
  const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const monthEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const monthGridStart = calendarWeekStart(monthStart);
  const monthGridEnd = calendarWeekStart(monthEnd);
  monthGridEnd.setDate(monthGridEnd.getDate() + 6);
  const monthDates: Date[] = [];
  for (const date = new Date(monthGridStart); date <= monthGridEnd; date.setDate(date.getDate() + 1)) monthDates.push(new Date(date));
  const inMonth = (date: Date) => date.getMonth() === anchor.getMonth() && date.getFullYear() === anchor.getFullYear();
  const monthHasEvents = events.some((event) => event.date >= calendarDateKey(monthStart) && event.date <= calendarDateKey(monthEnd));
  const releaseCaption = (event: CalendarEvent) => event.releaseDate
    ? `${event.unreleased ? 'Releases' : 'Released'} ${new Date(`${event.releaseDate}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : 'Release date unknown';

  // A suggestion sits on its release day, which is today or later
  // (calendar.ts), so its status is "Out today" or "Not out yet" -- said in
  // words, not only by dimming the card.
  const suggestionStatus = (event: CalendarEvent) => (event.unreleased ? 'Not out yet' : 'Out today');

  // One segment per event, split from the next by a hairline: the card, then
  // its own captions, then its actions -- so a caption can never read as the
  // heading of the card below it. An unreleased event dims only its artwork
  // and mutes its title (fading the whole card took text below 4.5:1);
  // captions and actions keep full contrast.
  const unreleasedClass = 'text-muted-foreground [&_img]:opacity-60';
  const renderEvent = (event: CalendarEvent) => (
    <div key={event.id} className="min-w-0 space-y-2 py-3 first:pt-0 last:pb-0">
      {event.kind === 'plan' && event.schedule ? (
        <div className={cn(event.unreleased && unreleasedClass)}>
          <ScheduleItem {...actions} item={event.item} scheduleItem={event.schedule} updateScheduleDay={event.schedule.mode === 'date' ? undefined : actions.updateScheduleDay} />
        </div>
      ) : (
        <button
          type="button"
          aria-label={`${event.item.title}, suggested release, ${event.label}, ${suggestionStatus(event).toLowerCase()}`}
          className={cn('schedule-card block w-full min-w-0 rounded-md border border-dashed border-border p-2 text-left transition-colors duration-200 hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', event.unreleased && unreleasedClass)}
          onClick={() => setSelectedEvent(event)}
        >
          <span className="schedule-card-row flex min-w-0 items-center gap-2">
            <span className="flex h-10 w-8 flex-shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
              {event.item.image_url
                ? <img src={event.item.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                : event.item.category === 'TV Shows' ? <Tv className="h-3 w-3 opacity-40" /> : <Film className="h-3 w-3 opacity-40" />}
            </span>
            <span className="schedule-card-text line-clamp-2 min-w-0 flex-1 break-words text-xs font-medium leading-tight" title={event.item.title}>{event.item.title}</span>
          </span>
        </button>
      )}
      <div className="space-y-1 px-2 text-xs text-muted-foreground">
        <p>{event.kind === 'plan' ? 'Planned' : 'Suggested'} · {event.label}</p>
        <p>{event.kind === 'plan' ? releaseCaption(event) : suggestionStatus(event)}</p>
      </div>
      {event.kind === 'suggestion' && (
        <div className="flex flex-wrap items-center gap-x-3 px-2">
          {actions.addToSchedule && <Button variant="link" size="sm" className="px-0 text-xs" aria-label={`Add to schedule: ${event.item.title}, ${event.label}`} onClick={() => setScheduleEvent(event)}>Add to schedule</Button>}
          <Button variant="link" size="sm" className="px-0 text-xs text-muted-foreground hover:text-foreground" aria-label={`Decline suggested release: ${event.item.title}, ${event.label}`} onClick={() => declineRelease(event)}>Decline</Button>
        </div>
      )}
    </div>
  );

  const emptyMessage = (period: string) => (
    <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
      <p>No plans or suggested releases {period}. Add a title from News or Library.</p>
      <Button asChild variant="link" className="mt-1 h-auto px-0"><Link to="/watchlist/library">Browse your library</Link></Button>
    </div>
  );

  const renderAgenda = (dates: Date[], compact = false, month = false) => {
    if (!dates.some((date) => events.some((event) => event.date === calendarDateKey(date)))) return emptyMessage(month ? 'this month' : 'this week');
    const weekGrid = !compact && !month;
    return (
      <div className={cn('news-agenda grid grid-cols-1 gap-2', weekGrid && 'news-agenda-week')}>
        {dates.map((date) => {
          const key = calendarDateKey(date);
          const dayEvents = events.filter((event) => event.date === key);
          const isToday = key === todayKey;
          if ((compact && !isToday || month) && dayEvents.length === 0) return null;
          return (
            <div key={key} className={cn('grid min-w-0 gap-2 rounded-lg border p-3', compact ? 'grid-cols-1' : 'grid-cols-[6rem_minmax(0,1fr)]', weekGrid && 'news-agenda-day', isToday ? 'border-primary/50 bg-primary/5' : 'border-border/60 bg-card/40')}>
              {/* Compact: "Wed 11 Nov" reads as one label, Today at the end. */}
              <div className={cn('flex gap-1 text-sm', compact ? 'flex-row flex-wrap items-baseline gap-x-2' : 'flex-col', weekGrid && 'news-agenda-day-head')}>
                <span className="font-medium">{date.toLocaleDateString('en-GB', { weekday: 'short' })}{isToday && !compact && <>{' '}<span className="text-xs text-primary">Today</span></>}</span>
                <span className="text-xs text-muted-foreground">{date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                {isToday && compact && <span className="ml-auto text-xs text-primary">Today</span>}
              </div>
              <div className="min-w-0 divide-y divide-border/50">
                {dayEvents.length === 0 && <p className="text-xs text-muted-foreground">No plans</p>}
                {dayEvents.map(renderEvent)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const navigate = (direction: number) => {
    setPickedDayKey(null);
    setAnchor((current) => view === 'month'
      ? new Date(current.getFullYear(), current.getMonth() + direction, 1)
      : new Date(current.getFullYear(), current.getMonth(), current.getDate() + direction * 7));
  };

  const weekKeys = weekDates.map(calendarDateKey);
  const activeDayKey =
    pickedDayKey && weekKeys.includes(pickedDayKey)
      ? pickedDayKey
      : weekKeys.includes(todayKey)
        ? todayKey
        : weekKeys.find((k) => events.some((e) => e.date === k)) ?? weekKeys[0];
  const activeDate = weekDates.find((d) => calendarDateKey(d) === activeDayKey) ?? weekDates[0];
  const activeDayEvents = events.filter((event) => event.date === activeDayKey);

  const renderInteractiveWeek = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-7 gap-2" role="group" aria-label="Days of the week">
        {weekDates.map((date) => {
          const key = calendarDateKey(date);
          const count = events.filter((e) => e.date === key).length;
          const isToday = key === todayKey;
          const isSelected = key === activeDayKey;
          const dotCount = Math.min(count, 3);
          const label = `${date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}${isToday ? ' (Today)' : ''}: ${count === 0 ? 'no plans' : `${count} ${count === 1 ? 'item' : 'items'}`}`;

          return (
            <button
              key={key}
              type="button"
              aria-label={label}
              aria-pressed={isSelected}
              onClick={() => setPickedDayKey(key)}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isSelected
                  ? 'border-primary bg-primary/10 shadow-sm'
                  : count > 0
                    ? 'border-border/80 bg-card/80 [@media(hover:hover)_and_(pointer:fine)]:hover:border-primary/50 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-card'
                    : 'border-border/50 bg-card/40 [@media(hover:hover)_and_(pointer:fine)]:hover:border-border [@media(hover:hover)_and_(pointer:fine)]:hover:bg-card/70',
              )}
            >
              <span
                className={cn(
                  'font-mono text-xs',
                  isSelected || isToday ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {date.toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}
              </span>
              <span
                className={cn(
                  'inline-flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums',
                  isToday
                    ? 'bg-primary text-primary-foreground'
                    : isSelected
                      ? 'bg-foreground text-background'
                      : 'text-foreground',
                )}
              >
                {date.getDate()}
              </span>
              <span className="flex h-2 items-center justify-center gap-1" aria-hidden="true">
                {dotCount > 0 ? (
                  Array.from({ length: dotCount }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        isSelected || isToday ? 'bg-primary' : 'bg-primary/70',
                      )}
                    />
                  ))
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-transparent" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-2 rounded-xl border border-border/60 bg-card/70 p-4">
        <div className="flex items-baseline justify-between gap-2 border-b border-border/40 pb-2">
          <p className="font-serif text-sm font-semibold text-foreground">
            {activeDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
            {activeDayKey === todayKey && (
              <span className="ml-2 font-mono text-xs font-medium text-primary">Today</span>
            )}
          </p>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {activeDayEvents.length === 0
              ? 'No plans'
              : `${activeDayEvents.length} ${activeDayEvents.length === 1 ? 'item' : 'items'}`}
          </span>
        </div>
        {activeDayEvents.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">
            Nothing planned or releasing on this day. Tap another day with a dot above to preview it.
          </p>
        ) : (
          <div className="min-w-0 divide-y divide-border/50">
            {activeDayEvents.map(renderEvent)}
          </div>
        )}
      </div>
    </div>
  );

  const calendarToolbar = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div
        className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/60 p-1"
        role="group"
        aria-label="Calendar view"
      >
        <button
          type="button"
          aria-pressed={view === 'week'}
          onClick={() => setView('week')}
          className={cn(
            't-press inline-flex h-8 items-center rounded-full px-3 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            view === 'week'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
          )}
        >
          Week
        </button>
        <button
          type="button"
          aria-pressed={view === 'month'}
          onClick={() => setView('month')}
          className={cn(
            't-press inline-flex h-8 items-center rounded-full px-3 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            view === 'month'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
          )}
        >
          Month
        </button>
      </div>
      <p className="font-mono text-sm font-medium text-foreground" aria-live="polite">{view === 'week' ? `Week of ${weekDates[0].toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : anchor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</p>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label={`Previous ${view}`} onClick={() => navigate(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" className="rounded-full" onClick={() => { setPickedDayKey(null); setAnchor(new Date()); }}>{view === 'week' ? 'This week' : 'This month'}</Button>
        <Button variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label={`Next ${view}`} onClick={() => navigate(1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );

  const inlineCalendarBody = loading ? (
    <p role="status" className="text-sm text-muted-foreground">Loading your schedule…</p>
  ) : view === 'week' ? (
    renderInteractiveWeek()
  ) : (
    <>
      <div className="md:hidden">{renderAgenda(monthDates.filter(inMonth), false, true)}</div>
      <div className="hidden space-y-3 md:block">
        <div className="grid grid-cols-7 gap-2">
          {DAYS.map((day) => <p key={day} className="px-2 text-xs font-medium text-muted-foreground">{day.slice(0, 3)}</p>)}
          {monthDates.map((date) => {
            const key = calendarDateKey(date);
            return (
              <div key={key} className={cn('min-h-24 min-w-0 space-y-1 rounded-lg border p-2', key === todayKey ? 'border-primary/50 bg-primary/5' : 'border-border/60 bg-card/40', !inMonth(date) && 'bg-muted/30')}>
                <p className={cn('text-xs', !inMonth(date) && 'text-muted-foreground')}><time dateTime={key}>{date.getDate()}</time>{key === todayKey && <span className="ml-1 text-primary">Today</span>}</p>
                {events.filter((event) => event.date === key).map((event) => (
                  <div key={event.id}>
                    <Button variant="ghost" className={cn('h-auto w-full flex-col items-start gap-1 rounded-md px-1 py-2 text-left whitespace-normal', event.kind === 'suggestion' && 'border border-dashed border-border', event.unreleased && unreleasedClass)} aria-label={`${event.item.title}, ${event.kind === 'plan' ? 'planned' : 'suggested release'}, ${event.label}, ${key}${event.unreleased ? ', not out yet' : ''}`} onClick={() => setSelectedEvent(event)}>
                      <span className="line-clamp-2 w-full break-words text-xs font-medium" title={event.item.title}>{event.item.title}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground" title={event.label}>{event.kind === 'plan' ? 'Planned' : 'Suggested'} · {event.label}{event.unreleased && ' · Not out yet'}</span>
                    </Button>
                    {event.kind === 'suggestion' && <Button variant="ghost" size="sm" className="text-xs" aria-label={`Decline suggested release: ${event.item.title}, ${event.label}`} onClick={() => declineRelease(event)}>Decline</Button>}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        {!monthHasEvents && emptyMessage('this month')}
      </div>
    </>
  );

  const calendarBody = loading ? (
    <p role="status" className="text-sm text-muted-foreground">Loading your schedule…</p>
  ) : view === 'week' ? (
    renderAgenda(weekDates)
  ) : inlineCalendarBody;

  return (
    <section id="your-week" className="news-pane news-pane-your-week col-span-full flex min-h-0 min-w-0 flex-col scroll-mt-4 space-y-3" tabIndex={0} role="region" aria-label="Your week calendar">
      <div className="news-pane-heading flex shrink-0 flex-wrap items-center justify-between gap-2">
        <DotMatrixText text="YOUR CALENDAR" size="xs" />
        <Button variant="outline" size="sm" onClick={() => setExpanded(true)}><CalendarDays className="h-4 w-4" />Full screen</Button>
      </div>
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-2">
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">Plans and suggested releases</summary>
          <p className="mt-2">Weekly entries plan one episode a week. Unknown dates are not guessed.</p>
          <p className="mt-2">Declined suggestions are kept in this browser.</p>
        </details>
        {declined.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-auto shrink-0 px-2 py-1 font-mono text-xs text-muted-foreground hover:text-foreground"
            onClick={() => saveDeclined([])}
          >
            Restore declined ({declined.length})
          </Button>
        )}
      </div>
      {declineError && <p role="alert" className="shrink-0 text-xs text-destructive">{declineError}</p>}
      <div className="shrink-0">{calendarToolbar}</div>
      <div
        role="region"
        aria-label={`${view === 'week' ? 'Week' : 'Month'} calendar`}
        className={cn(
          'your-week-container your-week-scroll min-h-0',
          view === 'month' && 'max-h-[45dvh] overflow-y-auto app-scroll pr-1',
        )}
      >
        {inlineCalendarBody}
      </div>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden sm:max-w-[min(96vw,100rem)]">
          <DialogHeader className="shrink-0">
            <DialogTitle>Your calendar</DialogTitle>
            <DialogDescription>Weekly entries plan one episode a week. Suggestions need adding first.</DialogDescription>
          </DialogHeader>
          <div className="shrink-0">{calendarToolbar}</div>
          <div className="your-week-container min-h-0 overflow-y-auto" role="region" aria-label={`${view === 'week' ? 'Week' : 'Month'} calendar`} tabIndex={0}>
            {calendarBody}
          </div>
        </DialogContent>
      </Dialog>
      {selectedEvent && selectedItem && <WatchlistDetailDialog
        open
        onOpenChange={(open) => { if (!open) setSelectedEvent(null); }}
        item={selectedItem}
        status={actions.getAutoStatus(selectedItem)}
        isScheduled={actions.isInSchedule(selectedItem)}
        onSchedule={actions.addToSchedule ? () => setScheduleEvent(selectedEvent) : undefined}
        onRemoveFromSchedule={selectedEvent.schedule && actions.removeFromSchedule ? () => askDelete({
          name: selectedItem.title,
          title: 'Remove from schedule',
          confirmLabel: 'Remove',
          description: `Remove "${selectedItem.title}" from your schedule? The title stays on your watchlist.`,
          onConfirm: () => { actions.removeFromSchedule?.(selectedEvent.schedule!.id); setSelectedEvent(null); },
        }) : undefined}
        toggleEpisodeWatched={actions.toggleEpisodeWatched}
        isEpisodeWatched={actions.isEpisodeWatched}
        isSeasonWatched={actions.isSeasonWatched}
      />}
      {scheduleEvent && <SmartScheduleDialog
        open
        onOpenChange={(open) => { if (!open) setScheduleEvent(null); }}
        title={scheduleEvent.item.title}
        releaseDate={scheduleEvent.releaseDate}
        defaultMode={scheduleEvent.item.category === 'TV Shows' ? 'weekly' : 'date'}
        onAdd={(day, date, mode) => {
          actions.addToSchedule?.({ watchlistItemId: scheduleEvent.item.id, title: scheduleEvent.item.title, category: scheduleEvent.item.category, image_url: scheduleEvent.item.image_url, day, mode, scheduledDate: mode === 'date' ? date : undefined });
          setScheduleEvent(null);
          setSelectedEvent(null);
        }}
      />}
      {deleteDialog}
    </section>
  );
}

/**
 * This week at a glance, for the closed "Your week" bar: one cell per day,
 * up to two posters and a "+N" for the rest. Read-only -- the full calendar
 * behind the bar is where anything changes.
 */
export function WeekStrip({ schedule, watchlist, isEpisodeWatched, declined: controlledDeclined }: {
  schedule: ScheduleEntry[];
  watchlist: WatchlistItem[];
  isEpisodeWatched: (showId: string, season: number, episode: number) => boolean;
  declined?: string[];
}) {
  const today = new Date();
  const todayKey = calendarDateKey(today);
  const declined = controlledDeclined ?? readDeclinedReleases();
  const events = buildCalendarEvents(schedule, watchlist, isEpisodeWatched, today)
    .filter((event) => event.kind === 'plan' || !declined.includes(event.id));
  const start = calendarWeekStart(today);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    return date;
  });
  const total = days.reduce((sum, date) => sum + events.filter((event) => event.date === calendarDateKey(date)).length, 0);
  return (
    <ol className="week-strip grid flex-1 grid-cols-7 gap-2" aria-label={`This week: ${total} planned or suggested`}>
      {days.map((date) => {
        const key = calendarDateKey(date);
        const dayEvents = events.filter((event) => event.date === key);
        const isToday = key === todayKey;
        return (
          <li
            key={key}
            aria-label={`${date.toLocaleDateString('en-GB', { weekday: 'long' })}: ${dayEvents.length ? dayEvents.map((event) => event.item.title).join(', ') : 'nothing'}`}
            className={cn('flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 py-2', isToday ? 'border-primary/50 bg-primary/5' : 'border-border/50')}
          >
            <span aria-hidden="true" className={cn('text-xs uppercase tracking-wide', isToday ? 'text-primary' : 'text-muted-foreground')}>
              {date.toLocaleDateString('en-GB', { weekday: 'narrow' })}
            </span>
            <span aria-hidden="true" className="flex h-8 items-center gap-1">
              {dayEvents.length === 0 && <span className="h-1 w-1 rounded-full bg-muted-foreground/30" />}
              {dayEvents.slice(0, 2).map((event) => (
                <span key={event.id} className={cn('h-8 w-[22px] overflow-hidden rounded-sm bg-muted', event.kind === 'suggestion' && 'opacity-60')}>
                  {event.item.image_url && <img src={event.item.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </span>
              ))}
              {dayEvents.length > 2 && <span className="text-xs text-muted-foreground">+{dayEvents.length - 2}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
