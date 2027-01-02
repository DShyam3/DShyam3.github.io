import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';
import {
  getLeaveYearBounds,
  leaveYearOfDate,
  normalizeLeavePolicy,
  toISODate,
} from '@/lib/finance';
import { summarizeLeaveYear } from '@/lib/finance/leave-insights';
import { paydaysMet, payslipsUnseen } from '@/lib/finance/pay-received';
import { paydaysAwaited, paydaysBetween } from '@/lib/finance/payday';
import { formatGBP } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import type { OptimalHolidayBridge, OptimalLeaveObjective } from '@/lib/finance/holiday-planner';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { removeHolidayWithBirthdayRestoration, type UserHoliday } from '@/lib/finance/holiday-core';
import { createBuyLeaveCostModel, getNormalizedHolidays } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import { buildHolidayEntriesForBridge, workingDaysIn } from '../../surfaces/tax-income-helpers';
import { CARD, Label } from '../ui';
import { SEG_BOX, SEG_OFF, SEG_ON } from '@/components/shared/segments';
import { BookLeaveSheet } from './BookLeaveSheet';
import { useAskedToAdd } from '../add/useAskedToAdd';
import { LeaveYear } from './LeaveYear';
import { PlanPrefsSheet } from './PlanPrefsSheet';
import { parsePlanPrefs, planPrefsKey, planPrefsSummary, plannerPrefs, type PlanPrefs } from './plan-prefs';
import {
  bestValueLine,
  buildBreakRows,
  buildCalendar,
  checksLine,
  compareBars,
  bankHolidaysAround,
  carryInFrom,
  daysLabel,
  draftFromHoliday,
  fmtDays,
  lastYearLine,
  planHeadline,
  shortDate,
  type BookingDraft,
  neighbourBreaks,
  planLeaveYear,
  type LeavePlanInputs,
} from './leave-model';

const GHOST = 'inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const PRIMARY = 'inline-flex min-h-11 items-center rounded-full bg-seal px-4 text-sm font-bold text-seal-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const STEP = 'inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Kept in this browser per leave year, as the old page did, so they carry over.
const loadPrefs = (year: number): PlanPrefs => {
  try {
    const raw = window.localStorage.getItem(planPrefsKey(year));
    return parsePlanPrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return parsePlanPrefs(null);
  }
};

const BAR_CLASS = { booked: 'bg-chart-1', plan: 'bg-positive', last: 'bg-muted-foreground' } as const;

function Tile({ label, value, ink, children }: { label: string; value: string; ink: string; children?: React.ReactNode }) {
  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 text-card [--muted-foreground:var(--card)] sm:p-6', ink)}>
      <Label>{label}</Label>
      <span className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{value}</span>
      {children}
    </div>
  );
}

/** The Leave sub tab: a year of days, what is booked, and a plan for the rest. */
export function Leave({ asked, onEditSetup }: {
  /** A day to open on, picked: another page's calendar linked to it. */
  asked: string | null;
  onEditSetup: () => void;
}) {
  const { payslips, received, settings, setSettings, saveDataToSupabase, holidayDefaults, fetchedBankHolidays, fetchedBankHolidaysMap } = useFinanceData();
  const { toast } = useToast();
  const lock = useState(false);
  const [saving, setSaving] = lock;
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const today = toISODate(new Date());
  const policy = useMemo(() => normalizeLeavePolicy(settings.leavePolicy), [settings.leavePolicy]);
  const thisLeaveYear = leaveYearOfDate(today, policy.leaveYearStartMonth) ?? Number(today.slice(0, 4));
  const askedYear = asked ? leaveYearOfDate(asked, policy.leaveYearStartMonth) : undefined;
  const [year, setYear] = useState(askedYear ?? thisLeaveYear);
  const [optimizeFor, setOptimizeFor] = useState<OptimalLeaveObjective>('best_value');
  const [prefsByYear, setPrefsByYear] = useState<Record<number, PlanPrefs>>({});
  // Memoised: the planner below reruns whenever this object changes.
  const prefs = useMemo(() => prefsByYear[year] ?? loadPrefs(year), [prefsByYear, year]);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const setPrefs = (next: PlanPrefs) => {
    setPrefsByYear(all => ({ ...all, [year]: next }));
    try { window.localStorage.setItem(planPrefsKey(year), JSON.stringify(next)); } catch { /* private mode: kept for this visit only */ }
  };
  const prefsLine = planPrefsSummary(prefs);
  const [sheet, setSheet] = useState<{ key: number; open: boolean; initial: Partial<BookingDraft>; editing?: UserHoliday } | null>(null);
  const openSheet = (initial: Partial<BookingDraft>, editing?: UserHoliday) =>
    setSheet(s => ({ key: (s?.key ?? 0) + 1, open: true, initial, editing }));
  const bounds = useMemo(() => getLeaveYearBounds(year, policy.leaveYearStartMonth), [year, policy.leaveYearStartMonth]);
  const bookable = (day: string): Partial<BookingDraft> => ({ start: day, end: day });
  const startDay = year === thisLeaveYear ? today : bounds.startIso;
  useAskedToAdd(() => (settings.workHolidays > 0 ? openSheet(bookable(startDay)) : onEditSetup()));

  const allowance = settings.workHolidays;
  const region = settings.ukRegion || 'england-and-wales';
  const birthdayEnabled = !!settings.birthdayLeaveEnabled;
  const birthdayRule = settings.birthdayLeaveRule;
  const birthday = useMemo(
    () => (settings.birthdayMonth && settings.birthdayDay ? { month: settings.birthdayMonth, day: settings.birthdayDay } : null),
    [settings.birthdayMonth, settings.birthdayDay],
  );
  const holidays = useMemo(() => getNormalizedHolidays(settings, holidayDefaults), [settings, holidayDefaults]);
  const bank = useMemo(
    () => bankHolidaysAround(year, bounds.endYear, region, fetchedBankHolidays, fetchedBankHolidaysMap),
    [year, bounds.endYear, region, fetchedBankHolidays, fetchedBankHolidaysMap],
  );
  const paydays = useMemo(() => {
    const slips = payslipsUnseen(payslips, received.pays, settings.paydaySchedule).map(slip => slip.payDate);
    const ahead = paydaysBetween(settings.paydaySchedule, {
      payDayOfMonth: settings.payDayOfMonth, weekday: settings.paydayWeekday, biweeklyAnchor: settings.paydayBiweeklyAnchor,
    }, today, `${year + 2}-01-31`, bank.dates);
    return new Set([
      ...received.pays.map(pay => pay.date), ...slips, ...paydaysAwaited(ahead, [...slips, ...paydaysMet(received.pays)], settings.paydaySchedule),
    ]);
  }, [payslips, received, settings.paydaySchedule, settings.payDayOfMonth, settings.paydayWeekday, settings.paydayBiweeklyAnchor, today, year, bank.dates]);
  const hasAllowance = allowance > 0;

  const lastYear = useMemo(
    () => (hasAllowance
      ? summarizeLeaveYear({
          year: year - 1, asOf: today, allowance, holidays, region, fetchedBankHolidays, fetchedBankHolidaysMap,
          birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday, policy,
        })
      : null),
    [hasAllowance, year, today, allowance, holidays, region, fetchedBankHolidays, fetchedBankHolidaysMap, birthdayEnabled, birthdayRule, birthday, policy],
  );
  const carriedInDays = useMemo(() => carryInFrom(lastYear, policy.maxCarryOverDays), [lastYear, policy.maxCarryOverDays]);

  const buyLeaveCost = useMemo(() => createBuyLeaveCostModel(settings), [settings]);
  const planInputs = useMemo(
    (): LeavePlanInputs | null => (hasAllowance
      ? {
          asOf: today, thisLeaveYear, region, allowance, holidays, fetchedBankHolidays, fetchedBankHolidaysMap,
          birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday, policy, buyLeaveCost, optimizeFor,
          prefsFor: y => prefsByYear[y] ?? loadPrefs(y),
        }
      : null),
    [hasAllowance, today, thisLeaveYear, region, allowance, holidays, fetchedBankHolidays, fetchedBankHolidaysMap, birthdayEnabled, birthdayRule, birthday, policy, buyLeaveCost, optimizeFor, prefsByYear],
  );
  const plan = useMemo(() => (planInputs && year >= thisLeaveYear ? planLeaveYear(year, planInputs) : null), [planInputs, year, thisLeaveYear]);

  const insight = useMemo(
    () => (hasAllowance
      ? summarizeLeaveYear({
          year, asOf: today, allowance, holidays, region, fetchedBankHolidays, fetchedBankHolidaysMap,
          birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday, policy, carriedInDays, plan,
        })
      : null),
    [hasAllowance, year, today, allowance, holidays, region, fetchedBankHolidays, fetchedBankHolidaysMap, birthdayEnabled, birthdayRule, birthday, policy, carriedInDays, plan],
  );
  // Left before an edit: the same summary with the entry taken out, as the sheet will take it out.
  const editing = sheet?.editing;
  const remainingBefore = useMemo(
    () => (editing && hasAllowance
      ? summarizeLeaveYear({
          year, asOf: today, allowance, holidays: removeHolidayWithBirthdayRestoration(holidays, editing.id), region, fetchedBankHolidays,
          fetchedBankHolidaysMap, birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday, policy, carriedInDays,
        }).remaining
      : insight?.remaining ?? 0),
    [editing, hasAllowance, insight, year, today, allowance, holidays, region, fetchedBankHolidays, fetchedBankHolidaysMap, birthdayEnabled, birthdayRule, birthday, policy, carriedInDays],
  );

  const open = useMemo(() => plan?.bridges.filter(b => b.recommended) ?? [], [plan]);
  // The years either side are planned in full by the same call as their own
  // pages; only their dates near the boundary are drawn, never charged to `year`.
  const adjacentOpen = useMemo(() => (planInputs && year >= thisLeaveYear ? neighbourBreaks(year, planInputs) : []), [planInputs, year, thisLeaveYear]);

  const calendar = useMemo(() => {
    const planned = new Set<string>(open.flatMap(b => b.datesToBook));
    for (const b of adjacentOpen) {
      for (const d of b.datesToBook) {
        if (d < bounds.startIso || d > bounds.endIso) planned.add(d);
      }
    }
    return buildCalendar({
      year,
      leaveYearStartMonth: policy.leaveYearStartMonth,
      includeBoundaryMonths: true,
      holidays,
      bankHolidays: bank.map,
      planned,
      windows: [
        ...[...(insight?.continuing ?? []), ...(insight?.breaks ?? [])].map(b => ({ start: b.startDate, end: b.endDate })),
        ...open.map(b => ({ start: b.breakStartDate, end: b.breakEndDate })),
        ...adjacentOpen
          .filter(b => b.breakEndDate < bounds.startIso || b.breakStartDate > bounds.endIso || b.breakStartDate < bounds.startIso || b.breakEndDate > bounds.endIso)
          .map(b => ({ start: b.breakStartDate, end: b.breakEndDate })),
      ],
      today,
    });
  }, [year, bounds.startIso, bounds.endIso, policy.leaveYearStartMonth, holidays, bank, open, adjacentOpen, insight, today]);
  const rows = useMemo(
    () => buildBreakRows({
      breaks: insight?.breaks ?? [],
      continuing: insight?.continuing,
      bridges: plan?.bridges ?? [],
      bankHolidays: bank.map,
      region,
      fetchedBankHolidays,
      existingHolidays: holidays,
    }),
    [insight, plan, bank, region, fetchedBankHolidays, holidays],
  );

  if (!insight || !lastYear) {
    return (
      <section className={cn(CARD, 'flex flex-col items-start gap-4 p-4 sm:p-6')}>
        <h2 className="text-lg font-bold">Set your leave allowance</h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          Tell us how many days of leave you get and, if you have one, your birthday day off. The calendar and the plan for your year build from that.
        </p>
        <button type="button" onClick={onEditSetup} className={PRIMARY}>Set up leave</button>
      </section>
    );
  }

  // Suggested breaks book the way the old page did: its entry builder places the
  // birthday day the planner chose and splits a break with gaps into runs.
  const bookBridges = async (bridges: readonly OptimalHolidayBridge[]) => {
    if (saving) return;
    const countDays = (start: string, end: string) => workingDaysIn(start, end, settings.ukRegion, fetchedBankHolidays);
    const entries = bridges.flatMap((b, i) => buildHolidayEntriesForBridge(b, countDays, i));
    if (entries.length === 0) return;
    const updated = { ...settings, holidaysByUser: [...holidays, ...entries] };
    setSaving(true);
    const saved = await saveDataToSupabase('settings', updated);
    setSaving(false);
    if (!saved) return;
    setSettings(current => current === settings ? updated : current);
    // Several at once is always the whole plan. One alone may rely on the rest for its length, so it gives the days booked.
    toast(bridges.length === 1
      ? { title: `Booked ${bridges[0].label}`, description: `${daysLabel(bridges[0].workingDaysBooked)} booked.` }
      : { title: `Booked ${bridges.length} breaks`, description: `${openOff} more days off.` });
  };
  // Every entry booked in this leave year, so a wrong booking can be taken back out.
  const entries = holidays
    .filter(h => h.endDate >= bounds.startIso && h.startDate <= bounds.endIso)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const removeEntry = (id: string) => {
    const target = holidays.find(h => h.id === id);
    if (!target || saving) return;
    askDelete({
      name: `${target.occasion || 'leave'} on ${shortDate(target.startDate)}`,
      onConfirm: async () => {
        // A birthday day off inside other leave gives that day back to the leave it sat in.
        const updated = { ...settings, holidaysByUser: removeHolidayWithBirthdayRestoration(holidays, id) };
        setSaving(true);
        const saved = await saveDataToSupabase('settings', updated);
        setSaving(false);
        if (saved) setSettings(current => current === settings ? updated : current);
      },
      // The button goes with the entry.
      returnFocusTo: () => document.querySelector<HTMLElement>(`[data-day="${target.startDate}"]`) ?? document.querySelector<HTMLElement>('[data-day][tabindex="0"]'),
    });
  };
  const openLeave = open.reduce((n, b) => n + b.leaveDaysRequired, 0);
  const openUsesBirthday = open.some(b => b.usesBirthdayDay);
  const openNextYearLeave = open.reduce((n, b) => n + (b.nextYearLeaveDays ?? 0), 0);
  const openOff = insight.projected?.daysOff ?? 0;
  const effectiveAllowance = insight.allowance;
  const usedPct = Math.min(100, Math.max(0, Math.round((insight.allowanceUsed / Math.max(1, effectiveAllowance)) * 100)));
  const bars = compareBars({
    bookedOff: insight.daysOff, bookedLeave: insight.leaveDays,
    planOff: insight.projected?.totalDaysOff ?? insight.daysOff, planLeave: insight.projected?.totalLeaveDays ?? insight.leaveDays,
    lastOff: lastYear.daysOff, lastLeave: lastYear.leaveDays,
  });
  const bestValue = bestValueLine(insight.breaks);

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label="Previous year" onClick={() => setYear(year - 1)} className={STEP}><ChevronLeft className="h-4 w-4" /></button>
          <span className="px-2 text-xl font-bold tabular-nums">{bounds.label}</span>
          <button type="button" aria-label="Next year" onClick={() => setYear(year + 1)} className={STEP}><ChevronRight className="h-4 w-4" /></button>
          {year > thisLeaveYear && <span className="pl-2 text-xs text-muted-foreground">Future year: bank holidays follow the usual rules.</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={() => openSheet({ ...bookable(startDay), kind: 'sick' })} className={GHOST}>Record sick day</button>
          <button type="button" disabled={saving} onClick={() => openSheet(bookable(startDay))} className={PRIMARY}>Book leave</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        <Tile label="Left" ink="bg-chart-4" value={`${fmtDays(insight.remaining)} days`}>
          <div role="img" aria-label={`${fmtDays(insight.allowanceUsed)} of ${fmtDays(effectiveAllowance)} days used`} className="h-2 ticks overflow-hidden bg-card/30">
            <div className="h-full bg-card" style={{ width: `${usedPct}%` }} />
          </div>
        </Tile>
        <Tile label="Booked" ink={BAR_CLASS.booked} value={`${fmtDays(insight.allowanceUsed)} days`}>
          <span className="text-xs text-muted-foreground">{insight.sickDays > 0 ? `plus ${daysLabel(insight.sickDays)} sick, never taken from leave` : 'annual leave this year'}</span>
        </Tile>
        <Tile label="Planned" ink={BAR_CLASS.plan} value={`${fmtDays(openLeave)} days`}>
          <span className="text-xs text-muted-foreground">
            {open.length > 0
              ? `across ${open.length} suggested ${open.length === 1 ? 'break' : 'breaks'}${openUsesBirthday ? ' + birthday' : ''}${openNextYearLeave > 0 ? ` (+ ${fmtDays(openNextYearLeave)} next yr)` : ''}`
              : 'nothing suggested'}
          </span>
        </Tile>
        <Tile label="Allowance" ink="bg-chart-2" value={birthdayEnabled ? `${fmtDays(effectiveAllowance)} + 1` : fmtDays(effectiveAllowance)}>
          <span className="text-xs text-muted-foreground">
            {carriedInDays > 0
              ? `${fmtDays(allowance)} + ${fmtDays(carriedInDays)} carried in${birthdayEnabled ? ' + birthday' : ''}`
              : birthdayEnabled
                ? 'plus your birthday day off'
                : 'days a year'}
          </span>
        </Tile>
      </div>

      <LeaveYear
        asked={askedYear === year ? asked : null}
        paydays={paydays}
        months={calendar.months}
        rows={rows}
        entries={entries}
        remaining={insight.remaining}
        today={today}
        lock={lock}
        onYear={by => setYear(year + by)}
        onOptions={openSheet}
        onBookBridge={bridge => { void bookBridges([bridge]); }}
        onEdit={h => openSheet(draftFromHoliday(h), h)}
        onRemove={removeEntry}
      />

      <section aria-label="Plan your year" className={cn(CARD, 'flex flex-col gap-4 p-4 sm:p-6')}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex max-w-2xl flex-col gap-2">
            <Label>Plan your year</Label>
            <h2 className="text-xl leading-snug">
              {planHeadline({
                openCount: open.length,
                openLeave,
                openBirthday: openUsesBirthday,
                openNextYearLeave,
                openOff,
                remaining: insight.remaining,
                carryOver: plan?.recommendedCarryOverDays ?? 0,
              })}
            </h2>
            <span className="text-xs text-muted-foreground">
              {optimizeFor === 'best_value' ? 'Highest-efficiency deals first' : 'Most days off for your allowance'}
              {year === thisLeaveYear ? ' · rest of the year' : ''}
              {prefsLine && ` · ${prefsLine}`} ·{' '}
              <button type="button" onClick={onEditSetup} className="inline-flex min-h-11 items-center font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Change leave policy, allowance or birthday rule
              </button>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Optimiser goal" className={SEG_BOX}>
              {(
                [
                  { key: 'best_value', label: 'Best value' },
                  { key: 'max_days', label: 'Max days' },
                ] as const
              ).map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={optimizeFor === opt.key}
                  onClick={() => setOptimizeFor(opt.key)}
                  className={cn(
                    'inline-flex min-h-9 items-center rounded-full px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    optimizeFor === opt.key ? SEG_ON : SEG_OFF,
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {plan && (
              <button type="button" aria-haspopup="dialog" onClick={() => setPrefsOpen(true)} className={GHOST}>
                Preferences{prefsLine && <span className="sr-only"> (some set)</span>}
                {prefsLine && <span aria-hidden="true" className="ml-2 size-2 rounded-full bg-primary" />}
              </button>
            )}
            {open.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => bookBridges(open)}
                className={PRIMARY}
              >
                {open.length === 1 ? 'Book it' : `Book all ${open.length}`}
              </button>
            )}
          </div>
        </div>

        {plan && plan.carryOverAtRiskDays > 0 && plan.carryOverExpiryIso && (
          <div className="rounded-xl bg-chart-4/10 px-4 py-3 text-xs leading-relaxed">
            <b>{daysLabel(plan.carryOverAtRiskDays)} of carried-over leave</b> still need to be booked on or before <b>{plan.carryOverExpiryIso}</b> or they will expire.
          </div>
        )}

        {plan?.buyRecommendation && (
          <div className="flex flex-col gap-2 rounded-xl bg-well p-4 text-xs leading-relaxed">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="text-sm text-foreground">
                Buy {daysLabel(plan.buyRecommendation.daysToBuy)} → +{plan.buyRecommendation.extraDaysOff} extra days off ({plan.buyRecommendation.marginalEfficiency.toFixed(1)}×)
              </b>
              {plan.buyRecommendation.windowNote && (
                <span className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold',
                  plan.buyRecommendation.windowOpen ? 'bg-positive/10 text-positive' : 'bg-muted text-muted-foreground',
                )}>
                  {plan.buyRecommendation.windowNote}
                </span>
              )}
            </div>
            {plan.buyRecommendation.netCost !== null && (
              <p className="text-muted-foreground">
                Estimated cost: <b className="text-foreground">{formatGBP(plan.buyRecommendation.netCost)}</b> take-home
                {plan.buyRecommendation.grossCost !== null && policy.buyLeaveSalarySacrifice
                  ? ` (${formatGBP(plan.buyRecommendation.grossCost)} gross via salary sacrifice)`
                  : ''}
                {plan.buyRecommendation.netCostPerDayOff !== null
                  ? ` · ${formatGBP(plan.buyRecommendation.netCostPerDayOff)} per extra day off`
                  : ''}
              </p>
            )}
            {plan.buyRecommendation.unlockedBridges.length > 0 && (
              <p className="text-muted-foreground">
                Unlocks: {plan.buyRecommendation.unlockedBridges.map(b => `${b.label} (${b.totalDaysOff} off)`).join(', ')}.
              </p>
            )}
          </div>
        )}

        <ul className="flex flex-col gap-2 text-xs [container-type:inline-size]">
          {bars.map(b => (
            <li key={b.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 [@container(min-width:36rem)]:grid-cols-[8rem_minmax(0,1fr)_16rem]">
              <span className="text-muted-foreground">{b.label}</span>
              <span className="text-right tabular-nums [@container(min-width:36rem)]:order-last"><b>{b.off}</b> {b.note}</span>
              <div className="col-span-2 h-2 [@container(min-width:36rem)]:col-span-1">
                <div className={cn('ticks h-full', BAR_CLASS[b.key])} style={{ width: `${b.pct}%` }} />
              </div>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-2 rounded-xl bg-muted p-4 text-xs leading-relaxed">
          <span>{lastYearLine(lastYear)}</span>
          {bestValue && <span>{bestValue}</span>}
          <span>{checksLine(insight.issues)}</span>
        </div>
      </section>

      {sheet && (
        <BookLeaveSheet
          key={sheet.key}
          open={sheet.open}
          onOpenChange={o => setSheet(s => s && { ...s, open: o })}
          initial={sheet.initial}
          editing={sheet.editing}
          remaining={remainingBefore}
          lock={lock}
        />
      )}
      <PlanPrefsSheet open={prefsOpen} onOpenChange={setPrefsOpen} prefs={prefs} onChange={setPrefs} yearLabel={plan?.leaveYearLabel ?? String(year)} />
      {deleteDialog}
    </div>
  );
}
