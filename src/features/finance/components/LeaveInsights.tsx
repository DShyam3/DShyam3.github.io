/**
 * Leave, year by year: how many days of leave went in, how many days off
 * came out, and how that compares with the best plan for the same days.
 *
 * Every figure comes from `summarizeLeaveYear` over the booked rows; the
 * "best plan" is the same optimiser the planner uses, run in hindsight on a
 * clean calendar with the same number of days.
 */

import { useMemo, useState } from 'react';
import { ChevronDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatUkDate, type BirthdayLeaveRule, type UkHolidayRegion, type UserHoliday } from '@/lib/finance';
import { leaveInsightYears, summarizeLeaveYear, type LeaveIssue, type LeaveYearInsight } from '@/lib/finance/leave-insights';
import { toISODate } from '@/lib/finance/dates';

const days = (n: number) => `${Number(n.toFixed(1))} ${n === 1 ? 'day' : 'days'}`;
const times = (n: number | null) => (n === null ? '' : `${n.toFixed(1)}×`);
const shortDate = (iso: string) => formatUkDate(iso).replace(/ \d{2}$/, '');
const dateSpan = (start: string, end: string) => (start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`);
/** "Geneva" and "Geneva (Birthday Day Off)" are one trip. */
const tripName = (occasions: readonly string[]) =>
  [...new Set(occasions.map(o => o.replace(/\s*\([^)]*\)\s*$/, '').trim() || o))].join(' + ');

function Bar({ label, value, max, tone }: { label: string; value: number; max: number; tone: 'primary' | 'positive' | 'muted' }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-muted/40">
        <span
          className={cn('block h-full rounded-full', tone === 'primary' ? 'bg-primary' : tone === 'positive' ? 'bg-positive' : 'bg-muted-foreground/50')}
          style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }}
        />
      </span>
      <span className="text-right font-semibold tabular-nums text-foreground">{Number(value.toFixed(1))}</span>
    </div>
  );
}

/**
 * What one click may delete. A broken range has nothing worth keeping. Of a
 * duplicate pair, only a booking lying wholly inside the other goes (the
 * later of two identical ones): deleting the larger would lose the trip.
 * Partly overlapping bookings get no button; which half is wrong is a guess.
 */
function deletable(issue: LeaveIssue, byId: ReadonlyMap<string, UserHoliday>): string[] {
  if (issue.kind === 'invalid-range') return issue.ids;
  if (issue.kind !== 'duplicate' || issue.ids.length !== 2) return [];
  const [a, b] = issue.ids.map(id => byId.get(id));
  if (!a || !b) return [];
  const inside = (x: UserHoliday, y: UserHoliday) => x.startDate >= y.startDate && x.endDate <= y.endDate;
  if (inside(b, a)) return [b.id];
  if (inside(a, b)) return [a.id];
  return [];
}

function issueText(issue: LeaveIssue, insight: LeaveYearInsight, byId: ReadonlyMap<string, UserHoliday>): string {
  if (issue.kind === 'duplicate') {
    return `${issue.occasions.join(' and ')} book the same ${days(issue.days)}, so they count twice against ${insight.year}'s allowance. ${deletable(issue, byId).length > 0 ? 'Delete' : 'Shorten'} one to get ${days(issue.days)} back.`;
  }
  if (issue.kind === 'invalid-range') {
    return issue.ids
      .map(id => byId.get(id))
      .filter((h): h is UserHoliday => Boolean(h))
      .map(h =>
        `"${h.occasion}" starts ${shortDate(h.startDate)} but its end date is ${shortDate(h.endDate)}, before it starts, so no month of the tracker shows it` +
        (issue.count > 0 ? `, yet it still uses ${days(issue.count)} of your allowance.` : '.'),
      )
      .join(' ');
  }
  return `${insight.year} is booked ${days(issue.over)} over the ${insight.allowance}-day allowance.`;
}

function YearInsight({ insight, byId, onDelete }: { insight: LeaveYearInsight; byId: ReadonlyMap<string, UserHoliday>; onDelete?: (id: string) => void }) {
  const [showBreaks, setShowBreaks] = useState(false);
  const { best, projected } = insight;
  // Today's allowance setting says nothing about a past year's, so overbooking is only judged from this year on.
  const issues = insight.issues.filter(issue => issue.kind !== 'overbooked' || insight.year >= new Date().getFullYear());
  const max = Math.max(insight.daysOff, best?.daysOff ?? 0, projected?.totalDaysOff ?? 0, 1);
  const gain = best ? best.daysOff - insight.daysOff : 0;
  const bestBreak = insight.breaks.reduce<LeaveYearInsight['breaks'][number] | null>(
    (top, b) => (b.leaveDays >= 1 && (!top || b.efficiency > top.efficiency) ? b : top),
    null,
  );
  const maxEfficiency = Math.max(1, ...insight.breaks.map(b => b.efficiency));
  const breaksId = `leave-breaks-${insight.year}`;
  const used = Math.min(insight.allowanceUsed, insight.allowance);
  const taken = insight.breaks.filter(b => b.status === 'taken').reduce((sum, b) => sum + b.leaveDays, 0);

  return (
    <article className="space-y-3 border-t border-border/30 pt-4 first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground tabular-nums">{insight.year}</h4>
        <span className="text-xs text-muted-foreground tabular-nums">
          {insight.allowanceUsed} of {insight.allowance} used{insight.sickDays > 0 ? ` · ${days(insight.sickDays)} sick` : ''}
        </span>
      </div>

      <div className="flex h-2 overflow-hidden rounded-full bg-muted/40" role="img" aria-label={`${insight.allowanceUsed} of ${insight.allowance} days booked, ${Math.min(taken, used)} taken`}>
        <span className="h-full bg-primary" style={{ width: `${(Math.min(taken, used) / Math.max(1, insight.allowance)) * 100}%` }} />
        <span className="h-full bg-primary/40" style={{ width: `${(Math.max(0, used - taken) / Math.max(1, insight.allowance)) * 100}%` }} />
      </div>

      {insight.leaveDays > 0 ? (
        <p className="text-sm text-foreground tabular-nums">
          <span className="font-semibold">{days(insight.leaveDays)}</span>
          <span className="text-muted-foreground"> of leave into </span>
          <span className="font-semibold text-positive">{days(insight.daysOff)} off</span>
          <span className="text-muted-foreground"> · {times(insight.efficiency)}</span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing booked yet.</p>
      )}

      {(best || projected) && (
        <div className="space-y-2">
          {insight.leaveDays > 0 && <Bar label={`Booked ${Number(insight.leaveDays.toFixed(1))}d`} value={insight.daysOff} max={max} tone="primary" />}
          {best && <Bar label={`Best ${Number(best.leaveDays.toFixed(1))}d`} value={best.daysOff} max={max} tone="muted" />}
          {projected && <Bar label={`Planned ${Number(projected.totalLeaveDays.toFixed(1))}d`} value={projected.totalDaysOff} max={max} tone="positive" />}
        </div>
      )}

      <div className="space-y-1 text-xs text-muted-foreground">
        {best && (
          <p>
            {gain > 0
              ? <>The best plan for {best.budget === insight.leaveDays ? 'the same ' : ''}{days(best.budget)} gives <span className="font-semibold text-foreground">{days(gain)} more</span> off{best.breaks[0] ? `, led by ${best.breaks.slice().sort((a, b) => b.daysOff - a.daysOff)[0].label.replace(/\s*\([^)]*\)$/, '')}` : ''}.</>
              : <>As good as the planner finds for {days(best.budget)}.</>}
          </p>
        )}
        {projected && (
          <p>
            Planning the {days(insight.remaining)} left{projected.breaks.some(b => b.usesBirthday) ? ' and your birthday day' : ''} adds{' '}
            <span className="font-semibold text-foreground">{days(projected.daysOff)} off</span>, for {days(projected.totalDaysOff)} across{' '}
            {insight.year}, planned with default settings.
          </p>
        )}
        {bestBreak && insight.breaks.length > 1 && (
          <p>
            Best value: <span className="text-foreground">{tripName(bestBreak.occasions)}</span>, {days(bestBreak.leaveDays)} into {days(bestBreak.daysOff)} off.
          </p>
        )}
      </div>

      {issues.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-chart-4/30 px-3 py-2 text-xs text-chart-4">
          {issues.map(issue => (
            <li key={`${issue.kind}:${'ids' in issue ? issue.ids.join(',') : issue.over}`} className="[overflow-wrap:anywhere]">
              {issueText(issue, insight, byId)}
              {onDelete && 'ids' in issue && (
                <span className="mt-1 flex flex-wrap gap-2">
                  {deletable(issue, byId).map(id => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onDelete(id)}
                      className="inline-flex min-h-8 items-center rounded-md border border-chart-4/40 px-2 text-xs text-chart-4 transition-colors hover:bg-chart-4/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11"
                    >
                      Delete &ldquo;{byId.get(id)?.occasion ?? 'entry'}&rdquo;
                    </button>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {insight.breaks.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowBreaks(open => !open)}
            aria-expanded={showBreaks}
            aria-controls={showBreaks ? breaksId : undefined}
            className="inline-flex min-h-8 items-center gap-1 rounded-md text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11"
          >
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-200', showBreaks && 'rotate-180')} aria-hidden="true" />
            {insight.breaks.length} {insight.breaks.length === 1 ? 'break' : 'breaks'}
          </button>
          {showBreaks && (
            <ol id={breaksId} className="mt-2 space-y-2">
              {insight.breaks.map(b => (
                <li key={b.startDate} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-xs">
                  <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">
                    {tripName(b.occasions)}
                    {b.status !== 'taken' && <span className="text-muted-foreground"> · {b.status === 'upcoming' ? 'coming up' : 'now'}</span>}
                  </span>
                  <span className="text-right tabular-nums text-foreground">
                    {Number(b.leaveDays.toFixed(1))} → {Number(b.daysOff.toFixed(1))}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {dateSpan(b.startDate, b.endDate)}
                  </span>
                  <span className="flex items-center justify-end gap-2">
                    <span className="h-1 w-12 overflow-hidden rounded-full bg-muted/40" aria-hidden="true">
                      <span className="block h-full rounded-full bg-positive" style={{ width: `${(b.efficiency / maxEfficiency) * 100}%` }} />
                    </span>
                    <span className="w-8 text-right tabular-nums text-muted-foreground">{times(b.efficiency)}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}

export function LeaveInsights({
  holidays,
  allowance,
  region,
  fetchedBankHolidays,
  fetchedBankHolidaysMap,
  birthdayLeaveEnabled,
  birthdayLeaveRule,
  birthdayMonth,
  birthdayDay,
  onDelete,
}: {
  holidays: readonly UserHoliday[];
  allowance: number;
  region?: UkHolidayRegion;
  /** gov.uk bank holidays for any years; computed ones fill the rest. */
  fetchedBankHolidays: string[];
  fetchedBankHolidaysMap: Record<string, string>;
  birthdayLeaveEnabled?: boolean;
  birthdayLeaveRule?: BirthdayLeaveRule;
  birthdayMonth?: number | null;
  birthdayDay?: number | null;
  /** Asks to delete a booking an issue names; the caller confirms first. */
  onDelete?: (id: string) => void;
}) {
  const insights = useMemo(() => {
    const asOf = toISODate(new Date());
    return leaveInsightYears(holidays, asOf).map(year =>
      summarizeLeaveYear({
        year,
        asOf,
        allowance,
        holidays,
        region,
        fetchedBankHolidays,
        fetchedBankHolidaysMap,
        birthdayLeaveEnabled,
        birthdayLeaveRule,
        birthday: birthdayMonth && birthdayDay ? { month: birthdayMonth, day: birthdayDay } : null,
      }),
    );
  }, [holidays, allowance, region, fetchedBankHolidays, fetchedBankHolidaysMap, birthdayLeaveEnabled, birthdayLeaveRule, birthdayMonth, birthdayDay]);

  const byId = useMemo(() => new Map(holidays.map(h => [h.id, h])), [holidays]);

  if (insights.every(insight => insight.leaveDays === 0)) return null;

  return (
    <section aria-labelledby="leave-insights-heading" className="surface-card space-y-4 rounded-lg border border-border/40 bg-card/50 p-5">
      <div className="border-b border-border/30 pb-3">
        <h3 id="leave-insights-heading" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
          <TrendingUp className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> Leave insights
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">Days of leave into days off, against the best plan for the same days.</p>
      </div>
      {insights.map(insight => (
        <YearInsight key={insight.year} insight={insight} byId={byId} onDelete={onDelete} />
      ))}
    </section>
  );
}
