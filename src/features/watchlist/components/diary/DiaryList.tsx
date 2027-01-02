import { useState } from 'react';
import { ChevronDown, Repeat, Tv } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { isCalendarDate, isOnOrBefore, localNoonIso, todayLocal } from '@/features/watchlist/watched-when';
import type { Diary, DiaryDay, DiaryRow } from '@/features/watchlist/diary';
import { isUntimed } from '@/features/watchlist/rewatch';
import { useOnline } from '@/features/watchlist/rewatch-query';
import { calendarDateKey } from '@/features/watchlist/calendar';
import { useChoice } from '@/hooks/useChoice';
import { cn } from '@/lib/utils';
import { formatDayHeading, formatMinutes, formatTotal, groupWeeks, isWeekOpen, toggleWeek } from './format';

const WEEKS_PER_PAGE = 12;
const CHANGED_WEEKS = /^-?\d{4}-\d\d-\d\d(,-?\d{4}-\d\d-\d\d)*$/;

type SetDate = (row: DiaryRow, watchedAt: string | null) => Promise<void>;
type ReleaseDateLookup = (row: DiaryRow) => string | null;

function EditDate({
  row,
  releaseDate,
  onSave,
}: {
  row: DiaryRow;
  releaseDate?: string | null;
  onSave: SetDate;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const online = useOnline();
  // A rewatch is a plain day: it always has one, and is not queued offline.
  const again = row.rewatch;
  const today = todayLocal();
  const valid = isCalendarDate(date) && isOnOrBefore(date, today);
  const validReleaseDate =
    !again && releaseDate && isCalendarDate(releaseDate) && isOnOrBefore(releaseDate, today)
      ? releaseDate
      : null;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setFailed(false);
      const current = again
        ? again.watchedOn
        : row.records[0]?.watchedAt ? calendarDateKey(new Date(row.records[0].watchedAt)) : '';
      setDate(isCalendarDate(current) ? current : '');
    }
  };

  const save = async (watchedAt?: string | null) => {
    setBusy(true);
    setFailed(false);
    try {
      await onSave(row, watchedAt === undefined ? localNoonIso(date) : watchedAt);
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" disabled={!!again && !online} className="min-h-11 shrink-0 text-xs" aria-label={`Edit date for ${row.title}`}>Edit date</Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        collisionPadding={{ top: 16, right: 16, bottom: 72, left: 16 }}
        className="w-72 space-y-4"
      >
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Quick set
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-9 text-xs"
              disabled={busy}
              onClick={() => void save(localNoonIso(today))}
            >
              Today
            </Button>
            {validReleaseDate && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9 text-xs"
                disabled={busy}
                onClick={() => void save(localNoonIso(validReleaseDate))}
              >
                Release day
              </Button>
            )}
            {!again && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9 text-xs"
                disabled={busy}
                onClick={() => void save(null)}
              >
                Date unknown
              </Button>
            )}
          </div>
        </div>

        <label className="block space-y-1 text-sm">
          <span className="text-xs text-muted-foreground">Or pick a date</span>
          <input
            type="date"
            value={date}
            max={today}
            onChange={(event) => setDate(event.target.value)}
            className="h-11 w-full rounded-lg border bg-background px-3 text-sm"
          />
        </label>
        <div className="flex justify-end">
          <Button size="sm" className="min-h-11" disabled={busy || !valid} onClick={() => void save()}>
            Save date
          </Button>
        </div>
        {failed && <p role="alert" className="text-xs text-muted-foreground">Could not save the date</p>}
      </PopoverContent>
    </Popover>
  );
}

function Row({
  row,
  releaseDate,
  onSetDate,
}: {
  row: DiaryRow;
  releaseDate?: string | null;
  onSetDate?: SetDate;
}) {
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const content = (
    <>
      <span className="aspect-[2/3] w-9 shrink-0 overflow-hidden rounded bg-muted">
        {row.poster && !broken ? (
          <img src={row.poster} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain" />
        ) : (
          <span className="missing-art flex h-full items-center justify-center"><Tv className="h-3.5 w-3.5" /></span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-serif text-sm font-medium sm:text-base">{row.title}</span>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          {row.rewatch && (
            <>
              <Repeat className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">Watched again</span>
            </>
          )}
          {row.kind === 'movie' ? 'Film' : row.label}
        </span>
      </span>
      <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:text-sm">
        {isUntimed(row) ? null : row.minutes > 0 || row.unknownRuntime === 0 ? formatMinutes(row.minutes) : 'Unknown length'}
      </span>
    </>
  );
  if (!onSetDate) return <li className="flex items-center gap-3 py-2">{content}</li>;
  return (
    <li className="py-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {content}
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div className="flex justify-end">
          <EditDate row={row} releaseDate={releaseDate} onSave={onSetDate} />
        </div>
      )}
    </li>
  );
}

/** The diary's days under their weeks, newest first. The newest two weeks start open. */
export function DiaryList({
  diary,
  onSetDate,
  releaseDateFor,
}: {
  diary: Diary;
  onSetDate?: SetDate;
  releaseDateFor?: ReleaseDateLookup;
}) {
  const [shown, setShown] = useState(WEEKS_PER_PAGE);
  const [changed, setChanged] = useChoice<string>('show', CHANGED_WEEKS, '');
  const changedWeeks = changed ? changed.split(',') : [];

  if (diary.days.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Nothing in the diary yet.</p>
        {diary.undated > 0 && <p className="text-xs text-muted-foreground">{diary.undated} watched with no date — not shown here</p>}
      </div>
    );
  }

  const weeks = groupWeeks(diary.days);
  // A single week, such as one picked day, has nothing older to fold away.
  const folding = weeks.length > 1;
  const DayHeading = folding ? 'h3' : 'h2';
  const renderDay = (day: DiaryDay) => (
    <section key={day.day} aria-label={formatDayHeading(day.day)} className="space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border/60 pb-1">
        <DayHeading className="font-serif text-base font-semibold">{formatDayHeading(day.day)}</DayHeading>
        {!day.rows.every(isUntimed) && (
          <span className="text-xs tabular-nums text-muted-foreground">{formatTotal(day.minutes, day.unknownRuntime)}</span>
        )}
      </div>
      <ul className="divide-y divide-border/50">
        {day.rows.map((row) => (
          <Row
            key={row.key}
            row={row}
            releaseDate={releaseDateFor?.(row)}
            onSetDate={onSetDate}
          />
        ))}
      </ul>
    </section>
  );

  return (
    <div className={folding ? 'space-y-2' : 'space-y-4 lg:space-y-6'}>
      {weeks.slice(0, shown).map((group, index) => {
        if (!folding) return group.days.map(renderDay);
        const open = isWeekOpen(changedWeeks, group.week, index);
        return (
          <div key={group.week}>
            <h2>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setChanged(toggleWeek(changedWeeks, group.week, index).join(','))}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground', !open && '-rotate-90')} aria-hidden="true" />
                <span className="min-w-0 flex-1 font-medium">Week of {formatDayHeading(group.week)}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{group.watches} {group.watches === 1 ? 'watch' : 'watches'}</span>
              </button>
            </h2>
            {open && <div className="space-y-4 pb-2">{group.days.map(renderDay)}</div>}
          </div>
        );
      })}
      {shown < weeks.length && (
        <Button variant="outline" className="min-h-11" onClick={() => setShown((count) => count + WEEKS_PER_PAGE)}>Show more</Button>
      )}
      {diary.undated > 0 && <p className="text-xs text-muted-foreground">{diary.undated} watched with no date — not shown here</p>}
    </div>
  );
}
