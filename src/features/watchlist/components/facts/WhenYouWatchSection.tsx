import { useState } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CellColumn } from '@/components/ui/cells';
import { InfoTip } from '@/components/ui/info-tip';
import { formatMinutes } from '@/features/watchlist/components/diary/format';
import { TitleLink } from '@/features/watchlist/components/TitleLink';
import { DAY_PARTS, SEASONS, WEEKDAYS, type WhenWatched } from '@/features/watchlist/when-watched';
import { cn } from '@/lib/utils';

const SHOWN_RUNS = 5;

const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;
/** The card names the unit; on a phone seven figures with one of their own would touch. */
const hours = (minutes: number) => (minutes < 60 ? formatMinutes(minutes) : String(Math.round(minutes / 60)));

/** A few named columns, each with its amount on top; the highest is in ink. */
function Columns({ title, unit, names, short = names, values, format, spoken, none }: {
  title: string;
  unit: string;
  names: readonly string[];
  short?: readonly string[];
  /** Null: nothing is known, which is not nought. */
  values: readonly (number | null)[];
  format: (value: number) => string;
  spoken: (value: number) => string;
  none?: string;
}) {
  const high = Math.max(...values.map((value) => value ?? 0), 1);
  return (
    <Card className="surface-card">
      <CardHeader>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle className="text-base">{title}</CardTitle>
          <span className="text-xs text-muted-foreground">{unit}</span>
        </div>
      </CardHeader>
      <CardContent>
        <ul className="flex gap-2 sm:gap-4">
          {values.map((value, i) => {
            const most = value === high;
            return (
              <li key={names[i]} className="min-w-0 flex-1 text-center text-xs tabular-nums">
                <span className="sr-only">{names[i]}: {value === null ? none : spoken(value)}</span>
                <span aria-hidden="true" className="relative mt-4 block h-32 border-b border-border">
                  {value !== null && <CellColumn value={value} high={high} index={i} className={most ? 'bg-ribbon' : 'bg-input'} />}
                  <span
                    className={cn('absolute inset-x-0 leading-4', most ? 'font-semibold text-foreground' : 'text-muted-foreground', value !== null && 'whitespace-nowrap')}
                    style={{ bottom: `calc(${((value ?? 0) / high) * 100}% + 4px)` }}
                  >
                    {value === null ? none : value > 0 && <span className="bg-card sm:px-1">{format(value)}</span>}
                  </span>
                </span>
                <span aria-hidden="true" className={cn('block pt-2 tracking-tighter sm:tracking-normal', most ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{short[i]}</span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function SeasonRuns({ when, wide }: { when: WhenWatched; wide: boolean }) {
  const [all, setAll] = useState(false);
  const runs = all ? when.runs : when.runs.slice(0, SHOWN_RUNS);
  return (
    <Card className={cn('surface-card', wide && 'col-span-full')}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">How long a season takes</CardTitle>
          <InfoTip title="How long a season takes">
            <p>From the first episode to the last, both days counted. Only seasons where every episode has a date of its own.</p>
            <p>A season started before its last episode was out is marked as it aired, and left out of the typical length.</p>
          </InfoTip>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {when.typicalDays !== null && (
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-matrix text-4xl font-black leading-none tabular-nums text-foreground">{days(when.typicalDays)}</span>
            <span className="text-sm text-muted-foreground">typically, once it is all out</span>
          </p>
        )}
        <ul className="divide-y divide-border/50">
          {runs.map((run) => (
            <li key={`${run.titleId}:${run.season}`} className="relative flex min-h-11 items-center justify-between gap-4 py-2 text-sm first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="break-words font-medium text-foreground">
                  <TitleLink item={{ id: run.titleId, category: 'TV Shows' }}>{run.title}</TitleLink>
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">Season {run.season} · {run.episodes} episodes{run.asAired && ' · as it aired'}</p>
              </div>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">{days(run.days)}</span>
            </li>
          ))}
        </ul>
        {when.runs.length > SHOWN_RUNS && (
          <Button type="button" variant="outline" size="sm" className="min-h-11 rounded-full px-4 text-xs" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${when.runs.length}`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/** The time of day is for the owner alone: it says when the house is busy. */
export function WhenYouWatchSection({ when, showTime }: { when: WhenWatched; showTime: boolean }) {
  const since = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(`${when.since}-15T12:00:00`));
  const dayParts = showTime ? when.dayParts : null;
  const seasons = when.seasons.some((value) => value !== null);
  return (
    <section aria-labelledby="facts-when-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/50 pb-4">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id="facts-when-heading" className="text-[1.4rem] leading-tight">
            <DotMatrixText text="When you watch" size="sm" />
          </h2>
          <InfoTip title="When you watch">
            <p>Only watches with a date of their own count.{when.leftOut > 0 && ` ${when.leftOut.toLocaleString('en-GB')} ${when.leftOut === 1 ? 'is' : 'are'} left out, for repeating the release date or being marked more than five hours at once.`}</p>
            <p>Time of year shows an average month, not counting the one still running. A day ends at 05:00, so a late evening stays one day.</p>
            {dayParts && <p>The time is when you marked it as watched. Night starts at 21:00.</p>}
          </InfoTip>
        </div>
        <p className="text-sm tabular-nums text-muted-foreground">{when.watches.toLocaleString('en-GB')} watches since {since}</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(18rem,calc(50%_-_0.75rem))),1fr))] items-start gap-4 lg:gap-6">
        <Columns title="Day of the week" unit="hours in all" names={WEEKDAYS} short={WEEKDAYS.map((name) => name.slice(0, 3))} values={when.weekdays} format={hours} spoken={formatMinutes} />
        {seasons && <Columns title="Time of year" unit="hours a month" names={SEASONS} values={when.seasons} format={hours} spoken={(value) => `${formatMinutes(value)} a month`} none="none yet" />}
        {dayParts && <Columns title="Time of day" unit="days" names={DAY_PARTS} values={dayParts} format={String} spoken={days} />}
        {when.runs.length > 0 && <SeasonRuns when={when} wide={!dayParts} />}
      </div>
    </section>
  );
}
