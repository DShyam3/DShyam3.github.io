import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import {
  getLeaveYearBounds,
  leaveYearOfDate,
  normalizeLeavePolicy,
  planOptimalHolidays,
  resolveBankHolidaysForYear,
  toISODate,
} from '@/lib/finance';
import { summarizeLeaveYear } from '@/lib/finance/leave-insights';
import { formatGBP } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import type { OptimalHolidayBridge, OptimalLeaveObjective } from '@/lib/finance/holiday-planner';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { removeHolidayWithBirthdayRestoration, type UserHoliday } from '@/lib/finance/holiday-core';
import { createBuyLeaveCostModel, getNormalizedHolidays } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import { buildHolidayEntriesForBridge, workingDaysIn } from '../../surfaces/tax-income-helpers';
import { BookLeaveSheet } from './BookLeaveSheet';
import { LeaveCalendar } from './LeaveCalendar';
import { PlanPrefsSheet } from './PlanPrefsSheet';
import { parsePlanPrefs, planPrefsKey, planPrefsSummary, plannerPrefs, type PlanPrefs } from './plan-prefs';
import {
  bestValueLine,
  buildBreakRows,
  buildCalendar,
  checksLine,
  compareBars,
  canEditEntry,
  daysLabel,
  draftFromHoliday,
  fmtDays,
  lastYearLine,
  planHeadline,
  shortDate,
  type BookingDraft,
  type BreakRow,
} from './leave-model';

const CARD = 'rounded-2xl border border-border bg-card shadow-sm';
const GHOST = 'inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const PRIMARY = 'inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const STEP = 'inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Kept in this browser per leave year, as the old page did, so they carry over.
const loadPrefs = (year: number): PlanPrefs => {
  try {
    const raw = window.localStorage.getItem(planPrefsKey(year));
    return parsePlanPrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return parsePlanPrefs(null);
  }
};

const STRIP_CLASS: Record<BreakRow['strip'][number], string> = {
  leave: 'bg-primary',
  planned: 'border-2 border-dashed border-primary',
  bank: 'border border-positive bg-positive/10',
  off: 'bg-primary/10',
};
const BAR_CLASS = { booked: 'bg-primary', plan: 'bg-positive', last: 'bg-muted-foreground' } as const;

function Tile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-5')}>
      <DotMatrixText text={label.toUpperCase()} size="xs" />
      <span className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{value}</span>
      {children}
    </div>
  );
}

/** The Leave sub tab: a year of days, what is booked, and a plan for the rest. */
export function Leave({ onEditSetup }: { onEditSetup: () => void }) {
  const { settings, setSettings, saveDataToSupabase, holidayDefaults, fetchedBankHolidays, fetchedBankHolidaysMap } = useFinanceData();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const today = toISODate(new Date());
  const policy = useMemo(() => normalizeLeavePolicy(settings.leavePolicy), [settings.leavePolicy]);
  const thisLeaveYear = leaveYearOfDate(today, policy.leaveYearStartMonth) ?? Number(today.slice(0, 4));
  const [year, setYear] = useState(thisLeaveYear);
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
  const allowance = settings.workHolidays;
  const region = settings.ukRegion || 'england-and-wales';
  const birthdayEnabled = !!settings.birthdayLeaveEnabled;
  const birthdayRule = settings.birthdayLeaveRule;
  const birthday = useMemo(
    () => (settings.birthdayMonth && settings.birthdayDay ? { month: settings.birthdayMonth, day: settings.birthdayDay } : null),
    [settings.birthdayMonth, settings.birthdayDay],
  );
  const holidays = useMemo(() => getNormalizedHolidays(settings, holidayDefaults), [settings, holidayDefaults]);
  const bank = useMemo(() => {
    const years = [...new Set([year - 1, year, bounds.endYear, bounds.endYear + 1])];
    const map: Record<string, string> = {};
    const dates: string[] = [];
    for (const y of years) {
      const resolved = resolveBankHolidaysForYear(y, region, fetchedBankHolidays, fetchedBankHolidaysMap);
      for (const d of resolved.dates) {
        if (!map[d]) dates.push(d);
        map[d] = resolved.map[d] || 'Bank Holiday';
      }
    }
    dates.sort();
    return { dates, map };
  }, [year, bounds.endYear, region, fetchedBankHolidays, fetchedBankHolidaysMap]);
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
  const carriedInDays = useMemo(() => {
    if (!lastYear || policy.maxCarryOverDays <= 0 || lastYear.allowanceUsed <= 0) return 0;
    return Math.min(policy.maxCarryOverDays, Math.max(0, lastYear.remaining));
  }, [lastYear, policy.maxCarryOverDays]);

  const insight = useMemo(
    () => (hasAllowance
      ? summarizeLeaveYear({
          year, asOf: today, allowance, holidays, region, fetchedBankHolidays, fetchedBankHolidaysMap,
          birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday, policy, carriedInDays,
        })
      : null),
    [hasAllowance, year, today, allowance, holidays, region, fetchedBankHolidays, fetchedBankHolidaysMap, birthdayEnabled, birthdayRule, birthday, policy, carriedInDays],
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
  const buyLeaveCost = useMemo(() => createBuyLeaveCostModel(settings), [settings]);
  const plan = useMemo(
    () => (hasAllowance && year >= thisLeaveYear
      ? planOptimalHolidays({
          year, region, annualAllowance: allowance, bankHolidays: bank.dates, bankHolidaysMap: bank.map, existingHolidays: holidays,
          birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday,
          asOfDate: year === thisLeaveYear ? today : undefined,
          policy, carriedInDays, buyLeaveCost, optimizeFor, ...plannerPrefs(prefs),
        })
      : null),
    [hasAllowance, year, thisLeaveYear, today, region, allowance, bank, holidays, birthdayEnabled, birthdayRule, birthday, policy, carriedInDays, buyLeaveCost, optimizeFor, prefs],
  );

  const open = useMemo(() => plan?.bridges.filter(b => b.recommended) ?? [], [plan]);
  // Lightly compute adjacent years' plans only so the Prev/Next year boundary cards
  // show how surrounding holidays line up across the year boundary (never charged to `year`).
  const adjacentOpen = useMemo(() => {
    if (!hasAllowance || year < thisLeaveYear) return [];
    const out: OptimalHolidayBridge[] = [];
    if (year - 1 >= thisLeaveYear) {
      const prevPlan = planOptimalHolidays({
        year: year - 1, region, annualAllowance: allowance, existingHolidays: holidays,
        birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday,
        asOfDate: year - 1 === thisLeaveYear ? today : undefined,
        policy, optimizeFor, ...plannerPrefs(prefsByYear[year - 1] ?? loadPrefs(year - 1)),
      });
      out.push(...prevPlan.bridges.filter(b => b.recommended));
    }
    const nextPlan = planOptimalHolidays({
      year: year + 1, region, annualAllowance: allowance, existingHolidays: holidays,
      birthdayLeaveEnabled: birthdayEnabled, birthdayLeaveRule: birthdayRule, birthday,
      // Each year plans with its own saved preferences.
      policy, optimizeFor, ...plannerPrefs(prefsByYear[year + 1] ?? loadPrefs(year + 1)),
    });
    out.push(...nextPlan.bridges.filter(b => b.recommended));
    return out;
  }, [hasAllowance, year, thisLeaveYear, region, allowance, holidays, birthdayEnabled, birthdayRule, birthday, today, policy, optimizeFor, prefsByYear]);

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
        ...(insight?.breaks ?? []).map(b => ({ start: b.startDate, end: b.endDate })),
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
      bridges: plan?.bridges ?? [],
      bankHolidays: bank.map,
      booked: calendar.booked,
      region,
      fetchedBankHolidays,
      existingHolidays: holidays,
    }),
    [insight, plan, bank, calendar, region, fetchedBankHolidays, holidays],
  );

  if (!insight || !lastYear) {
    return (
      <section className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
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
    const off = bridges.reduce((n, b) => n + b.totalDaysOff, 0);
    toast({ title: bridges.length === 1 ? `Booked ${bridges[0].label}` : `Booked ${bridges.length} breaks`, description: `${off} days off.` });
  };
  // Every entry booked in this leave year, so a wrong booking can be taken back out.
  const entries = holidays
    .filter(h => h.endDate >= bounds.startIso && h.startDate <= bounds.endIso)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const removeEntry = (id: string) => {
    const target = holidays.find(h => h.id === id);
    if (!target) return;
    askDelete({
      name: `${target.occasion || 'leave'} on ${shortDate(target.startDate)}`,
      onConfirm: async () => {
        // A birthday day off inside other leave gives that day back to the leave it sat in.
        const updated = { ...settings, holidaysByUser: removeHolidayWithBirthdayRestoration(holidays, id) };
        if (!await saveDataToSupabase('settings', updated)) return;
        setSettings(current => current === settings ? updated : current);
      },
    });
  };
  const openLeave = open.reduce((n, b) => n + b.leaveDaysRequired, 0);
  const openNextYearLeave = open.reduce((n, b) => n + (b.nextYearLeaveDays ?? 0), 0);
  const openOff = open.reduce((n, b) => n + b.totalDaysOff, 0);
  const effectiveAllowance = insight.allowance;
  const usedPct = Math.min(100, Math.max(0, Math.round((insight.allowanceUsed / Math.max(1, effectiveAllowance)) * 100)));
  const bars = compareBars({
    bookedOff: insight.daysOff, bookedLeave: insight.leaveDays,
    planOff: insight.projected?.totalDaysOff ?? insight.daysOff, planLeave: insight.projected?.totalLeaveDays ?? insight.leaveDays,
    lastOff: lastYear.daysOff, lastLeave: lastYear.leaveDays,
  });
  const bestValue = bestValueLine(insight.breaks);
  const bookable = (day: string): Partial<BookingDraft> => ({ start: day, end: day });
  const startDay = year === thisLeaveYear ? today : bounds.startIso;

  return (
    <div className="flex min-w-0 flex-col gap-6">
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

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Left" value={`${fmtDays(insight.remaining)} days`}>
          <div role="img" aria-label={`${fmtDays(insight.allowanceUsed)} of ${fmtDays(effectiveAllowance)} days used`} className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${usedPct}%` }} />
          </div>
        </Tile>
        <Tile label="Booked" value={`${fmtDays(insight.allowanceUsed)} days`}>
          <span className="text-xs text-muted-foreground">{insight.sickDays > 0 ? `plus ${daysLabel(insight.sickDays)} sick, never taken from leave` : 'annual leave this year'}</span>
        </Tile>
        <Tile label="Planned" value={`${fmtDays(openLeave)} days`}>
          <span className="text-xs text-muted-foreground">
            {open.length > 0
              ? `across ${open.length} suggested ${open.length === 1 ? 'break' : 'breaks'}${openNextYearLeave > 0 ? ` (+ ${fmtDays(openNextYearLeave)} next yr)` : ''}`
              : 'nothing suggested'}
          </span>
        </Tile>
        <Tile label="Allowance" value={birthdayEnabled ? `${fmtDays(effectiveAllowance)} + 1` : fmtDays(effectiveAllowance)}>
          <span className="text-xs text-muted-foreground">
            {carriedInDays > 0
              ? `${fmtDays(allowance)} + ${fmtDays(carriedInDays)} carried in${birthdayEnabled ? ' + birthday' : ''}`
              : birthdayEnabled
                ? 'plus your birthday day off'
                : 'days a year'}
          </span>
        </Tile>
      </div>

      <LeaveCalendar months={calendar.months} />

      <section aria-label="Plan your year" className={cn(CARD, 'flex flex-col gap-5 p-4 sm:p-6')}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex max-w-2xl flex-col gap-2">
            <DotMatrixText text="PLAN YOUR YEAR" size="xs" />
            <h2 className="text-xl leading-snug">
              {planHeadline({
                openCount: open.length,
                openLeave,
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
            <div role="radiogroup" aria-label="Optimiser goal" className="flex gap-1 rounded-xl bg-muted p-1">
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
                    'inline-flex min-h-9 items-center rounded-lg px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    optimizeFor === opt.key ? 'bg-card font-bold text-foreground shadow-sm' : 'text-muted-foreground',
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
          <div className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs leading-relaxed">
            <b>{daysLabel(plan.carryOverAtRiskDays)} of carried-over leave</b> still need to be booked on or before <b>{plan.carryOverExpiryIso}</b> or they will expire.
          </div>
        )}

        {plan?.buyRecommendation && (
          <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs leading-relaxed">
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

        <ul className="flex flex-col gap-3 text-xs">
          {bars.map(b => (
            <li key={b.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[8rem_minmax(0,1fr)_12rem]">
              <span className="text-muted-foreground">{b.label}</span>
              <span className="text-right sm:order-last"><b>{b.off}</b> {b.note}</span>
              <div className="col-span-2 h-2 overflow-hidden rounded-full bg-muted sm:col-span-1">
                <div className={cn('h-full rounded-full', BAR_CLASS[b.key])} style={{ width: `${b.pct}%` }} />
              </div>
            </li>
          ))}
        </ul>

        {rows.length === 0 ? (
          <p className="border-t border-border pt-4 text-sm text-muted-foreground">
            {year < thisLeaveYear ? 'No leave was booked this year.' : 'No breaks yet. Book leave and the days around it show here.'}
          </p>
        ) : (
          <ul className="flex flex-col">
            {rows.map(r => (
              <li key={r.key} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border py-4">
                <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
                  <b className="break-words text-sm">{r.label}</b>
                  <span className="text-xs text-muted-foreground">{r.dates} · back {r.back}</span>
                </div>
                <div aria-hidden="true" className="flex flex-wrap gap-1">
                  {r.strip.map((k, i) => <span key={i} className={cn('h-4 w-4 rounded-sm', STRIP_CLASS[k])} />)}
                </div>
                <span className="text-xs sm:w-44">
                  <b>{fmtDays(r.leave)}{r.nextYearLeave ? ` + ${fmtDays(r.nextYearLeave)} next yr` : ''}</b> → {r.off} off{r.ratio && ` · ${r.ratio}`}
                </span>
                <span className="flex sm:w-24 sm:justify-end">
                  {r.state === 'booked' ? (
                    <span className="rounded-full bg-positive/10 px-3 py-2 text-xs font-bold text-positive">Booked</span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Book ${r.label}`}
                      disabled={saving}
                      onClick={() => r.bridge && bookBridges([r.bridge])}
                      className="inline-flex min-h-11 items-center rounded-lg border border-primary px-4 text-xs font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Book
                    </button>
                  )}
                </span>
                {r.alt && (
                  <span className="flex basis-full flex-wrap items-center gap-2 text-xs text-muted-foreground sm:pl-4">
                    <span>Or {r.alt}</span>
                    {r.altBridge && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => r.altBridge && bookBridges([r.altBridge])}
                        className="inline-flex min-h-9 items-center font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Book instead
                      </button>
                    )}
                  </span>
                )}
                {r.nearbyTip && (
                  <span className="basis-full text-xs text-primary sm:pl-4">
                    Tip: {r.nearbyTip.reason} ({shortDate(r.nearbyTip.breakStartDate)} – {shortDate(r.nearbyTip.breakEndDate)}).
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {entries.length > 0 && (
          <details className="border-t border-border pt-4">
            <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Booked entries ({entries.length})
            </summary>
            <ul className="flex flex-col">
              {entries.map(h => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-2 text-sm first:border-t-0">
                  <span className="min-w-0 flex-1 basis-40 break-words">
                    {h.occasion || 'Leave'}
                    {h.type && h.type !== 'holiday' && <span className="text-muted-foreground"> · {h.type === 'sick' ? 'sick' : 'birthday'}</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {h.startDate === h.endDate ? shortDate(h.startDate) : `${shortDate(h.startDate)} – ${shortDate(h.endDate)}`}
                    {h.halfDay ? ` · ${h.halfDay === 'am' ? 'morning' : 'afternoon'}` : ''} · {daysLabel(h.count)}
                  </span>
                  {canEditEntry(h) && <button
                    type="button"
                    disabled={saving}
                    aria-haspopup="dialog"
                    onClick={() => openSheet(draftFromHoliday(h), h)}
                    className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Edit<span className="sr-only"> {h.occasion || 'leave'} on {shortDate(h.startDate)}</span>
                  </button>}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => removeEntry(h.id)}
                    className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Remove<span className="sr-only"> {h.occasion || 'leave'} on {shortDate(h.startDate)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}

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
        />
      )}
      <PlanPrefsSheet open={prefsOpen} onOpenChange={setPrefsOpen} prefs={prefs} onChange={setPrefs} yearLabel={plan?.leaveYearLabel ?? String(year)} />
      {deleteDialog}
    </div>
  );
}
