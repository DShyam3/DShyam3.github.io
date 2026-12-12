/**
 * The leave planner's answer: the plan's headline, then each break it
 * suggests with the days it would book drawn as a strip.
 *
 * Each recommended break gets a card; breaks the plan passed over that
 * overlap it are its alternatives, shown as "or" rows, since booking one
 * changes the other. A break that needs more leave than is left cannot be
 * booked from here; it says how many days it needs instead.
 */

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  computeUkBankHolidaysForYear,
  formatDatesToBookUk,
  formatUkDate,
  type OptimalHolidayBridge,
  type OptimalHolidayPlan,
  type UkHolidayRegion,
} from '@/lib/finance';

type DayKind = 'book' | 'booked' | 'bank' | 'weekend';

const DAY_STYLE: Record<DayKind, string> = {
  book: 'bg-primary',
  booked: 'bg-primary/40',
  bank: 'bg-chart-5/70',
  weekend: 'bg-muted-foreground/25',
};
const DAY_LABEL: Record<DayKind, string> = {
  book: 'To book',
  booked: 'Booked or planned',
  bank: 'Bank holiday',
  weekend: 'Weekend',
};

const isoDays = (start: string, end: string): string[] => {
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor <= last && days.length < 400) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
};

/** "Thu 23 Dec 27" -> "Thu 23 Dec": the plan is for one year, so the year is noise. */
const dayLabel = (iso: string, weekday = false) => formatUkDate(iso, weekday).replace(/ \d{2}$/, '');

/** "Christmas & New Year (Ultimate Shutdown)" -> "Christmas & New Year". */
const cleanLabel = (label: string) => label.replace(/\s*\([^)]*\)\s*$/, '').trim() || label;

const overlaps = (a: OptimalHolidayBridge, b: OptimalHolidayBridge) =>
  a.breakStartDate <= b.breakEndDate && b.breakStartDate <= a.breakEndDate;

/**
 * One card per recommended bridge, with the non-recommended bridges that
 * overlap it as its alternatives. Recommended bridges never share a card:
 * the planner books them together (an extension rides on the bridge it
 * extends), so neither is an "or" of the other. Leftover bridges that
 * overlap nothing recommended group among themselves.
 */
function groupAlternatives(bridges: readonly OptimalHolidayBridge[]): OptimalHolidayBridge[][] {
  const byStart = (a: OptimalHolidayBridge, b: OptimalHolidayBridge) => a.breakStartDate.localeCompare(b.breakStartDate);
  const recommended = bridges.filter(b => b.recommended).sort(byStart);
  const groups = recommended.map(b => [b]);
  const loose: OptimalHolidayBridge[] = [];
  for (const bridge of bridges.filter(b => !b.recommended).sort(byStart)) {
    const home = groups.find(([lead]) => overlaps(lead, bridge));
    if (home) home.push(bridge);
    else loose.push(bridge);
  }
  let groupEnd = '';
  const looseGroups: OptimalHolidayBridge[][] = [];
  for (const bridge of loose) {
    const current = looseGroups[looseGroups.length - 1];
    if (current && bridge.breakStartDate <= groupEnd) {
      current.push(bridge);
      if (bridge.breakEndDate > groupEnd) groupEnd = bridge.breakEndDate;
    } else {
      looseGroups.push([bridge]);
      groupEnd = bridge.breakEndDate;
    }
  }
  return [
    ...groups.map(([lead, ...rest]) => [lead, ...rest.sort((a, b) => b.totalDaysOff - a.totalDaysOff)]),
    ...looseGroups.map(group => [...group].sort((a, b) => b.totalDaysOff - a.totalDaysOff)),
  ].sort((a, b) => byStart(a[0], b[0]));
}

function DayStrip({ bridge, bankHolidays }: { bridge: OptimalHolidayBridge; bankHolidays: ReadonlySet<string> }) {
  const toBook = new Set(bridge.datesToBook);
  const days = isoDays(bridge.breakStartDate, bridge.breakEndDate).map(iso => {
    const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
    const kind: DayKind = toBook.has(iso)
      ? 'book'
      : weekday === 0 || weekday === 6
        ? 'weekend'
        : bankHolidays.has(iso)
          ? 'bank'
          : 'booked';
    return { iso, kind };
  });
  return (
    <div className="flex gap-1" aria-hidden="true">
      {days.map(day => (
        <span key={day.iso} className={cn('h-3 min-w-0 max-w-4 flex-1 rounded-sm', DAY_STYLE[day.kind])} />
      ))}
    </div>
  );
}

const leaveText = (bridge: OptimalHolidayBridge) =>
  `${bridge.leaveDaysRequired} ${bridge.leaveDaysRequired === 1 ? 'day' : 'days'}${bridge.nextYearLeaveDays ? ` + ${bridge.nextYearLeaveDays} next yr` : ''}${bridge.usesBirthdayDay ? ' + birthday' : ''}`;

export function LeaveSuggestions({
  plan,
  daysLeft,
  allowance,
  region,
  fetchedBankHolidays,
  onBook,
  onBookAll,
  onPlanNextYear,
}: {
  plan: OptimalHolidayPlan;
  /** Allowance not yet booked this year, before the plan. */
  daysLeft: number;
  allowance: number;
  region?: UkHolidayRegion;
  /** gov.uk dates, which carry one-off holidays the computed list lacks. */
  fetchedBankHolidays?: readonly string[];
  onBook: (bridge: OptimalHolidayBridge) => void;
  onBookAll: () => void;
  /** Offered once this year's allowance is used up. */
  onPlanNextYear?: () => void;
}) {
  const [showMore, setShowMore] = useState(false);
  const bankHolidays = useMemo(
    () => new Set([
      ...[plan.year - 1, plan.year, plan.year + 1].flatMap(y => computeUkBankHolidaysForYear(y, region).map(e => e.date)),
      ...(fetchedBankHolidays ?? []),
    ]),
    [plan.year, region, fetchedBankHolidays],
  );
  const groups = useMemo(() => groupAlternatives(plan.bridges), [plan.bridges]);
  const canAfford = (bridge: OptimalHolidayBridge) => bridge.leaveDaysRequired === 0 || bridge.leaveDaysRequired <= daysLeft;
  const planned = groups.filter(group => group.some(b => b.recommended));
  const others = groups.filter(group => !group.some(b => b.recommended));
  const affordableOthers = others.filter(group => group.some(canAfford));
  const collapsedSet = planned.length > 0 ? planned : affordableOthers;
  const shown = showMore ? groups : collapsedSet;
  const hiddenCount = groups.length - collapsedSet.length;
  const recommendedCount = plan.bridges.filter(b => b.recommended).length;
  const efficiency = plan.recommendedLeaveDays + (plan.recommendedUsesBirthday ? 1 : 0) > 0
    ? plan.recommendedTotalDaysOff / (plan.recommendedLeaveDays + (plan.recommendedUsesBirthday ? 1 : 0))
    : null;

  return (
    <div className="space-y-3">
      {planned.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <div className="min-w-0">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Best plan for {plan.year}</div>
            <div className="mt-1 text-sm font-semibold text-foreground tabular-nums">
              {plan.recommendedLeaveDays} days{plan.recommendedUsesBirthday ? ' + birthday' : ''}
              <span className="text-muted-foreground"> into </span>
              <span className="text-positive">{plan.recommendedTotalDaysOff} days off</span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground tabular-nums">
              {efficiency !== null && `${efficiency.toFixed(1)}× · `}
              {plan.remainingAllowanceAfterPlan} left after
              {plan.reservedDays > 0 && ` · ${plan.reservedDays} kept in reserve`}
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onBookAll}
            className="h-8 shrink-0 rounded-lg px-3 text-xs [@media(pointer:coarse)]:min-h-11"
          >
            Book all {recommendedCount}
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-border/40 bg-muted/20 p-3 text-xs text-muted-foreground">
          {daysLeft <= 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <span className="font-semibold text-foreground">All {allowance} days of {plan.year} are booked.</span>{' '}
                Nothing left to plan this year.
              </span>
              {onPlanNextYear && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onPlanNextYear}
                  className="h-8 shrink-0 rounded-lg px-3 text-xs [@media(pointer:coarse)]:min-h-11"
                >
                  Plan {plan.year + 1}
                </Button>
              )}
            </div>
          ) : (
            <span>
              {plan.reservedDays > 0 && plan.reservedDays >= daysLeft ? (
                <>All <span className="font-semibold text-foreground tabular-nums">{plan.reservedDays}</span> days left are kept in reserve, so nothing is planned. Lower the reserve in Plan preferences to plan with them.</>
              ) : (
                <>No break beats using your <span className="font-semibold text-foreground tabular-nums">{daysLeft}</span>{' '}{daysLeft === 1 ? 'day' : 'days'} whenever suits you.</>
              )}
            </span>
          )}
        </div>
      )}

      {shown.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Day strip key">
          {(Object.keys(DAY_LABEL) as DayKind[]).map(kind => (
            <li key={kind} className="inline-flex items-center gap-1">
              <span className={cn('h-2 w-2 rounded-sm', DAY_STYLE[kind])} aria-hidden="true" />
              {DAY_LABEL[kind]}
            </li>
          ))}
        </ul>
      )}

      <ol id="holiday-maximiser-bridges" className="space-y-2">
        {shown.map(([lead, ...alternatives]) => {
          const affordable = canAfford(lead);
          return (
            <li key={lead.id} className={cn('space-y-3 rounded-xl border p-3', lead.recommended ? 'border-primary/30 bg-card/80' : 'border-border/40 bg-card/50')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{cleanLabel(lead.label)}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {dayLabel(lead.breakStartDate, true)} – {dayLabel(lead.breakEndDate, true)}
                    <span className="whitespace-nowrap"> · back {dayLabel(lead.returnToWorkDate, true)}</span>
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={lead.recommended ? 'default' : 'outline'}
                  disabled={!affordable}
                  onClick={() => onBook(lead)}
                  aria-label={`Book ${cleanLabel(lead.label)}, ${leaveText(lead)} of leave`}
                  className="h-8 shrink-0 rounded-lg px-3 text-xs [@media(pointer:coarse)]:min-h-11"
                >
                  Book
                </Button>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 tabular-nums">
                <span className="text-sm font-semibold text-foreground">{leaveText(lead)}</span>
                <span className="text-xs text-muted-foreground">of leave into</span>
                <span className="text-sm font-semibold text-positive">{lead.totalDaysOff} days off</span>
                <span className="text-xs text-muted-foreground">· {lead.efficiency}×</span>
              </div>

              <DayStrip bridge={lead} bankHolidays={bankHolidays} />
              <span className="sr-only">
                {lead.totalDaysOff} days off from {dayLabel(lead.breakStartDate, true)}, booking {lead.datesToBook.length} working {lead.datesToBook.length === 1 ? 'day' : 'days'}.
              </span>

              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                Book {formatDatesToBookUk(lead.datesToBook)}
                {lead.usesBirthdayDay && lead.birthdayDayDate && ` · birthday day off on ${dayLabel(lead.birthdayDayDate)}`}
              </p>
              {!affordable && (
                <p className="text-xs text-chart-4">
                  Needs {lead.leaveDaysRequired} days; {Math.max(0, daysLeft)} left in {plan.year}.
                </p>
              )}

              {alternatives.length > 0 && (
                <ul className="space-y-1 border-t border-border/40 pt-2">
                  {alternatives.map(alt => (
                    <li key={alt.id} className="flex items-center justify-between gap-3 text-xs">
                      <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
                        Or <span className="font-semibold text-foreground tabular-nums">{leaveText(alt)}</span> into{' '}
                        <span className="font-semibold text-positive tabular-nums">{alt.totalDaysOff} days off</span>
                        {' '}· {dayLabel(alt.breakStartDate)} – {dayLabel(alt.breakEndDate)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!canAfford(alt)}
                        onClick={() => onBook(alt)}
                        aria-label={`Book ${cleanLabel(alt.label)} instead, ${leaveText(alt)} of leave`}
                        className="h-8 shrink-0 rounded-lg px-3 text-xs [@media(pointer:coarse)]:min-h-11"
                      >
                        Book
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowMore(open => !open)}
          aria-expanded={showMore}
          aria-controls="holiday-maximiser-bridges"
          className="min-h-8 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11"
        >
          {showMore
            ? 'Show the plan only'
            : daysLeft <= 0
              ? `Show ${hiddenCount} ${hiddenCount === 1 ? 'idea that needs' : 'ideas that need'} more leave`
              : `Show ${hiddenCount} other ${hiddenCount === 1 ? 'idea' : 'ideas'}`}
        </button>
      )}
    </div>
  );
}
