import { useState } from 'react';
import { Tv } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { isCalendarDate, isOnOrBefore, localNoonIso, todayLocal } from '@/features/watchlist/watched-when';
import type { Diary, DiaryRow } from '@/features/watchlist/diary';
import { formatDayHeading, formatMinutes, formatTotal } from './format';

const DAYS_PER_PAGE = 60;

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

  const today = todayLocal();
  const valid = isCalendarDate(date) && isOnOrBefore(date, today);
  const validReleaseDate =
    releaseDate && isCalendarDate(releaseDate) && isOnOrBefore(releaseDate, today)
      ? releaseDate
      : null;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setFailed(false);
      const current = row.records[0]?.watchedAt?.slice(0, 10) ?? '';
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
        <Button variant="ghost" size="sm" className="min-h-11 shrink-0 text-xs" aria-label={`Edit date for ${row.title}`}>Edit date</Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        collisionPadding={{ top: 16, right: 16, bottom: 72, left: 16 }}
        className="w-72 space-y-4"
      >
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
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
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="aspect-[2/3] w-9 shrink-0 overflow-hidden rounded bg-muted">
        {row.poster && !broken ? (
          <img src={row.poster} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain" />
        ) : (
          <span className="flex h-full items-center justify-center"><Tv className="h-3.5 w-3.5" /></span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-serif text-sm font-medium sm:text-base">{row.title}</span>
        <span className="block text-xs text-muted-foreground">{row.kind === 'movie' ? 'Film' : row.label}</span>
      </span>
      <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:text-sm">
        {row.minutes > 0 || row.unknownRuntime === 0 ? formatMinutes(row.minutes) : 'Unknown length'}
      </span>
      {onSetDate && <EditDate row={row} releaseDate={releaseDate} onSave={onSetDate} />}
    </li>
  );
}

/** The diary's day groups, newest first, 60 days at a time. */
export function DiaryList({
  diary,
  onSetDate,
  releaseDateFor,
}: {
  diary: Diary;
  onSetDate?: SetDate;
  releaseDateFor?: ReleaseDateLookup;
}) {
  const [shown, setShown] = useState(DAYS_PER_PAGE);

  if (diary.days.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Nothing in the diary yet.</p>
        {diary.undated > 0 && <p className="text-xs text-muted-foreground">{diary.undated} watched with no date — not shown here</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      {diary.days.slice(0, shown).map((day) => (
        <section key={day.day} aria-label={formatDayHeading(day.day)} className="space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border/60 pb-1">
            <h2 className="font-serif text-base font-semibold">{formatDayHeading(day.day)}</h2>
            <span className="text-xs tabular-nums text-muted-foreground">{formatTotal(day.minutes, day.unknownRuntime)}</span>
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
      ))}
      {shown < diary.days.length && (
        <Button variant="outline" className="min-h-11" onClick={() => setShown((count) => count + DAYS_PER_PAGE)}>Show more</Button>
      )}
      {diary.undated > 0 && <p className="text-xs text-muted-foreground">{diary.undated} watched with no date — not shown here</p>}
    </div>
  );
}
