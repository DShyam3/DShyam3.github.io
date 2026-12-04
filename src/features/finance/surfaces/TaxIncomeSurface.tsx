/**
 * Tax & Income — the Income surface (REHAUL_PLAN.md 7.C).
 *
 * Owns the payroll breakdown, the holiday tracker and the package-benefits
 * dialog. The pay maths comes from useFinanceTotals, shared with Home.
 */

import { useEffect, useMemo, useState } from 'react';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useToast } from '@/hooks/use-toast';
import { useFinanceData } from '../FinanceDataContext';
import { MONTH_NAMES, getPlanName } from '../finance-defaults';
import { Button, buttonVariants } from '@/components/ui/button';
import { Calendar as DayCalendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { InfoTip } from '@/components/ui/info-tip';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { FinanceSettings, HalfDay, LeaveType, PackageBenefit, PackageBenefitKind, UserHoliday } from '@/features/finance/finance-types';
import { formatGBP } from '@/features/finance/utils/calculations';
import {
  BIRTHDAY_LEAVE_RULES,
  BIRTHDAY_LEAVE_RULE_LABELS,
  HALF_DAY,
  OPTIMAL_BREAK_STYLES,
  OPTIMAL_BREAK_STYLE_LABELS,
  OPTIMAL_LEAVE_BIASES,
  OPTIMAL_LEAVE_BIAS_LABELS,
  UK_EMPLOYEE_NI,
  UK_STATUTORY_PERSONAL_ALLOWANCE,
  adjustHolidayCountForBirthday,
  hasBirthdaySickOverlap,
  calculateWorkingDaysInRange,
  calendarParts,
  findBirthdayDayForHolidayRange,
  findHolidayCoveringDate,
  formatDatesToBookUk,
  formatHolidayDates,
  formatUkDate,
  getBirthdayLeaveWindow,
  getBookedDaysForMonth,
  getDaysInMonth,
  getStartDayOfWeek,
  isHalfDay,
  planOptimalHolidays,
  removeHolidayWithBirthdayRestoration,
  isCountableLeaveRange,
  resolveBankHolidaysForRange,
  resolveBankHolidaysForYear,
  expectedLeaveCount,
  summariseLeaveRange,
  toISODate,
  validateBirthdayLeaveBooking,
  type BirthdayLeaveRule,
  type OptimalBreakStyle,
  type OptimalHolidayBridge,
  type OptimalLeaveBias,
} from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Gift, Minus, Pencil, Plus, PoundSterling, RotateCcw, Settings, SlidersHorizontal, Sparkles, Trash2, TrendingUp } from 'lucide-react';
import { useFinanceTotals } from '../useFinanceTotals';
import { PayslipsSection } from '../components/PayslipsSection';
import { PillSwitch } from '../components/PillSwitch';
import { TakeHomeSlices } from '../components/TakeHomeSlices';
import { benefitValueOf, getNormalizedHolidays } from '../finance-calcs';

import {
  BENEFIT_KINDS,
  BENEFIT_PRESETS,
  HALF_DAY_BUTTON,
  HALF_DAY_LABEL,
  MAX_INLINE_BRIDGES,
  PENSION_TYPE_LABEL,
  PERIODS,
  RATE_MODES,
  bankHolidaysForLeave as resolveLeaveBankHolidays,
  buildHolidayEntriesForBridge as createHolidayEntriesForBridge,
  countOf,
  countRemainingBankHolidays,
  formatGBPNoPence,
  getBirthdayEntryInsideRange as findBirthdayEntryInsideRange,
  isoToLocalDate,
  shortUkDate,
  workingDaysIn as countWorkingDaysIn,
  type BreakdownRow,
  type Period,
} from './tax-income-helpers';

export {
  BENEFIT_KINDS,
  BENEFIT_PRESETS,
  HALF_DAY_BUTTON,
  HALF_DAY_LABEL,
  MAX_INLINE_BRIDGES,
  PENSION_TYPE_LABEL,
  PERIODS,
  RATE_MODES,
  countOf,
  countRemainingBankHolidays,
  formatGBPNoPence,
  isoToLocalDate,
  shortUkDate,
  type BreakdownRow,
  type Period,
};
export {
  bankHolidaysForLeave,
  buildHolidayEntriesForBridge,
  getBirthdayEntryInsideRange,
  workingDaysIn,
} from './tax-income-helpers';

interface HolidayMaximiserPrefs {
  bias: OptimalLeaveBias;
  breakStyle: OptimalBreakStyle;
  reserveDays: number;
  extendBookedHolidays: boolean;
  preferredMonths: number[];
  avoidMonths: number[];
  minBreakDays: number | null;
  maxBreakDays: number | null;
}

const DEFAULT_MAXIMISER_PREFS: HolidayMaximiserPrefs = {
  bias: 'balanced',
  breakStyle: 'balanced',
  reserveDays: 0,
  extendBookedHolidays: true,
  preferredMonths: [],
  avoidMonths: [],
  minBreakDays: null,
  maxBreakDays: null,
};

const MAXIMISER_PREFS_STORAGE_PREFIX = 'finance:holiday-maximiser-prefs:';
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const isValidMonth = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12;

const loadMaximiserPrefs = (year: number): HolidayMaximiserPrefs => {
  try {
    const raw = window.localStorage.getItem(`${MAXIMISER_PREFS_STORAGE_PREFIX}${year}`);
    if (!raw) return DEFAULT_MAXIMISER_PREFS;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_MAXIMISER_PREFS;
    const obj = parsed as Record<string, unknown>;
    const bias = OPTIMAL_LEAVE_BIASES.includes(obj.bias as OptimalLeaveBias)
      ? (obj.bias as OptimalLeaveBias)
      : DEFAULT_MAXIMISER_PREFS.bias;
    const breakStyle = OPTIMAL_BREAK_STYLES.includes(obj.breakStyle as OptimalBreakStyle)
      ? (obj.breakStyle as OptimalBreakStyle)
      : DEFAULT_MAXIMISER_PREFS.breakStyle;
    const reserveDays =
      typeof obj.reserveDays === 'number' && Number.isFinite(obj.reserveDays)
        ? Math.max(0, Math.min(30, Math.floor(obj.reserveDays)))
        : 0;
    const extendBookedHolidays =
      typeof obj.extendBookedHolidays === 'boolean' ? obj.extendBookedHolidays : true;
    const preferredMonths = Array.isArray(obj.preferredMonths)
      ? [...new Set(obj.preferredMonths.filter(isValidMonth))]
      : [];
    const avoidMonths = Array.isArray(obj.avoidMonths)
      ? [...new Set(obj.avoidMonths.filter(m => isValidMonth(m) && !preferredMonths.includes(m)))]
      : [];
    const minBreakDays =
      typeof obj.minBreakDays === 'number' && Number.isFinite(obj.minBreakDays) && obj.minBreakDays > 0
        ? Math.floor(obj.minBreakDays)
        : null;
    const maxBreakDays =
      typeof obj.maxBreakDays === 'number' && Number.isFinite(obj.maxBreakDays) && obj.maxBreakDays > 0
        ? Math.floor(obj.maxBreakDays)
        : null;
    return {
      bias,
      breakStyle,
      reserveDays,
      extendBookedHolidays,
      preferredMonths,
      avoidMonths,
      minBreakDays,
      maxBreakDays,
    };
  } catch {
    return DEFAULT_MAXIMISER_PREFS;
  }
};

const saveMaximiserPrefs = (year: number, prefs: HolidayMaximiserPrefs): void => {
  try {
    window.localStorage.setItem(`${MAXIMISER_PREFS_STORAGE_PREFIX}${year}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private-mode errors
  }
};

interface TaxIncomeSurfaceProps {
  /** Both dialogs still live in the page: Settings is opened from Time Spent
   *  too, and its "Manage Perks" button opens the benefits one. */
  setIsSettingsOpen: (open: boolean) => void;
  isBenefitsDialogOpen: boolean;
  setIsBenefitsDialogOpen: (open: boolean) => void;
}

export default function TaxIncomeSurface({
  setIsSettingsOpen,
  isBenefitsDialogOpen,
  setIsBenefitsDialogOpen,
}: TaxIncomeSurfaceProps) {
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const {
    holidayDefaults,
    saveDataToSupabase,
    setSettings,
    settings,
    fetchingHolidays,
    fetchedBankHolidays,
    fetchedBankHolidaysMap,
    profileId,
    breakdownRateMode,
    setBreakdownRateMode,
  } = useFinanceData();

  const {
    results, breakdownRates, breakdownWorkingDays,
  } = useFinanceTotals();

  // Only read when the card is too narrow for all five period columns.
  const [period, setPeriod] = useState<Period>('monthly');

  // From the engine's own rates, which are what the figure uses.
  const nationalInsuranceNote =
    `${UK_EMPLOYEE_NI.mainRate * 100}% (${formatGBPNoPence(UK_EMPLOYEE_NI.lowerThreshold)}–${formatGBPNoPence(UK_EMPLOYEE_NI.upperThreshold)}), ${UK_EMPLOYEE_NI.upperRate * 100}% above`;

  // Package, then what comes off the salary, then what lands. Take-home is
  // base salary less deductions; employer pension and perks never pass
  // through pay, so the package total is not what the deductions come from.
  const breakdownGroups: BreakdownRow[][] = [
    [
      { key: 'salary', label: 'Base salary', rates: breakdownRates.preTax },
      ...(results.employerPensionRate > 0 ? [{
        key: 'employer-pension', label: `Employer pension (${settings.employerPensionPercent}%)`,
        rates: breakdownRates.employerPension, sign: '+' as const, tone: 'text-positive',
      }] : []),
      ...(results.totalBenefitsValue > 0 ? [{
        key: 'benefits', label: `Benefits & perks (${settings.packageBenefits?.length || 0})`,
        note: (settings.packageBenefits || []).map(b => `${b.emoji || '🎁'} ${b.name}`).join(', '),
        rates: breakdownRates.benefits, sign: '+' as const, tone: 'text-positive',
      }] : []),
      { key: 'package', label: 'Total package', rates: breakdownRates.totalPackage, kind: 'total' },
    ],
    [
      ...(results.personalPensionRate > 0 ? [{
        key: 'pension', label: `Personal pension (${settings.personalPensionPercent}%)`,
        note: PENSION_TYPE_LABEL[settings.pensionType], rates: breakdownRates.pension, sign: '-' as const,
      }] : []),
      ...(results.incomeTax > 0 ? [{ key: 'tax', label: 'Income tax', rates: breakdownRates.tax, sign: '-' as const }] : []),
      ...(results.nationalInsurance > 0 ? [{
        key: 'ni', label: 'National Insurance', note: nationalInsuranceNote,
        rates: breakdownRates.ni, sign: '-' as const,
      }] : []),
      ...(results.studentLoan > 0 ? [{
        key: 'student-loan', label: `Student loan (${getPlanName(settings.studentLoanPlan)})`,
        rates: breakdownRates.studentLoan, sign: '-' as const,
      }] : []),
      ...(results.benefitTaxDeduction > 0 ? [{
        key: 'benefit-tax',
        label: 'Benefit-in-kind tax',
        note: (settings.packageBenefits || [])
          .filter(b => b.kind !== 'cash')
          .map(b => `${b.emoji || '🎁'} ${b.name}`)
          .join(', '),
        rates: breakdownRates.benefitTax,
        sign: '-' as const,
      }] : []),
      {
        key: 'deductions', label: 'Total deductions', rates: breakdownRates.deductions,
        sign: '-', tone: 'text-destructive', kind: 'total',
      },
    ],
    [
      {
        key: 'take-home', label: 'Take-home pay', note: 'Base salary less deductions',
        rates: breakdownRates.postTax, tone: 'text-positive', kind: 'result',
      },
    ],
  ];

  // Benefits & Perks Manager Dialog State
  const [isMinimumsDialogOpen, setIsMinimumsDialogOpen] = useState(false);
  const [isAddBenefitOpen, setIsAddBenefitOpen] = useState(false);
  const [selectedBenefitPreset, setSelectedBenefitPreset] = useState<string>('custom');
  const [editingBenefitId, setEditingBenefitId] = useState<string | null>(null);
  const [newBenefitName, setNewBenefitName] = useState('');
  const [newBenefitAmount, setNewBenefitAmount] = useState('');
  const [newBenefitType, setNewBenefitType] = useState<'monetary' | 'percentage'>('monetary');
  const [newBenefitEmoji, setNewBenefitEmoji] = useState('🎁');
  const [newBenefitNotes, setNewBenefitNotes] = useState('');
  const [newBenefitKind, setNewBenefitKind] = useState<PackageBenefitKind>('benefit-in-kind');

  const resetBenefitForm = () => {
    setIsAddBenefitOpen(false);
    setSelectedBenefitPreset('custom');
    setEditingBenefitId(null);
    setNewBenefitName('');
    setNewBenefitAmount('');
    setNewBenefitType('monetary');
    setNewBenefitEmoji('🎁');
    setNewBenefitNotes('');
    setNewBenefitKind('benefit-in-kind');
  };

  const handleSelectBenefitPreset = (presetKey: string) => {
    setSelectedBenefitPreset(presetKey);
    const preset = BENEFIT_PRESETS.find(p => p.key === presetKey);
    if (!preset) return;
    setNewBenefitEmoji(preset.emoji);
    setNewBenefitName(preset.name);
    setNewBenefitType(preset.type);
    setNewBenefitAmount(preset.amount);
    setNewBenefitNotes(preset.notes);
    setNewBenefitKind(preset.kind);
  };

  const handleStartEditBenefit = (benefit: PackageBenefit) => {
    setIsAddBenefitOpen(true);
    setEditingBenefitId(benefit.id);
    setSelectedBenefitPreset('custom');
    setNewBenefitName(benefit.name);
    setNewBenefitAmount(String(benefit.amount));
    setNewBenefitType(benefit.type);
    setNewBenefitEmoji(benefit.emoji || '🎁');
    setNewBenefitNotes(benefit.notes || '');
    setNewBenefitKind(benefit.kind ?? 'benefit-in-kind');
  };

  const handleAddBenefit = () => {
    const amount = parseFloat(newBenefitAmount);
    if (!newBenefitName.trim()) {
      toast({ title: 'Invalid Name', description: 'Please enter a name for the benefit.', variant: 'destructive' });
      return;
    }
    if (isNaN(amount) || amount <= 0) {
      toast({ title: 'Invalid Amount', description: 'Please enter a valid positive amount or percentage.', variant: 'destructive' });
      return;
    }

    const savedBenefit: PackageBenefit = {
      id: editingBenefitId || 'benefit_' + Date.now(),
      name: newBenefitName.trim(),
      amount,
      type: newBenefitType,
      emoji: newBenefitEmoji.trim() || '🎁',
      notes: newBenefitNotes.trim() || undefined,
      // The tax is worked out from the kind, so a typed figure is not kept.
      kind: newBenefitKind,
    };

    const existingList = settings.packageBenefits || [];
    const updatedBenefits = editingBenefitId
      ? existingList.map(b => (b.id === editingBenefitId ? savedBenefit : b))
      : [...existingList, savedBenefit];
    const updatedSettings: FinanceSettings = { ...settings, packageBenefits: updatedBenefits };
    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);

    const wasEditing = Boolean(editingBenefitId);
    resetBenefitForm();
    toast({
      title: wasEditing ? 'Benefit Updated' : 'Benefit Added',
      description: `${savedBenefit.name} ${wasEditing ? 'updated in' : 'added to'} package.`,
    });
  };

  const performDeleteBenefit = (id: string) => {
    const updatedBenefits = (settings.packageBenefits || []).filter(b => b.id !== id);
    const updatedSettings: FinanceSettings = { ...settings, packageBenefits: updatedBenefits };
    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);
    if (editingBenefitId === id) {
      resetBenefitForm();
    }
    toast({ title: 'Benefit Removed', description: 'Benefit removed from package.' });
  };

  const handleDeleteBenefit = (id: string) =>
    askDelete({
      name: (settings.packageBenefits || []).find(b => b.id === id)?.name,
      onConfirm: () => performDeleteBenefit(id),
    });

  // Holiday Tracker State (Tax & Income tab)
  const [expandedMonthIdx, setExpandedMonthIdx] = useState<number | null>(null);
  const [inlineBookMonthIdx, setInlineBookMonthIdx] = useState<number | null>(null);
  const [inlineType, setInlineType] = useState<LeaveType>('holiday');
  const [inlineOccasion, setInlineOccasion] = useState('');
  const [inlineStartDate, setInlineStartDate] = useState('');
  const [inlineEndDate, setInlineEndDate] = useState('');
  const [inlineCount, setInlineCount] = useState('1');
  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);
  const [inlineHalfDay, setInlineHalfDay] = useState<HalfDay | null>(null);
  const [inlineUseBirthdayDay, setInlineUseBirthdayDay] = useState<boolean>(false);
  // The booking calendar: the month it shows, and whether the next click ends
  // the range rather than starting a new one.
  const [inlinePickerMonth, setInlinePickerMonth] = useState<Date>(() => new Date());
  const [inlinePickingEnd, setInlinePickingEnd] = useState(false);
  // Whether this booking should carry the Birthday Day Off once its range is
  // long enough to: set when the dialog opens on a holiday that has one, and
  // by the birthday toggle.
  const [inlineBirthdayIntent, setInlineBirthdayIntent] = useState(false);

  // The leave year the tracker is showing. It always opens on the calendar
  // year of today, whatever settings.taxYear holds: that setting drives the
  // bank-holiday and weekend counts behind the pay rates, not this view.
  // Browsing is local and lapses when the profile changes.
  const openingYear = new Date().getFullYear();
  const yearAnchor = `${profileId ?? ''}:${openingYear}`;
  const [browsedYear, setBrowsedYear] = useState<{ anchor: string; year: number } | null>(null);
  const currentTaxYear = browsedYear?.anchor === yearAnchor ? browsedYear.year : openingYear;
  // gov.uk's cached dates for any year present in Supabase; every other year,
  // and the moment before they land, is the computed list for the user's region.
  const hasFetchedHolidaysForYear = useMemo(
    () => fetchedBankHolidays.some(d => d.startsWith(`${currentTaxYear}-`)),
    [fetchedBankHolidays, currentTaxYear],
  );
  const { dates: bankHolidaysList, map: bankHolidaysMap } = useMemo(
    () =>
      resolveBankHolidaysForYear(
        currentTaxYear,
        settings.ukRegion || 'england-and-wales',
        fetchedBankHolidays,
        fetchedBankHolidaysMap,
      ),
    [currentTaxYear, settings.ukRegion, fetchedBankHolidays, fetchedBankHolidaysMap],
  );
  // A range can cross New Year, so it skips the bank holidays of every year it
  // touches, not only the year on screen. One that is not leave (a half-typed
  // year, more than two years long) counts nothing, and saving it is refused.
  const bankHolidaysForLeave = (start: string, end: string): string[] | null =>
    resolveLeaveBankHolidays(start, end, settings.ukRegion, fetchedBankHolidays);
  const workingDaysIn = (start: string, end: string) =>
    countWorkingDaysIn(start, end, settings.ukRegion, fetchedBankHolidays);
  const todayIso = toISODate(new Date());
  const realCurrentYear = new Date().getFullYear();
  const realCurrentMonth = new Date().getMonth();

  const inlineIsSingleDay = !!inlineStartDate && inlineStartDate === inlineEndDate;
  const inlineDayIsWorking = inlineIsSingleDay && workingDaysIn(inlineStartDate, inlineStartDate) === 1;
  const inlineWorkingDays =
    inlineStartDate && inlineEndDate
      ? workingDaysIn(inlineStartDate, inlineEndDate)
      : 0;
  const inlineEligibleBdayDate =
    settings.birthdayLeaveEnabled && inlineWorkingDays > 1 && inlineStartDate && inlineEndDate
      ? findBirthdayDayForHolidayRange(
          inlineStartDate,
          inlineEndDate,
          currentTaxYear,
          settings.birthdayLeaveRule || 'within_week',
          settings.birthdayMonth && settings.birthdayDay
            ? { month: settings.birthdayMonth, day: settings.birthdayDay }
            : null,
          bankHolidaysList,
        )
      : null;

  // A half day survives a date change only while the booking is still one
  // working day; otherwise it becomes a count of whole working days.
  // `wantBirthday` outlives a range too short to carry the birthday, so picking
  // a new range on the calendar (one day, then the last) keeps it.
  const recountInline = (start: string, end: string, wantBirthday = inlineUseBirthdayDay || inlineBirthdayIntent) => {
    const workingDays = workingDaysIn(start, end);
    const keepHalf = !!inlineHalfDay && start === end && workingDays === 1;
    if (!keepHalf) setInlineHalfDay(null);
    const eligibleBday =
      settings.birthdayLeaveEnabled && workingDays > 1
        ? findBirthdayDayForHolidayRange(
            start,
            end,
            currentTaxYear,
            settings.birthdayLeaveRule || 'within_week',
            settings.birthdayMonth && settings.birthdayDay
              ? { month: settings.birthdayMonth, day: settings.birthdayDay }
              : null,
            bankHolidaysList,
          )
        : null;
    const keepBday = wantBirthday && Boolean(eligibleBday) && workingDays > 1;
    setInlineUseBirthdayDay(keepBday);
    setInlineCount(
      String(expectedLeaveCount({ workingDays, halfDay: keepHalf, useBirthday: keepBday, birthdayCount: inlineBirthdayCount })),
    );
  };

  // The first click starts a range, the second ends it; a second click before
  // the start begins again from there.
  const pickInlineDay = (day: Date) => {
    const iso = toISODate(day);
    if (inlinePickingEnd && inlineStartDate && iso >= inlineStartDate) {
      setInlineEndDate(iso);
      setInlinePickingEnd(false);
      recountInline(inlineStartDate, iso);
      return;
    }
    setInlineStartDate(iso);
    setInlineEndDate(iso);
    setInlinePickingEnd(true);
    recountInline(iso, iso);
  };

  const inlineRangeBankHolidays = bankHolidaysForLeave(inlineStartDate, inlineEndDate);
  const inlineRangeSummary =
    inlineRangeBankHolidays && inlineEndDate >= inlineStartDate
      ? summariseLeaveRange(inlineStartDate, inlineEndDate, inlineRangeBankHolidays)
      : null;

  // Bank holidays around the month the booking calendar shows, so either side
  // of New Year is marked.
  const pickerYear = inlinePickerMonth.getFullYear();
  const pickerBankHolidays = useMemo(
    () =>
      resolveBankHolidaysForRange(
        `${pickerYear - 1}-12-01`,
        `${pickerYear + 1}-01-31`,
        settings.ukRegion || 'england-and-wales',
        fetchedBankHolidays,
      ).flatMap(iso => isoToLocalDate(iso) ?? []),
    [pickerYear, settings.ukRegion, fetchedBankHolidays],
  );

  const chooseInlineLength = (half: HalfDay | null) => {
    setInlineHalfDay(half);
    setInlineCount(String(half ? HALF_DAY : inlineDayIsWorking ? 1 : 0));
  };

  // Calculate remaining bank holidays
  const bankHolidaysLeft = countRemainingBankHolidays(bankHolidaysList);

  // Inline Birthday Benefit Configurator State
  const [isBirthdayConfigOpen, setIsBirthdayConfigOpen] = useState(false);
  const [bdayConfigEnabled, setBdayConfigEnabled] = useState<boolean>(Boolean(settings.birthdayLeaveEnabled));
  const [bdayConfigRule, setBdayConfigRule] = useState<BirthdayLeaveRule>(settings.birthdayLeaveRule || 'within_week');
  const [bdayConfigDay, setBdayConfigDay] = useState<string>(settings.birthdayDay ? String(settings.birthdayDay) : '');
  const [bdayConfigMonth, setBdayConfigMonth] = useState<string>(settings.birthdayMonth ? String(settings.birthdayMonth) : 'none');

  useEffect(() => {
    setBdayConfigEnabled(Boolean(settings.birthdayLeaveEnabled));
    setBdayConfigRule(settings.birthdayLeaveRule || 'within_week');
    setBdayConfigDay(settings.birthdayDay ? String(settings.birthdayDay) : '');
    setBdayConfigMonth(settings.birthdayMonth ? String(settings.birthdayMonth) : 'none');
  }, [settings.birthdayLeaveEnabled, settings.birthdayLeaveRule, settings.birthdayDay, settings.birthdayMonth]);

  // Optimal Leave Maximiser State (per-year preferences persisted in localStorage)
  const [isMaximiserOpen, setIsMaximiserOpen] = useState(() => new Date().getMonth() === 0);
  const [isFineTuneOpen, setIsFineTuneOpen] = useState(false);
  const [maximiserPrefsByYear, setMaximiserPrefsByYear] = useState<Record<number, HolidayMaximiserPrefs>>(() => ({
    [currentTaxYear]: loadMaximiserPrefs(currentTaxYear),
  }));
  const maximiserPrefs = useMemo(
    () => maximiserPrefsByYear[currentTaxYear] ?? loadMaximiserPrefs(currentTaxYear),
    [maximiserPrefsByYear, currentTaxYear],
  );
  const updateMaximiserPrefs = (patch: Partial<HolidayMaximiserPrefs>) => {
    setMaximiserPrefsByYear(prev => {
      const current = prev[currentTaxYear] ?? loadMaximiserPrefs(currentTaxYear);
      const next: HolidayMaximiserPrefs = { ...current, ...patch };
      saveMaximiserPrefs(currentTaxYear, next);
      return { ...prev, [currentTaxYear]: next };
    });
  };
  const resetMaximiserPrefs = () => {
    updateMaximiserPrefs(DEFAULT_MAXIMISER_PREFS);
  };
  const cycleMonthPref = (month: number) => {
    const isPreferred = maximiserPrefs.preferredMonths.includes(month);
    const isAvoided = maximiserPrefs.avoidMonths.includes(month);
    if (!isPreferred && !isAvoided) {
      updateMaximiserPrefs({ preferredMonths: [...maximiserPrefs.preferredMonths, month] });
    } else if (isPreferred) {
      updateMaximiserPrefs({
        preferredMonths: maximiserPrefs.preferredMonths.filter(m => m !== month),
        avoidMonths: [...maximiserPrefs.avoidMonths, month],
      });
    } else {
      updateMaximiserPrefs({
        avoidMonths: maximiserPrefs.avoidMonths.filter(m => m !== month),
      });
    }
  };
  const activeFineTuneCount =
    maximiserPrefs.preferredMonths.length +
    maximiserPrefs.avoidMonths.length +
    (maximiserPrefs.minBreakDays !== null ? 1 : 0) +
    (maximiserPrefs.maxBreakDays !== null ? 1 : 0);
  const hasCustomMaximiserPrefs =
    maximiserPrefs.bias !== DEFAULT_MAXIMISER_PREFS.bias ||
    maximiserPrefs.breakStyle !== DEFAULT_MAXIMISER_PREFS.breakStyle ||
    maximiserPrefs.reserveDays !== DEFAULT_MAXIMISER_PREFS.reserveDays ||
    maximiserPrefs.extendBookedHolidays !== DEFAULT_MAXIMISER_PREFS.extendBookedHolidays ||
    activeFineTuneCount > 0;
  // Keyed to the plan it was opened on, so a new year, bias or scope starts
  // collapsed again.
  const [otherBridgesOpenFor, setOtherBridgesOpenFor] = useState<string | null>(null);
  const [maximiserScope, setMaximiserScope] = useState<'remaining' | 'full_year'>(() =>
    currentTaxYear === realCurrentYear && realCurrentMonth > 0 ? 'remaining' : 'full_year',
  );

  const normalizedHolidaysAll = useMemo(
    () => getNormalizedHolidays(settings, holidayDefaults),
    [settings, holidayDefaults],
  );

  const getBirthdayEntryInsideRange = (startDate: string, endDate: string): UserHoliday | undefined =>
    findBirthdayEntryInsideRange(normalizedHolidaysAll, startDate, endDate);

  const inlineOriginalHoliday = normalizedHolidaysAll.find(h => h.id === editingHolidayId);
  const inlineAttachedBirthday = inlineOriginalHoliday && (inlineOriginalHoliday.type || 'holiday') === 'holiday'
    ? getBirthdayEntryInsideRange(inlineOriginalHoliday.startDate, inlineOriginalHoliday.endDate)
    : undefined;
  const inlineBirthdayCount = inlineAttachedBirthday?.count ?? 1;

  // What the dates alone would charge. A count that differs is either typed on
  // purpose or saved before the dates' bank holidays were known, so the form
  // offers this one rather than overwriting it.
  const inlineExpectedCount = expectedLeaveCount({
    workingDays: inlineWorkingDays,
    halfDay: Boolean(inlineHalfDay),
    useBirthday: inlineUseBirthdayDay,
    birthdayCount: inlineBirthdayCount,
  });
  // Not while a range is half picked: its count is about to change anyway.
  const inlineCountDiffers =
    inlineType !== 'birthday' &&
    !inlinePickingEnd &&
    Boolean(inlineRangeSummary) &&
    (inlineCount.trim() === '' || Number(inlineCount) !== inlineExpectedCount);

  const birthdayWindow = useMemo(
    () =>
      getBirthdayLeaveWindow(
        currentTaxYear,
        settings.birthdayLeaveRule || 'within_week',
        settings.birthdayMonth && settings.birthdayDay
          ? { month: settings.birthdayMonth, day: settings.birthdayDay }
          : null,
        bankHolidaysList,
      ),
    [currentTaxYear, settings.birthdayLeaveRule, settings.birthdayMonth, settings.birthdayDay, bankHolidaysList],
  );

  const optimalPlan = useMemo(
    () =>
      planOptimalHolidays({
        year: currentTaxYear,
        region: settings.ukRegion,
        annualAllowance: settings.workHolidays,
        bankHolidays: bankHolidaysList,
        bankHolidaysMap,
        existingHolidays: normalizedHolidaysAll,
        birthdayLeaveEnabled: settings.birthdayLeaveEnabled,
        birthdayLeaveRule: settings.birthdayLeaveRule,
        birthday:
          settings.birthdayMonth && settings.birthdayDay
            ? { month: settings.birthdayMonth, day: settings.birthdayDay }
            : null,
        bias: maximiserPrefs.bias,
        breakStyle: maximiserPrefs.breakStyle,
        reserveDays: maximiserPrefs.reserveDays,
        extendBookedHolidays: maximiserPrefs.extendBookedHolidays,
        preferredMonths: maximiserPrefs.preferredMonths,
        avoidMonths: maximiserPrefs.avoidMonths,
        minBreakDays: maximiserPrefs.minBreakDays ?? undefined,
        maxBreakDays: maximiserPrefs.maxBreakDays ?? undefined,
        asOfDate:
          currentTaxYear === realCurrentYear && maximiserScope === 'remaining' && realCurrentMonth > 0
            ? todayIso
            : undefined,
      }),
    [
      currentTaxYear,
      settings.ukRegion,
      settings.workHolidays,
      bankHolidaysList,
      bankHolidaysMap,
      normalizedHolidaysAll,
      settings.birthdayLeaveEnabled,
      settings.birthdayLeaveRule,
      settings.birthdayMonth,
      settings.birthdayDay,
      maximiserPrefs,
      maximiserScope,
      realCurrentYear,
      realCurrentMonth,
      todayIso,
    ],
  );

  // Recommended bridges are always listed; once the list is long the rest sit
  // behind a disclosure rather than a scroller inside the tracker's own.
  const bridgePlanKey = `${currentTaxYear}:${maximiserPrefs.bias}:${maximiserPrefs.breakStyle}:${maximiserPrefs.reserveDays}:${maximiserScope}`;
  const showOtherBridges = otherBridgesOpenFor === bridgePlanKey;
  // Collapsing needs something to show: with nothing recommended (allowance
  // used up) the full list stays open.
  const collapseOtherBridges =
    optimalPlan.bridges.length > MAX_INLINE_BRIDGES && optimalPlan.bridges.some(b => b.recommended);
  const shownBridges =
    collapseOtherBridges && !showOtherBridges
      ? optimalPlan.bridges.filter(b => b.recommended)
      : optimalPlan.bridges;
  const hiddenBridgeCount = collapseOtherBridges
    ? optimalPlan.bridges.filter(b => !b.recommended).length
    : 0;

  const getHolidaysUsedCount = () => {
    return normalizedHolidaysAll
      .filter(h => h.type !== 'sick' && h.type !== 'birthday' && calendarParts(h.startDate)?.year === currentTaxYear)
      .reduce((sum, h) => sum + (h.count || 0), 0);
  };

  const getSickDaysUsedCount = () => {
    return normalizedHolidaysAll
      .filter(h => h.type === 'sick' && calendarParts(h.startDate)?.year === currentTaxYear)
      .reduce((sum, h) => sum + (h.count || 0), 0);
  };

  const getBirthdayLeaveUsedEntry = (): UserHoliday | undefined => {
    return normalizedHolidaysAll.find(
      h => h.type === 'birthday' && calendarParts(h.startDate)?.year === currentTaxYear,
    );
  };

  const getBirthdayLeaveUsedCount = (): number => {
    return normalizedHolidaysAll
      .filter(h => h.type === 'birthday' && calendarParts(h.startDate)?.year === currentTaxYear)
      .reduce((sum, h) => sum + (h.count || 0), 0);
  };

  const handleBrowseYear = (nextYear: number) => {
    if (nextYear < 2000 || nextYear > 2100) return;
    setBrowsedYear({ anchor: yearAnchor, year: nextYear });
  };

  const handleSaveBirthdayConfig = () => {
    const parsedDay = bdayConfigDay.trim() ? parseInt(bdayConfigDay.trim(), 10) : null;
    const parsedMonth = bdayConfigMonth !== 'none' ? parseInt(bdayConfigMonth, 10) : null;

    if ((parsedDay !== null && parsedMonth === null) || (parsedDay === null && parsedMonth !== null)) {
      toast({
        title: 'Incomplete Birthday Date',
        description: 'Enter both day and month, or leave both blank.',
        variant: 'destructive',
      });
      return;
    }

    if (parsedDay !== null && parsedMonth !== null) {
      const maxDays = getDaysInMonth(2024, parsedMonth - 1);
      if (isNaN(parsedDay) || parsedDay < 1 || parsedDay > maxDays) {
        toast({
          title: 'Invalid Birthday Day',
          description: `Day must be between 1 and ${maxDays} for ${MONTH_NAMES[parsedMonth - 1]}.`,
          variant: 'destructive',
        });
        return;
      }
    }

    const updatedSettings: FinanceSettings = {
      ...settings,
      birthdayLeaveEnabled: bdayConfigEnabled,
      birthdayLeaveRule: bdayConfigRule,
      birthdayDay: parsedDay,
      birthdayMonth: parsedMonth,
    };
    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);
    setIsBirthdayConfigOpen(false);
    toast({
      title: 'Birthday Benefit Updated',
      description: bdayConfigEnabled
        ? `Birthday Day Off enabled (${BIRTHDAY_LEAVE_RULE_LABELS[bdayConfigRule].shortLabel}).`
        : 'Birthday Day Off benefit disabled.',
    });
  };

  const buildHolidayEntriesForBridge = (
    bridge: OptimalHolidayBridge,
    seedOffset = 0,
  ): UserHoliday[] => createHolidayEntriesForBridge(bridge, workingDaysIn, seedOffset);

  const handleBookBridge = (bridge: OptimalHolidayBridge) => {
    const newEntries = buildHolidayEntriesForBridge(bridge, 0);
    if (newEntries.length === 0) return;
    const updatedHolidaysList = [...normalizedHolidaysAll, ...newEntries];
    const updatedSettings: FinanceSettings = {
      ...settings,
      holidaysByUser: updatedHolidaysList,
    };
    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);
    toast({
      title: 'Bridge Booked',
      description: `Booked "${bridge.label}" (${bridge.totalDaysOff} consecutive days off).`,
    });
  };

  const handleBookAllRecommended = () => {
    const recommendedBridges = optimalPlan.bridges.filter(b => b.recommended);
    if (recommendedBridges.length === 0) return;
    const newEntries = recommendedBridges.flatMap((bridge, idx) =>
      buildHolidayEntriesForBridge(bridge, idx + 1),
    );
    if (newEntries.length === 0) return;
    const updatedHolidaysList = [...normalizedHolidaysAll, ...newEntries];
    const updatedSettings: FinanceSettings = {
      ...settings,
      holidaysByUser: updatedHolidaysList,
    };
    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);
    toast({
      title: 'Recommended Plan Booked',
      description: `Booked ${recommendedBridges.length} optimal ${recommendedBridges.length === 1 ? 'bridge' : 'bridges'} (${optimalPlan.recommendedTotalDaysOff} total days off).`,
    });
  };

  const handleApplyBirthdayToHoliday = (hol: UserHoliday, bdayIso: string) => {
    const count = adjustHolidayCountForBirthday(hol.count, 1, true);
    if (count === null) {
      toast({ title: 'Check the leave count', description: 'Attaching a birthday day off needs one day of leave.', variant: 'destructive' });
      return;
    }
    const updatedHoliday: UserHoliday = { ...hol, count };
    const bdayEntry: UserHoliday = {
      id: `hol_bday_${Date.now()}`,
      startDate: bdayIso,
      endDate: bdayIso,
      occasion: `${hol.occasion} (Birthday Day Off)`,
      count: 1,
      type: 'birthday',
    };
    if (hasBirthdaySickOverlap(normalizedHolidaysAll, bdayEntry)) {
      toast({ title: 'Day already recorded as sick leave', description: 'Choose another birthday date or edit the sick entry first.', variant: 'destructive' });
      return;
    }
    const updatedHolidaysList = [
      ...normalizedHolidaysAll.map(h => (h.id === hol.id ? updatedHoliday : h)),
      bdayEntry,
    ];
    const updatedSettings: FinanceSettings = {
      ...settings,
      holidaysByUser: updatedHolidaysList,
    };
    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);
    toast({
      title: 'Birthday Day Off Applied',
      description: `Applied 1d Birthday Day Off on ${formatUkDate(bdayIso)} — "${hol.occasion}" now uses ${updatedHoliday.count}d annual leave.`,
    });
  };

  const handleRemoveBirthdayFromHoliday = (hol: UserHoliday, attachedBday: UserHoliday) => {
    const count = adjustHolidayCountForBirthday(hol.count, attachedBday.count, false);
    if (count === null) {
      toast({ title: 'Check the leave count', description: 'The holiday or birthday leave count is invalid.', variant: 'destructive' });
      return;
    }
    const updatedHoliday: UserHoliday = { ...hol, count };
    const updatedHolidaysList = normalizedHolidaysAll
      .filter(h => h.id !== attachedBday.id)
      .map(h => (h.id === hol.id ? updatedHoliday : h));
    const updatedSettings: FinanceSettings = {
      ...settings,
      holidaysByUser: updatedHolidaysList,
    };
    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);
    toast({
      title: 'Birthday Day Off Removed',
      description: `Removed Birthday Day Off from "${hol.occasion}" — restored to ${updatedHoliday.count}d annual leave.`,
    });
  };

  const resetInlineHolidayForm = () => {
    setInlineBookMonthIdx(null);
    setEditingHolidayId(null);
    setInlineType('holiday');
    setInlineOccasion('');
    setInlineStartDate('');
    setInlineEndDate('');
    setInlineCount('1');
    setInlineHalfDay(null);
    setInlineUseBirthdayDay(false);
    setInlineBirthdayIntent(false);
  };

  const handleStartEditHoliday = (holiday: UserHoliday, monthIdx: number) => {
    setExpandedMonthIdx(monthIdx);
    setInlineBookMonthIdx(monthIdx);
    setEditingHolidayId(holiday.id);
    const holType = holiday.type || 'holiday';
    setInlineType(holType);
    setInlineOccasion(holiday.occasion);
    setInlineStartDate(holiday.startDate);
    setInlineEndDate(holiday.endDate);
    setInlineCount(holiday.count.toString());
    setInlinePickerMonth(isoToLocalDate(holiday.startDate) ?? new Date());
    setInlinePickingEnd(false);
    setInlineHalfDay(isHalfDay(holiday) ? holiday.halfDay ?? null : null);
    const carriesBirthday =
      holType === 'holiday' && Boolean(getBirthdayEntryInsideRange(holiday.startDate, holiday.endDate));
    setInlineUseBirthdayDay(carriesBirthday);
    setInlineBirthdayIntent(carriesBirthday);
  };

  // `fromDay` is a day clicked on the month grid: the booking starts there and
  // the calendar's next click ends it.
  const handleStartNewHoliday = (monthIdx: number, type: LeaveType = 'holiday', fromDay?: string) => {
    setInlineBookMonthIdx(monthIdx);
    setEditingHolidayId(null);
    setInlineType(type);
    setInlineOccasion(type === 'birthday' ? 'Birthday Day Off' : '');
    const pad = (n: number) => n.toString().padStart(2, '0');
    const monthPrefix = `${currentTaxYear}-${pad(monthIdx + 1)}-`;
    const defaultDate =
      fromDay ??
      (type === 'birthday' && birthdayWindow
        ? birthdayWindow.eligibleDates.find(d => d.startsWith(monthPrefix)) ||
          (birthdayWindow.birthdayIso?.startsWith(monthPrefix) ? birthdayWindow.birthdayIso : `${monthPrefix}01`)
        : `${monthPrefix}01`);
    setInlineStartDate(defaultDate);
    setInlineEndDate(defaultDate);
    setInlineCount(String(workingDaysIn(defaultDate, defaultDate)));
    setInlinePickerMonth(isoToLocalDate(defaultDate) ?? new Date());
    setInlinePickingEnd(Boolean(fromDay));
    setInlineHalfDay(null);
    setInlineUseBirthdayDay(false);
    setInlineBirthdayIntent(false);
  };

  // A day on an expanded month: its entry opens for editing, a free day starts
  // a booking. Birthday and sick days are more specific than the leave around them.
  const entryOnDay = (dateStr: string): UserHoliday | undefined => {
    const onDay = normalizedHolidaysAll.filter(h => h.startDate <= dateStr && h.endDate >= dateStr);
    return onDay.find(h => h.type === 'birthday' || h.type === 'sick') ?? onDay[0];
  };
  const handleDayClick = (dateStr: string, monthIdx: number) => {
    const entry = entryOnDay(dateStr);
    if (entry) handleStartEditHoliday(entry, monthIdx);
    else handleStartNewHoliday(monthIdx, 'holiday', dateStr);
  };

  // The header's Book leave starts on today in the current year, else on
  // 1 January, and waits for a first click rather than an end.
  const handleBookFromHeader = () => {
    const startIso = currentTaxYear === realCurrentYear ? todayIso : `${currentTaxYear}-01-01`;
    handleStartNewHoliday((calendarParts(startIso)?.month ?? 1) - 1, 'holiday', startIso);
    setInlinePickingEnd(false);
  };

  const handleSaveInlineHoliday = () => {
    const countVal = inlineCount.trim() === '' ? NaN : Number(inlineCount);
    if (!inlineStartDate || !inlineEndDate) {
      toast({ title: 'Missing Dates', description: 'Start and end dates are required.', variant: 'destructive' });
      return;
    }
    if (inlineEndDate < inlineStartDate) {
      toast({ title: 'Last day is before the first', description: 'Pick a last day on or after the first day.', variant: 'destructive' });
      return;
    }
    if (!isCountableLeaveRange(inlineStartDate, inlineEndDate)) {
      toast({ title: 'Check the dates', description: 'Pick dates from 1900 onwards, no more than two years apart.', variant: 'destructive' });
      return;
    }
    // A Birthday Day Off is stored as one day or a half, whatever the field held.
    if (inlineType !== 'birthday' && (!Number.isFinite(countVal) || countVal < 0)) {
      toast({ title: 'Invalid Days Count', description: 'Leave days count must be a non-negative number.', variant: 'destructive' });
      return;
    }

    const normalizedHolidays = getNormalizedHolidays(settings, holidayDefaults);

    if (inlineType === 'birthday') {
      const existingBirthday = normalizedHolidays.find(
        h =>
          h.type === 'birthday' &&
          h.id !== editingHolidayId &&
          calendarParts(h.startDate)?.year === currentTaxYear,
      );
      if (existingBirthday) {
        toast({
          title: 'Birthday Day Off Already Booked',
          description: `You already have a Birthday Day Off booked on ${formatUkDate(existingBirthday.startDate)} for ${currentTaxYear}.`,
          variant: 'destructive',
        });
        return;
      }

      const validation = validateBirthdayLeaveBooking(
        inlineStartDate,
        inlineEndDate,
        currentTaxYear,
        settings.birthdayLeaveRule || 'within_week',
        settings.birthdayMonth && settings.birthdayDay
          ? { month: settings.birthdayMonth, day: settings.birthdayDay }
          : null,
        bankHolidaysList,
      );
      if (!validation.valid) {
        toast({
          title: 'Outside Birthday Window',
          description: validation.reason || 'Choose an eligible working day for your Birthday Day Off.',
          variant: 'destructive',
        });
        return;
      }
    }

    const halfDay = inlineIsSingleDay && inlineHalfDay ? inlineHalfDay : undefined;

    const originalHoliday = editingHolidayId
      ? normalizedHolidays.find(h => h.id === editingHolidayId)
      : undefined;
    // Only a regular holiday owns a birthday, and never the entry being saved:
    // a birthday or sick entry switched to Holiday has attached nothing.
    const existingAttachedBday =
      originalHoliday && (originalHoliday.type || 'holiday') === 'holiday'
        ? normalizedHolidays.find(
            h =>
              h.type === 'birthday' &&
              h.id !== originalHoliday.id &&
              h.startDate >= originalHoliday.startDate &&
              h.startDate <= originalHoliday.endDate,
          )
        : undefined;
    // A birthday inside the saved range that this holiday did not attach. It is
    // kept, and the holiday is charged as if it had attached it.
    const coveredBday =
      inlineType === 'holiday'
        ? normalizedHolidays.find(
            h =>
              h.type === 'birthday' &&
              h.id !== editingHolidayId &&
              h.id !== existingAttachedBday?.id &&
              h.startDate >= inlineStartDate &&
              h.startDate <= inlineEndDate,
          )
        : undefined;
    // A single working day cannot give a day up (and a half day must stay 0.5),
    // so a holiday that short cannot share its day with the birthday.
    if (coveredBday && inlineWorkingDays < 2) {
      toast({
        title: 'Birthday Day Off Already Booked',
        description: `${formatUkDate(coveredBday.startDate)} is already your Birthday Day Off. Choose a range of at least two working days, or remove the birthday first.`,
        variant: 'destructive',
      });
      return;
    }

    // A birthday booked inside a holiday is attached to it, as
    // handleApplyBirthdayToHoliday does, so that day is not also charged as
    // annual leave. Re-saving a birthday on the day it already sits on changes nothing.
    const coveringHoliday =
      inlineType === 'birthday'
        ? findHolidayCoveringDate(normalizedHolidays, inlineStartDate, editingHolidayId ?? undefined)
        : undefined;
    const previousCoveringHoliday =
      originalHoliday?.type === 'birthday'
        ? findHolidayCoveringDate(normalizedHolidays, originalHoliday.startDate)
        : undefined;
    const birthdayHost =
      coveringHoliday && coveringHoliday.id !== previousCoveringHoliday?.id ? coveringHoliday : undefined;
    if (
      birthdayHost &&
      workingDaysIn(birthdayHost.startDate, birthdayHost.endDate) < 2
    ) {
      toast({
        title: 'Day Already Booked as Leave',
        description: `"${birthdayHost.occasion}" is a single day of annual leave on that date. Edit or remove it before booking your Birthday Day Off there.`,
        variant: 'destructive',
      });
      return;
    }

    const savedHoliday: UserHoliday = {
      id: editingHolidayId || 'hol_' + Date.now(),
      startDate: inlineStartDate,
      endDate: inlineEndDate,
      occasion:
        inlineOccasion.trim() ||
        (inlineType === 'sick'
          ? 'Sick Leave'
          : inlineType === 'birthday'
            ? 'Birthday Day Off'
            : 'Leave'),
      // The toggle has already taken the birthday's day off `inlineCount`.
      count: halfDay
        ? HALF_DAY
        : inlineType === 'birthday'
          ? 1
          : coveredBday && !inlineUseBirthdayDay
            ? Math.max(0, countVal - coveredBday.count)
            : countVal,
      type: inlineType,
      ...(halfDay ? { halfDay } : {})
    };

    const attachedBirthday: UserHoliday | undefined =
      inlineType === 'holiday' && inlineUseBirthdayDay && inlineEligibleBdayDate && !halfDay && !coveredBday
        ? {
            id: existingAttachedBday?.id || `hol_bday_${Date.now()}_1`,
            startDate: inlineEligibleBdayDate,
            endDate: inlineEligibleBdayDate,
            occasion: `${savedHoliday.occasion} (Birthday Day Off)`,
            count: existingAttachedBday?.count ?? 1,
            type: 'birthday',
            ...(existingAttachedBday?.halfDay ? { halfDay: existingAttachedBday.halfDay } : {}),
          }
        : undefined;

    if (hasBirthdaySickOverlap(normalizedHolidays, savedHoliday, editingHolidayId ?? undefined)) {
      toast({ title: 'Birthday and sick leave overlap', description: 'Choose a different day or half day, or edit the existing entry first.', variant: 'destructive' });
      return;
    }
    if (attachedBirthday && hasBirthdaySickOverlap(normalizedHolidays, attachedBirthday)) {
      toast({ title: 'Day already recorded as sick leave', description: 'Turn off the birthday option or edit the sick entry first.', variant: 'destructive' });
      return;
    }

    let updatedHolidaysList = editingHolidayId
      ? normalizedHolidays.map(holiday => holiday.id === editingHolidayId ? savedHoliday : holiday)
      : [...normalizedHolidays, savedHoliday];
    let leaveNote = '';

    // A birthday moved out of the holiday it was attached to gives that
    // holiday its day back. One switched to another type is charged as itself,
    // so the old holiday stays as it was.
    if (
      inlineType === 'birthday' &&
      originalHoliday &&
      previousCoveringHoliday &&
      previousCoveringHoliday.id !== coveringHoliday?.id
    ) {
      const restoredCount = adjustHolidayCountForBirthday(previousCoveringHoliday.count, originalHoliday.count, false);
      if (restoredCount === null) {
        toast({ title: 'Check the leave count', description: 'The previous holiday or birthday leave count is invalid.', variant: 'destructive' });
        return;
      }
      updatedHolidaysList = updatedHolidaysList.map(h =>
        h.id === previousCoveringHoliday.id ? { ...h, count: restoredCount } : h,
      );
    }

    // Editing a birthday from full to half (or back) adjusts only the difference.
    if (inlineType === 'birthday' && originalHoliday?.type === 'birthday' &&
      coveringHoliday && coveringHoliday.id === previousCoveringHoliday?.id) {
      const restoredCount = adjustHolidayCountForBirthday(coveringHoliday.count, originalHoliday.count, false);
      const updatedCount = restoredCount === null ? null : adjustHolidayCountForBirthday(restoredCount, savedHoliday.count, true);
      if (updatedCount === null) {
        toast({ title: 'Check the leave count', description: 'Not enough annual leave to cover this birthday change.', variant: 'destructive' });
        return;
      }
      updatedHolidaysList = updatedHolidaysList.map(h => h.id === coveringHoliday.id
        ? { ...h, count: updatedCount }
        : h);
    }

    if (birthdayHost) {
      // A half-day birthday takes half a day off its holiday, not a whole one.
      const hostCount = adjustHolidayCountForBirthday(birthdayHost.count, savedHoliday.count, true);
      if (hostCount === null) {
        toast({ title: 'Check the leave count', description: 'Not enough annual leave to attach this birthday.', variant: 'destructive' });
        return;
      }
      updatedHolidaysList = updatedHolidaysList.map(h =>
        h.id === birthdayHost.id ? { ...h, count: hostCount } : h,
      );
      leaveNote = ` Attached to "${birthdayHost.occasion}", which now uses ${hostCount}d annual leave.`;
    }

    if (inlineType === 'holiday') {
      if (coveredBday) {
        leaveNote = ` Kept your Birthday Day Off on ${formatUkDate(coveredBday.startDate)}; this leave uses ${savedHoliday.count}d annual leave.`;
      }
      if (attachedBirthday) {
        if (existingAttachedBday) {
          updatedHolidaysList = updatedHolidaysList.map(h =>
            h.id === existingAttachedBday.id ? attachedBirthday : h,
          );
        } else {
          updatedHolidaysList = [...updatedHolidaysList, attachedBirthday];
        }
      } else if (!inlineUseBirthdayDay && existingAttachedBday) {
        // Changing the dates can turn the toggle off on its own, so say so.
        updatedHolidaysList = updatedHolidaysList.filter(h => h.id !== existingAttachedBday.id);
        leaveNote += ` Your Birthday Day Off on ${formatUkDate(existingAttachedBday.startDate)} was removed from this leave.`;
      }
    }

    const updatedSettings = {
      ...settings,
      holidaysByUser: updatedHolidaysList
    };

    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);

    resetInlineHolidayForm();
    const isSick = inlineType === 'sick';
    const isBirthday = inlineType === 'birthday';
    toast({
      title: editingHolidayId
        ? isSick
          ? 'Sick leave updated'
          : isBirthday
            ? 'Birthday day off updated'
            : 'Leave updated'
        : isSick
          ? 'Sick day recorded'
          : isBirthday
            ? 'Birthday day off booked'
            : 'Leave booked',
      description: `${editingHolidayId ? 'Updated' : 'Successfully recorded'} "${savedHoliday.occasion}".${leaveNote}`
    });
  };

  const performDeleteHoliday = (holidayId: string) => {
    const normalizedHolidays = getNormalizedHolidays(settings, holidayDefaults);
    const updatedHolidaysList = removeHolidayWithBirthdayRestoration(normalizedHolidays, holidayId);

    const updatedSettings = {
      ...settings,
      holidaysByUser: updatedHolidaysList
    };

    setSettings(updatedSettings);
    void saveDataToSupabase('settings', updatedSettings);
    if (editingHolidayId === holidayId) {
      resetInlineHolidayForm();
    }
    toast({ title: 'Record deleted', description: 'Leave record has been successfully removed.' });
  };

  const handleDeleteHoliday = (holidayId: string) =>
    askDelete({
      title: 'Delete leave record',
      description: 'Delete this leave entry? This can’t be undone.',
      onConfirm: () => performDeleteHoliday(holidayId),
    });


  return (
    <>
<div>

  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

    {/* Left Side: Payroll breakdown rate tables */}
    <div className="lg:col-span-8 min-w-0 flex flex-col gap-4">

      {/* Total Compensation Summary Card */}
      <div className="surface-card rounded-lg border border-border/40 bg-card/50 p-5 hover:border-border/80 transition-colors space-y-4">
        {/* Wraps by its own width: the sidebar narrows this card well below what the viewport says. */}
        <div className="flex flex-wrap items-center gap-4 border-b border-border/30 pb-4">
          <div className="grow basis-60 space-y-1">
            <span className="text-xs uppercase tracking-wider font-mono font-semibold text-muted-foreground">
              Total Compensation Package
            </span>
            <h2 className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-foreground tracking-tight">
              {formatGBP(results.totalPackage)}
              <span className="text-xs font-mono font-normal text-muted-foreground ml-2">/ year</span>
            </h2>
            <p className="text-xs text-muted-foreground font-mono">
              {settings.ukRegion === 'england-and-wales' ? 'England & Wales' : settings.ukRegion === 'scotland' ? 'Scotland' : 'Northern Ireland'} tax rules
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setIsMinimumsDialogOpen(true)} variant="outline" size="sm" className="h-8 rounded-lg border-border/40 text-xs font-mono">
              <TrendingUp className="h-3.5 w-3.5 text-positive" aria-hidden="true" /> vs Minimum
            </Button>
            <Button onClick={() => setIsBenefitsDialogOpen(true)} variant="outline" size="sm" className="h-8 rounded-lg border-border/40 text-xs font-mono">
              <Gift className="h-3.5 w-3.5 text-primary" /> Benefits ({settings.packageBenefits?.length || 0})
            </Button>
            <Button onClick={() => setIsSettingsOpen(true)} size="sm" className="h-8 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-mono">
              <Settings className="h-3.5 w-3.5" /> Settings
            </Button>
          </div>
        </div>

        {/* Breakdown Pill Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="bg-muted/20 rounded-lg p-3 border border-border/30">
            <span className="block text-xs font-mono text-muted-foreground uppercase">Base Gross Salary</span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-foreground">{formatGBP(settings.grossSalary)}</span>
          </div>
          <div className="bg-muted/20 rounded-lg p-3 border border-border/30">
            <span className="block text-xs font-mono text-muted-foreground uppercase">Employer Pension ({settings.employerPensionPercent}%)</span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-positive">+{formatGBP(results.employerPensionRate)}</span>
          </div>
          <div className="bg-muted/20 rounded-lg p-3 border border-border/30">
            <span className="block text-xs font-mono text-muted-foreground uppercase">Benefits & Perks</span>
            <span className={cn(
              "mt-1 block font-mono text-sm font-bold tabular-nums",
              results.totalBenefitsValue > 0 ? "text-positive" : "text-muted-foreground"
            )}>+{formatGBP(results.totalBenefitsValue)}</span>
          </div>
          <div className="bg-muted/20 rounded-lg p-3 border border-border/30">
            <span className="block text-xs font-mono text-muted-foreground uppercase">Net Take-Home</span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-positive">{formatGBP(results.netTakeHome)}</span>
          </div>
        </div>
      </div>

      {/* Standard Rates Breakdown */}
      <div className="surface-card rounded-lg border border-border/40 bg-card/50 p-5 sm:p-6 hover:border-border/80 transition-colors">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1 text-left min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground flex items-center gap-2">
                <PoundSterling className="w-4 h-4 text-primary shrink-0" /> Breakdown Rates
              </h3>
              <InfoTip title="Breakdown rates">
                <p>
                  {settings.ukRegion === 'england-and-wales' ? 'England' : settings.ukRegion} rules, weekends excluded.{' '}
                  {breakdownRateMode === 'normal' &&
                    `${typeof breakdownWorkingDays === 'number' ? breakdownWorkingDays.toFixed(1) : breakdownWorkingDays} days a year: 52.14 weeks of 5 days, ${settings.workingHoursPerDay} hours each.`}
                  {breakdownRateMode === 'including_leave' &&
                    `${breakdownWorkingDays} paid days a year, bank holidays and ${settings.workHolidays} days of leave${settings.birthdayLeaveEnabled ? ' + 1 birthday day' : ''} included.`}
                  {breakdownRateMode === 'excluding_leave' &&
                    `${breakdownWorkingDays} working days a year, bank holidays and ${settings.workHolidays} days of leave${settings.birthdayLeaveEnabled ? ' + 1 birthday day' : ''} excluded.`}
                </p>
              </InfoTip>
            </div>
          </div>
          <PillSwitch
            label="Days counted"
            options={RATE_MODES}
            value={breakdownRateMode}
            onChange={setBreakdownRateMode}
            className="shrink-0 self-start"
          />
        </div>

        <div className="pay-breakdown mt-6">
          <PillSwitch
            label="Period shown"
            options={PERIODS}
            value={period}
            onChange={setPeriod}
            className="pay-breakdown-periods mb-4"
          />
          <table className="w-full text-sm">
            <caption className="sr-only">Pay by period</caption>
            <thead>
              <tr className="border-b border-border/50 text-xs text-muted-foreground">
                <th scope="col" className="pb-3 pr-4 text-left font-normal"><span className="sr-only">Item</span></th>
                {PERIODS.map(p => (
                  <th
                    key={p.key}
                    scope="col"
                    data-period
                    data-active={p.key === period || undefined}
                    className="pb-3 pl-4 text-right font-normal whitespace-nowrap"
                  >
                    {p.label}
                  </th>
                ))}
              </tr>
            </thead>
            {breakdownGroups.map((group, groupIdx) => (
              <tbody key={groupIdx}>
                {group.map((row, rowIdx) => {
                  const cell = cn(
                    'py-2 align-top',
                    groupIdx === 0 && rowIdx === 0 && 'pt-3',
                    row.kind === 'total' && 'pt-3',
                    row.kind === 'result' && 'pt-4 text-base',
                    rowIdx === group.length - 1 && groupIdx < breakdownGroups.length - 1 && 'pb-6',
                  );
                  return (
                    <tr
                      key={row.key}
                      className={cn(
                        row.kind === 'total' && 'border-t border-border/40',
                        row.kind === 'result' && 'border-t border-border/70',
                      )}
                    >
                      <th scope="row" className={cn(cell, 'pr-4 text-left text-foreground', row.kind ? 'font-semibold' : 'font-normal')}>
                        {row.label}
                        {row.note && <span className="mt-1 block text-xs font-normal text-muted-foreground">{row.note}</span>}
                      </th>
                      {PERIODS.map(p => (
                        <td
                          key={p.key}
                          data-period
                          data-active={p.key === period || undefined}
                          className={cn(
                            cell,
                            'pl-4 text-right font-mono tabular-nums whitespace-nowrap',
                            row.tone ?? 'text-foreground',
                            row.kind && 'font-semibold',
                          )}
                        >
                          {row.sign}{formatGBP(row.rates[p.key])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      </div>

      <TakeHomeSlices
        input={results.taxInput}
        benefitTaxCollectedByCode={results.benefitTaxCollectedByCode}
        codedBenefitsInKind={results.benefitInKindValue}
      />

      {/* Captured payslips: the figures the deductions above are modelled
          from, as they actually landed (7.7). */}
      <PayslipsSection />

    </div>

    {/* Right Side: Combined leave balances and holiday tracker */}
    <div className="lg:col-span-4 min-w-0 flex flex-col gap-6">

      <div className="holiday-tracker surface-card rounded-lg border border-border/40 bg-card/50 p-5 hover:border-border/80 transition-colors space-y-4">
        <div className="holiday-tracker-head border-b border-border/30 pb-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary shrink-0" /> Holiday Tracker
              </h3>
              <InfoTip title="Holiday tracker">
                <p>Open a month, then click a day to book from it or edit what is there.</p>
              </InfoTip>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-start">
            <Button
              type="button"
              size="sm"
              onClick={handleBookFromHeader}
              className="h-8 px-3 rounded-lg gap-1 bg-primary text-primary-foreground font-semibold font-mono text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Book leave
            </Button>
            <div className="flex items-center gap-1 shrink-0 bg-muted/20 border border-border/40 rounded-lg p-1 font-mono">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleBrowseYear(currentTaxYear - 1)}
                className="h-6 w-6 rounded-md text-muted-foreground hover:text-foreground"
                title="Previous leave year"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="px-2 text-xs font-mono font-bold tabular-nums text-foreground">
                {currentTaxYear}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleBrowseYear(currentTaxYear + 1)}
                className="h-6 w-6 rounded-md text-muted-foreground hover:text-foreground"
                title="Next leave year"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {!fetchingHolidays && currentTaxYear > realCurrentYear && !hasFetchedHolidaysForYear && (
          <p className="rounded-lg border border-border/30 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            Estimated from the usual UK rules; one-off changes may alter them.
          </p>
        )}

        <div className="holiday-tracker-tiles grid gap-2 border-b border-border/30 pb-4">
          <div className="rounded-lg bg-muted/20 border border-border/30 px-3 py-2 text-left font-mono">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Allowance</span>
            <span className="mt-1 block text-sm font-bold text-foreground tabular-nums">
              {settings.workHolidays}
              <span className="ml-1 text-xs font-normal text-muted-foreground">d</span>
            </span>
          </div>
          <div className="rounded-lg bg-muted/20 border border-border/30 px-3 py-2 text-left font-mono">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Left</span>
            <span className="mt-1 block text-sm font-bold text-positive tabular-nums">
              {settings.workHolidays - getHolidaysUsedCount()}
              <span className="ml-1 text-xs font-normal text-muted-foreground">d</span>
            </span>
          </div>
          <div className="rounded-lg bg-muted/20 border border-border/30 px-3 py-2 text-left font-mono">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Bank</span>
            <span className="mt-1 block text-sm font-bold text-chart-5 tabular-nums">
              {bankHolidaysLeft}/{bankHolidaysList.length}
            </span>
          </div>
          <div className="rounded-lg bg-muted/20 border border-border/30 px-3 py-2 text-left font-mono">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sick</span>
            <span className="mt-1 block text-sm font-bold text-chart-4 tabular-nums">
              {getSickDaysUsedCount()}
              <span className="ml-1 text-xs font-normal text-muted-foreground">d</span>
            </span>
          </div>
        </div>

        {/* Birthday Day Off Benefit Bar */}
        <div className="rounded-lg border border-border/30 bg-muted/20 p-3 space-y-3 font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1">
                <span>🎂</span> Birthday Day Off
              </span>
              {settings.birthdayLeaveEnabled ? (
                <>
                  {(() => {
                    const bookedBday = getBirthdayLeaveUsedEntry();
                    return bookedBday ? (
                      <span className="bg-primary/10 text-primary text-xs leading-5 px-2 rounded-sm border border-primary/40 font-semibold">
                        Booked · {formatUkDate(bookedBday.startDate)}
                      </span>
                    ) : (
                      <span className="bg-positive/10 text-positive text-xs leading-5 px-2 rounded-sm border border-positive/40 font-semibold">
                        1d Available
                      </span>
                    );
                  })()}
                  <span className="bg-muted/40 text-muted-foreground text-xs leading-5 px-2 rounded-sm border border-border/40">
                    {BIRTHDAY_LEAVE_RULE_LABELS[settings.birthdayLeaveRule || 'within_week'].shortLabel}
                  </span>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">Not enabled</span>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsBirthdayConfigOpen(prev => !prev)}
              className="h-7 px-3 rounded-lg text-xs border-border/40 bg-background/50 hover:bg-muted/40 font-mono shrink-0"
            >
              {isBirthdayConfigOpen ? 'Close' : 'Configure'}
            </Button>
          </div>

          {settings.birthdayLeaveEnabled && birthdayWindow && birthdayWindow.birthdayIso && (
            <p className="text-xs text-muted-foreground">
              Birthday: <span className="text-foreground font-semibold">{formatUkDate(birthdayWindow.birthdayIso)}</span>
              {settings.birthdayLeaveRule !== 'anytime' && (
                <>
                  {' · '}Window:{' '}
                  <span className="text-foreground font-semibold">
                    {formatHolidayDates(birthdayWindow.startIso, birthdayWindow.endIso)}
                  </span>
                </>
              )}
            </p>
          )}

          {isBirthdayConfigOpen && (
            <div className="border-t border-border/30 pt-3 space-y-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="tracker-bday-enabled" className="text-xs font-normal text-muted-foreground">
                  Birthday Day Off (+1 paid day)
                </Label>
                <Switch id="tracker-bday-enabled" checked={bdayConfigEnabled} onCheckedChange={setBdayConfigEnabled} />
              </div>
              {bdayConfigEnabled && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="tracker-bday-rule" className="text-xs text-muted-foreground">Usage Window Rule</Label>
                    <Select
                      value={bdayConfigRule}
                      onValueChange={(val) => setBdayConfigRule(val as BirthdayLeaveRule)}
                    >
                      <SelectTrigger id="tracker-bday-rule" className="h-8 rounded-lg border-border/40 bg-background/60 text-xs font-mono">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border-border/40 bg-popover font-mono text-xs">
                        {BIRTHDAY_LEAVE_RULES.map(rule => (
                          <SelectItem key={rule} value={rule}>
                            {BIRTHDAY_LEAVE_RULE_LABELS[rule].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div role="group" aria-labelledby="tracker-bday-date-label" className="space-y-1">
                    <p id="tracker-bday-date-label" className="text-xs font-medium leading-snug text-muted-foreground">
                      Birthday (UK Day / Month)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Label htmlFor="tracker-bday-day" className="sr-only">Birthday day (DD)</Label>
                      <Input
                        id="tracker-bday-day"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="31"
                        placeholder="Day (DD)"
                        value={bdayConfigDay}
                        onChange={(e) => setBdayConfigDay(e.target.value)}
                        className="h-8 rounded-lg border-border/40 bg-background/60 text-xs font-mono"
                      />
                      <Label htmlFor="tracker-bday-month" className="sr-only">Birthday month</Label>
                      <Select value={bdayConfigMonth} onValueChange={setBdayConfigMonth}>
                        <SelectTrigger id="tracker-bday-month" className="h-8 rounded-lg border-border/40 bg-background/60 text-xs font-mono">
                          <SelectValue placeholder="Month" />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg border-border/40 bg-popover font-mono text-xs">
                          <SelectItem value="none">Not set</SelectItem>
                          {MONTH_NAMES.map((mName, idx) => {
                            const mNum = idx + 1;
                            return (
                              <SelectItem key={mNum} value={String(mNum)}>
                                {String(mNum).padStart(2, '0')} — {mName.slice(0, 3)}
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsBirthdayConfigOpen(false)}
                  className="h-7 px-3 rounded-lg text-xs font-mono"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveBirthdayConfig}
                  className="h-7 px-3 rounded-lg text-xs bg-primary text-primary-foreground font-mono"
                >
                  Save
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Optimal Leave Maximiser Panel */}
        <div className="rounded-lg border border-primary/30 bg-primary/5 overflow-hidden font-mono">
          <button
            type="button"
            onClick={() => setIsMaximiserOpen(prev => !prev)}
            aria-expanded={isMaximiserOpen}
            aria-controls="holiday-maximiser-panel"
            className="w-full p-3 flex items-center justify-between gap-2 text-left hover:bg-primary/10 transition-colors"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>Optimal Leave Maximiser ({currentTaxYear})</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1 truncate">
                {optimalPlan.recommendedLeaveDays === 0 && !optimalPlan.recommendedUsesBirthday ? (
                  optimalPlan.remainingAllowanceAfterPlan > 0 ? (
                    <>
                      No bridges left ·{' '}
                      <span className="text-positive font-semibold">
                        use your {optimalPlan.remainingAllowanceAfterPlan}d anytime
                      </span>
                    </>
                  ) : (
                    'All leave planned'
                  )
                ) : (
                  <>
                    Turn {optimalPlan.recommendedLeaveDays}d leave
                    {optimalPlan.recommendedUsesBirthday ? (
                      <> + 1d <span aria-hidden="true">🎂</span><span className="sr-only">birthday day off</span></>
                    ) : ''} into{' '}
                    <span className="text-positive font-semibold">{optimalPlan.recommendedTotalDaysOff}d off</span>
                  </>
                )}
              </p>
            </div>
            <ChevronDown
              className={cn(
                'h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200',
                isMaximiserOpen && 'rotate-180',
              )}
            />
          </button>

          {isMaximiserOpen && (
            <div id="holiday-maximiser-panel" className="border-t border-primary/20 p-3 space-y-3 bg-card/60">
              {realCurrentMonth === 0 && currentTaxYear === realCurrentYear && (
                <div className="rounded-lg border border-primary/40 bg-primary/10 min-h-8 px-3 py-1 text-xs text-primary font-semibold flex items-center gap-2">
                  <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>January annual leave planner — lock in your {currentTaxYear} dates early</span>
                </div>
              )}

              {currentTaxYear === realCurrentYear && realCurrentMonth > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <PillSwitch
                    label="Planning window scope"
                    options={[
                      { key: 'remaining', label: `Remaining ${currentTaxYear}` },
                      { key: 'full_year', label: `Full ${currentTaxYear}` },
                    ]}
                    value={maximiserScope}
                    onChange={setMaximiserScope}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      handleBrowseYear(realCurrentYear + 1);
                      setIsMaximiserOpen(true);
                    }}
                    className="h-7 px-3 rounded-lg text-xs border-border/40 bg-background/60 hover:bg-muted/40 font-mono"
                  >
                    Plan {realCurrentYear + 1} Full Year →
                  </Button>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">
                    Strategy bias
                  </span>
                  {hasCustomMaximiserPrefs && (
                    <button
                      type="button"
                      onClick={resetMaximiserPrefs}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors rounded px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
                <PillSwitch
                  label="Optimal leave strategy bias"
                  options={OPTIMAL_LEAVE_BIASES.map(b => ({
                    key: b,
                    label: OPTIMAL_LEAVE_BIAS_LABELS[b].shortLabel,
                  }))}
                  value={maximiserPrefs.bias}
                  onChange={bias => updateMaximiserPrefs({ bias })}
                  className="grid grid-cols-2 sm:w-full"
                />
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {OPTIMAL_LEAVE_BIAS_LABELS[maximiserPrefs.bias].description}
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">
                  Break style
                </span>
                <PillSwitch
                  label="Preferred break style"
                  options={OPTIMAL_BREAK_STYLES.map(s => ({
                    key: s,
                    label: OPTIMAL_BREAK_STYLE_LABELS[s].shortLabel,
                  }))}
                  value={maximiserPrefs.breakStyle}
                  onChange={breakStyle => updateMaximiserPrefs({ breakStyle })}
                  className="grid grid-cols-3 sm:w-full"
                />
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {OPTIMAL_BREAK_STYLE_LABELS[maximiserPrefs.breakStyle].description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-border/40 bg-background/50 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground">Keep in reserve</div>
                    <div className="text-[11px] text-muted-foreground">Hold back for ad-hoc days</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Decrease reserve days"
                      disabled={maximiserPrefs.reserveDays <= 0}
                      onClick={() => updateMaximiserPrefs({ reserveDays: Math.max(0, maximiserPrefs.reserveDays - 1) })}
                      className="h-7 w-7 rounded-md border-border/50"
                    >
                      <Minus className="h-3 w-3" aria-hidden="true" />
                    </Button>
                    <span className="w-8 text-center text-xs font-mono font-semibold tabular-nums text-foreground">
                      {maximiserPrefs.reserveDays}d
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Increase reserve days"
                      disabled={maximiserPrefs.reserveDays >= Math.max(0, settings.workHolidays)}
                      onClick={() => updateMaximiserPrefs({ reserveDays: maximiserPrefs.reserveDays + 1 })}
                      className="h-7 w-7 rounded-md border-border/50"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="rounded-lg border border-border/40 bg-background/50 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Label htmlFor="maximiser-extend-booked" className="text-xs font-medium text-foreground cursor-pointer">
                      Extend booked trips
                    </Label>
                    <div className="text-[11px] text-muted-foreground">
                      {maximiserPrefs.extendBookedHolidays
                        ? 'Can add days onto booked leave'
                        : 'Leaves booked trips untouched'}
                    </div>
                  </div>
                  <Switch
                    id="maximiser-extend-booked"
                    checked={maximiserPrefs.extendBookedHolidays}
                    onCheckedChange={checked => updateMaximiserPrefs({ extendBookedHolidays: checked })}
                  />
                </div>
              </div>

              <div className="rounded-lg border border-border/40 bg-background/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsFineTuneOpen(o => !o)}
                  aria-expanded={isFineTuneOpen}
                  aria-controls="maximiser-fine-tune-panel"
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-medium text-foreground hover:bg-muted/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>Months &amp; break length</span>
                    {activeFineTuneCount > 0 && (
                      <span className="rounded-full bg-primary/15 text-primary px-2 py-1 text-[10px] font-mono font-semibold leading-none">
                        {activeFineTuneCount} active
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 text-muted-foreground transition-transform duration-200',
                      isFineTuneOpen && 'rotate-180',
                    )}
                    aria-hidden="true"
                  />
                </button>

                {isFineTuneOpen && (
                  <div id="maximiser-fine-tune-panel" className="border-t border-border/30 p-3 space-y-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-xs font-medium text-foreground">Month preferences</span>
                        <span className="text-[11px] text-muted-foreground">
                          Tap once to prefer, twice to avoid
                        </span>
                      </div>
                      <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
                        {SHORT_MONTHS.map((label, idx) => {
                          const monthNum = idx + 1;
                          const isPreferred = maximiserPrefs.preferredMonths.includes(monthNum);
                          const isAvoided = maximiserPrefs.avoidMonths.includes(monthNum);
                          const stateLabel = isPreferred ? 'preferred' : isAvoided ? 'avoided' : 'neutral';
                          return (
                            <button
                              key={label}
                              type="button"
                              onClick={() => cycleMonthPref(monthNum)}
                              aria-label={`${MONTH_NAMES[idx]}: ${stateLabel}. Click to cycle`}
                              aria-pressed={isPreferred || isAvoided}
                              className={cn(
                                'h-7 rounded-md border text-[11px] font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                isPreferred
                                  ? 'border-positive/60 bg-positive/15 text-positive font-semibold'
                                  : isAvoided
                                    ? 'border-destructive/60 bg-destructive/15 text-destructive font-semibold line-through'
                                    : 'border-border/40 bg-background/60 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                              )}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="maximiser-min-break" className="text-xs text-muted-foreground">
                          Min break length
                        </Label>
                        <Select
                          value={maximiserPrefs.minBreakDays !== null ? String(maximiserPrefs.minBreakDays) : 'any'}
                          onValueChange={val => {
                            const nextMin = val === 'any' ? null : Number(val);
                            const nextMax =
                              nextMin !== null && maximiserPrefs.maxBreakDays !== null && maximiserPrefs.maxBreakDays < nextMin
                                ? nextMin
                                : maximiserPrefs.maxBreakDays;
                            updateMaximiserPrefs({ minBreakDays: nextMin, maxBreakDays: nextMax });
                          }}
                        >
                          <SelectTrigger id="maximiser-min-break" className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="any">Any length</SelectItem>
                            <SelectItem value="4">4+ days off</SelectItem>
                            <SelectItem value="7">7+ days off</SelectItem>
                            <SelectItem value="9">9+ days off</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="maximiser-max-break" className="text-xs text-muted-foreground">
                          Max break length
                        </Label>
                        <Select
                          value={maximiserPrefs.maxBreakDays !== null ? String(maximiserPrefs.maxBreakDays) : 'any'}
                          onValueChange={val => {
                            const nextMax = val === 'any' ? null : Number(val);
                            const nextMin =
                              nextMax !== null && maximiserPrefs.minBreakDays !== null && maximiserPrefs.minBreakDays > nextMax
                                ? nextMax
                                : maximiserPrefs.minBreakDays;
                            updateMaximiserPrefs({ minBreakDays: nextMin, maxBreakDays: nextMax });
                          }}
                        >
                          <SelectTrigger id="maximiser-max-break" className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="any">No cap</SelectItem>
                            <SelectItem value="5">Up to 5 days</SelectItem>
                            <SelectItem value="9">Up to 9 days</SelectItem>
                            <SelectItem value="12">Up to 12 days</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-border/40 bg-muted/20 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="text-muted-foreground">Recommended plan: </span>
                  <span className="font-semibold text-foreground">
                    {optimalPlan.recommendedLeaveDays}d leave
                    {optimalPlan.recommendedUsesBirthday ? (
                      <> + 1d <span aria-hidden="true">🎂</span><span className="sr-only">birthday day off</span></>
                    ) : ''} → {optimalPlan.recommendedTotalDaysOff}d total off
                  </span>
                  <span className="text-muted-foreground">
                    {' '}({optimalPlan.remainingAllowanceAfterPlan}d left
                    {optimalPlan.reservedDays > 0
                      ? ` · ${optimalPlan.reservedDays}d reserved`
                      : optimalPlan.remainingAllowanceAfterPlan > 0
                        ? ' · no better bridge, use it anytime'
                        : ''})
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={optimalPlan.bridges.filter(b => b.recommended).length === 0}
                  onClick={handleBookAllRecommended}
                  className="h-7 px-3 rounded-lg text-xs bg-primary text-primary-foreground font-mono shrink-0"
                >
                  Book recommended
                </Button>
              </div>

              <div id="holiday-maximiser-bridges" className="space-y-2">
                {optimalPlan.bridges.length > 0 ? (
                  shownBridges.map(bridge => (
                    <div
                      key={bridge.id}
                      className={cn(
                        'rounded-lg border p-3 space-y-2 text-left transition-colors',
                        bridge.recommended
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-border/30 bg-muted/15',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-foreground">{bridge.label}</span>
                            {bridge.recommended && (
                              <span className="bg-primary/10 text-primary border border-primary/40 rounded-sm px-2 text-xs leading-5 font-semibold">
                                Recommended
                              </span>
                            )}
                            {bridge.tierLabel && (
                              <span className="bg-muted/40 text-muted-foreground border border-border/40 rounded-sm px-2 text-xs leading-5">
                                {bridge.tierLabel}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="bg-positive/10 text-positive border border-positive/40 rounded-sm px-2 leading-5 font-semibold tabular-nums">
                              {bridge.leaveDaysRequired}d{bridge.usesBirthdayDay ? (
                                <> + 1<span aria-hidden="true">🎂</span><span className="sr-only">birthday day off</span></>
                              ) : ''} → {bridge.totalDaysOff}d off · {bridge.efficiency}x
                            </span>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant={bridge.recommended ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => handleBookBridge(bridge)}
                          className="h-7 px-3 rounded-lg text-xs font-mono shrink-0"
                        >
                          Book
                        </Button>
                      </div>

                      <div className="space-y-1 text-xs text-muted-foreground pt-1">
                        <p>
                          <span className="text-foreground font-semibold">Off:</span>{' '}
                          {formatUkDate(bridge.breakStartDate, true)} – {formatUkDate(bridge.breakEndDate, true)}
                        </p>
                        <p>
                          <span className="text-foreground font-semibold">Book:</span>{' '}
                          {formatDatesToBookUk(bridge.datesToBook)}{' '}
                          <span className="text-muted-foreground">
                            (
                            {bridge.usesBirthdayDay && bridge.birthdayDayDate ? (
                              <>includes <span aria-hidden="true">🎂</span> birthday on {formatUkDate(bridge.birthdayDayDate)}</>
                            ) : `${bridge.leaveDaysRequired} working ${bridge.leaveDaysRequired === 1 ? 'day' : 'days'}`}
                            )
                          </span>
                        </p>
                        <p>
                          <span className="text-foreground font-semibold">Return:</span>{' '}
                          {formatUkDate(bridge.returnToWorkDate, true)}
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground text-center py-2">
                    All bridges for {currentTaxYear} are booked.
                    {optimalPlan.remainingAllowanceAfterPlan > 0 &&
                      ` ${optimalPlan.remainingAllowanceAfterPlan}d left; use it anytime.`}
                  </p>
                )}
                {hiddenBridgeCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setOtherBridgesOpenFor(showOtherBridges ? null : bridgePlanKey)}
                    aria-expanded={showOtherBridges}
                    aria-controls="holiday-maximiser-bridges"
                    className="text-xs font-mono text-muted-foreground hover:text-foreground"
                  >
                    {showOtherBridges ? 'Show recommended only' : `Show ${hiddenBridgeCount} other ${hiddenBridgeCount === 1 ? 'bridge' : 'bridges'}`}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Holiday Calendar Legend */}
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-muted-foreground border-b border-border/30 pb-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-chart-5/25 border border-chart-5/50" />
            <span className="text-chart-5 font-semibold">Bank Holiday</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-positive/25 border border-positive/50" />
            <span className="text-positive font-semibold">Booked Leave</span>
          </div>
          {(settings.birthdayLeaveEnabled || getBirthdayLeaveUsedCount() > 0) && (
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-primary/25 border border-primary/50" />
              <span className="text-primary font-semibold">🎂 Birthday Day Off</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-chart-4/25 border border-chart-4/50" />
            <span className="text-chart-4 font-semibold">Sick Day</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-muted-foreground/60 bg-[linear-gradient(90deg,hsl(var(--muted-foreground)/0.4)_50%,transparent_50%)]" />
            <span>Half Day (AM left, PM right)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-muted/40 border border-border/30" />
            <span>Working Day</span>
          </div>
        </div>

        <TooltipProvider delayDuration={150}>
          <div id="holiday-months-container" className="holiday-scrollbar space-y-4 lg:max-h-[315px] lg:overflow-y-auto lg:pr-3">
            {MONTH_NAMES.map((month, monthIdx) => {
              const daysInMonth = getDaysInMonth(currentTaxYear, monthIdx);
              const startDayOfWeek = getStartDayOfWeek(currentTaxYear, monthIdx);

              const normalizedHolidays = getNormalizedHolidays(settings, holidayDefaults);
              const bookedDaysForMonth = getBookedDaysForMonth(normalizedHolidays, currentTaxYear, monthIdx, bankHolidaysList);

              const monthHolidaysBooked = bookedDaysForMonth.filter(b => b.type === 'holiday').reduce((sum, b) => sum + b.fraction, 0);
              const monthBirthdayBooked = bookedDaysForMonth.filter(b => b.type === 'birthday').reduce((sum, b) => sum + b.fraction, 0);
              const monthSickDaysBooked = bookedDaysForMonth.filter(b => b.type === 'sick').reduce((sum, b) => sum + b.fraction, 0);

              const isExpanded = expandedMonthIdx === monthIdx;

              // Get overlapping holidays for this month
              const overlappingHolidays = normalizedHolidays.filter(hol => {
                // From the stored days' own parts: `new Date()` would read
                // them as UTC midnight, the day before west of UTC.
                const start = calendarParts(hol.startDate);
                const end = calendarParts(hol.endDate);
                if (!start || !end) return false;

                const startVal = start.year * 12 + start.month - 1;
                const endVal = end.year * 12 + end.month - 1;
                const currentVal = currentTaxYear * 12 + monthIdx;

                return currentVal >= startVal && currentVal <= endVal;
              });

              const yearBdayEntry = getBirthdayLeaveUsedEntry();

              return (
                <div
                  key={month}
                  id={`holiday-month-${monthIdx}`}
                  onClick={() => setExpandedMonthIdx(isExpanded ? null : monthIdx)}
                  className={cn(
                    "p-3 rounded-lg bg-muted/20 border border-border/30 flex flex-col transition-all cursor-pointer hover:border-border/60",
                    isExpanded && "border-border/70 bg-muted/30"
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-mono font-semibold text-foreground">{month}</span>
                    <div className="flex items-center gap-2 text-xs">
                      {monthHolidaysBooked > 0 && (
                        <span className="bg-positive/10 text-positive font-mono text-xs leading-5 px-2 rounded-sm border border-positive/40 font-semibold">
                          {monthHolidaysBooked}d booked
                        </span>
                      )}
                      {monthBirthdayBooked > 0 && (
                        <span className="bg-primary/10 text-primary font-mono text-xs leading-5 px-2 rounded-sm border border-primary/40 font-semibold">
                          🎂 {monthBirthdayBooked}d bday
                        </span>
                      )}
                      {monthSickDaysBooked > 0 && (
                        <span className="bg-chart-4/10 text-chart-4 font-mono text-xs leading-5 px-2 rounded-sm border border-chart-4/40 font-semibold">
                          {monthSickDaysBooked}d sick
                        </span>
                      )}
                      <ChevronRight className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform duration-200", isExpanded && "rotate-90")} />
                    </div>
                  </div>

                  {/* Week headers */}
                  <div className="grid grid-cols-7 gap-1 mb-1 text-xs font-mono font-semibold text-muted-foreground text-center">
                    <span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span>
                  </div>

                  {/* Days Grid */}
                  <div className="grid grid-cols-7 gap-x-1 gap-y-1 text-center justify-items-center">
                    {Array.from({ length: startDayOfWeek }).map((_, i) => (
                      <div key={`empty-${i}`} className="w-7 h-7 sm:w-6 sm:h-6" />
                    ))}

                    {Array.from({ length: daysInMonth }).map((_, i) => {
                      const dayNum = i + 1;
                      const pad = (n: number) => n.toString().padStart(2, '0');
                      const dateStr = `${currentTaxYear}-${pad(monthIdx + 1)}-${pad(dayNum)}`;

                      const isBankHoliday = bankHolidaysList.includes(dateStr);

                      const bookedDay = bookedDaysForMonth.find(b => b.day === dayNum);
                      const isBookedSick = bookedDay?.type === 'sick';
                      const isBookedBirthday = bookedDay?.type === 'birthday';
                      const isBookedHoliday = !!bookedDay && !isBookedSick && !isBookedBirthday;
                      const bookedHalf = bookedDay?.halfDay;
                      const bookedOccasion =
                        bookedDay?.occasion ||
                        (isBookedSick ? 'Sick Leave' : isBookedBirthday ? 'Birthday Day Off' : 'Leave');

                      // What a click on an open month's day edits: the same lookup
                      // as the click, so a weekend inside a booking names it too.
                      const dayEntry = isExpanded ? entryOnDay(dateStr) : undefined;

                      const isActualBirthday = birthdayWindow?.birthdayIso === dateStr;
                      const isInBirthdayWindow = Boolean(
                        settings.birthdayLeaveEnabled &&
                          birthdayWindow &&
                          settings.birthdayLeaveRule !== 'anytime' &&
                          birthdayWindow.eligibleDates.includes(dateStr),
                      );

                      const dateObj = new Date(currentTaxYear, monthIdx, dayNum);
                      const dayOfWeek = dateObj.getDay();
                      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

                      let cellClass = "w-7 h-7 sm:w-6 sm:h-6 text-xs font-mono flex items-center justify-center rounded-sm font-medium transition-colors ";

                      // A half day fills the half it takes: the left for a morning,
                      // the right for an afternoon.
                      if (isBookedSick) {
                        cellClass += bookedHalf === 'am'
                          ? "text-foreground font-bold border border-dashed border-chart-4/60 bg-[linear-gradient(90deg,hsl(var(--chart-4)/0.3)_50%,transparent_50%)]"
                          : bookedHalf === 'pm'
                            ? "text-foreground font-bold border border-dashed border-chart-4/60 bg-[linear-gradient(270deg,hsl(var(--chart-4)/0.3)_50%,transparent_50%)]"
                            : "text-chart-4 font-bold bg-chart-4/10 border border-chart-4/50";
                      } else if (isBookedBirthday) {
                        cellClass += bookedHalf === 'am'
                          ? "text-foreground font-bold border border-dashed border-primary/60 bg-[linear-gradient(90deg,hsl(var(--primary)/0.3)_50%,transparent_50%)]"
                          : bookedHalf === 'pm'
                            ? "text-foreground font-bold border border-dashed border-primary/60 bg-[linear-gradient(270deg,hsl(var(--primary)/0.3)_50%,transparent_50%)]"
                            : "text-primary font-bold bg-primary/10 border border-primary/50";
                      } else if (isBookedHoliday) {
                        cellClass += bookedHalf === 'am'
                          ? "text-foreground font-bold border border-dashed border-positive/60 bg-[linear-gradient(90deg,hsl(var(--positive)/0.3)_50%,transparent_50%)]"
                          : bookedHalf === 'pm'
                            ? "text-foreground font-bold border border-dashed border-positive/60 bg-[linear-gradient(270deg,hsl(var(--positive)/0.3)_50%,transparent_50%)]"
                            : "text-positive font-bold bg-positive/10 border border-positive/50";
                      } else if (isBankHoliday) {
                        cellClass += "text-chart-5 font-bold bg-chart-5/10 border border-chart-5/50";
                      } else if (isWeekend) {
                        cellClass += "text-muted-foreground";
                      } else if (isInBirthdayWindow) {
                        cellClass += "text-foreground border border-dashed border-primary/35 hover:bg-muted/40";
                      } else {
                        cellClass += "text-foreground hover:bg-muted/40";
                      }

                      if (isActualBirthday && !bookedDay) {
                        cellClass += " ring-1 ring-primary/60";
                      }

                      const getTooltipDetails = () => {
                        const list = [];
                        if (isActualBirthday) {
                          list.push('🎂 Birthday');
                        }
                        if (isBankHoliday) {
                          list.push(`Bank Holiday: ${bankHolidaysMap[dateStr] || 'Public Holiday'}`);
                        }
                        const halfNote = bookedHalf ? ` (${HALF_DAY_LABEL[bookedHalf]})` : '';
                        if (isBookedSick) {
                          list.push(`Sick Day${halfNote}: ${bookedOccasion}`);
                        } else if (isBookedBirthday) {
                          list.push(`Birthday Leave${halfNote}: ${bookedOccasion}`);
                        } else if (isBookedHoliday) {
                          list.push(`Booked Leave${halfNote}: ${bookedOccasion}`);
                        } else if (isInBirthdayWindow && !isBankHoliday && !isWeekend) {
                          list.push(`Eligible Birthday Window (${BIRTHDAY_LEAVE_RULE_LABELS[settings.birthdayLeaveRule || 'within_week'].shortLabel})`);
                        }
                        if (isWeekend) {
                          list.push('Weekend');
                        }
                        if (list.length === 0) {
                          list.push('Working Day');
                        }
                        return list;
                      };

                      return (
                        <Tooltip key={dayNum}>
                          <TooltipTrigger asChild>
                            {/* A collapsed month opens on any click; an open one
                                books or edits from the day clicked. */}
                            {isExpanded ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDayClick(dateStr, monthIdx);
                                }}
                                aria-label={`${dayNum} ${month} ${currentTaxYear}: ${dayEntry ? `edit ${dayEntry.occasion}` : 'book leave from this day'}`}
                                className={cn(cellClass, "holiday-day cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
                              >
                                {dayNum}
                              </button>
                            ) : (
                              <div className={cellClass}>
                                {dayNum}
                              </div>
                            )}
                          </TooltipTrigger>
                          <TooltipContent side="top" className="text-xs p-3 rounded-lg bg-popover border border-border/60 shadow-md font-mono">
                            <p className="font-bold text-foreground mb-1">{dayNum} {month} {currentTaxYear}</p>
                            <div className="space-y-1 text-muted-foreground font-mono text-xs">
                              {getTooltipDetails().map((detail, idx) => {
                                let colorClass = "text-foreground/80";
                                if (detail.startsWith('Bank Holiday')) {
                                  colorClass = "text-chart-5 font-semibold";
                                } else if (detail.startsWith('Sick Day')) {
                                  colorClass = "text-chart-4 font-semibold";
                                } else if (detail.startsWith('Birthday Leave') || detail.startsWith('🎂 Birthday') || detail.startsWith('Eligible Birthday Window')) {
                                  colorClass = "text-primary font-semibold";
                                } else if (detail.startsWith('Booked Leave')) {
                                  colorClass = "text-positive font-semibold";
                                } else if (detail === 'Weekend') {
                                  colorClass = "text-muted-foreground";
                                }
                                return (
                                  <p key={idx} className={colorClass}>{detail}</p>
                                );
                              })}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>

                  {/* Expanded details section */}
                  {isExpanded && (
                    <div className="border-t border-border/20 mt-3 pt-3 space-y-3">
                      {/* Overlapping Holidays List */}
                      <div className="space-y-2">
                        <span className="text-xs font-mono font-semibold text-muted-foreground uppercase tracking-wider block">Booked Leave &amp; Sick Days</span>
                        {overlappingHolidays.length > 0 ? (
                          <div className="space-y-2">
                            {overlappingHolidays.map(hol => {
                              const isSick = hol.type === 'sick';
                              const isBirthday = hol.type === 'birthday';
                              const isRegularHoliday = !isSick && !isBirthday;
                              const totalWorkingDays = isRegularHoliday
                                ? workingDaysIn(hol.startDate, hol.endDate)
                                : 0;
                              const attachedBday = isRegularHoliday && totalWorkingDays > 1
                                ? getBirthdayEntryInsideRange(hol.startDate, hol.endDate)
                                : undefined;
                              const eligibleBdayDate =
                                isRegularHoliday && settings.birthdayLeaveEnabled && totalWorkingDays > 1
                                  ? findBirthdayDayForHolidayRange(
                                      hol.startDate,
                                      hol.endDate,
                                      currentTaxYear,
                                      settings.birthdayLeaveRule || 'within_week',
                                      settings.birthdayMonth && settings.birthdayDay
                                        ? { month: settings.birthdayMonth, day: settings.birthdayDay }
                                        : null,
                                      bankHolidaysList,
                                    )
                                  : null;

                              return (
                                <div
                                  key={hol.id}
                                  onClick={(e) => e.stopPropagation()}
                                  className="border rounded-lg p-3 flex items-center justify-between text-xs bg-muted/30 border-border/30"
                                >
                                  <div className="space-y-1 min-w-0 pr-2 text-left">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className={cn(
                                        "text-xs leading-5 uppercase font-mono font-semibold px-1 rounded border",
                                        isSick
                                          ? "bg-chart-4/10 text-chart-4 border-chart-4/30"
                                          : isBirthday
                                            ? "bg-primary/10 text-primary border-primary/30"
                                            : "bg-positive/10 text-positive border-positive/30"
                                      )}>
                                        {isSick ? '🤒 Sick Day' : isBirthday ? '🎂 Birthday' : '🌴 Holiday'}
                                      </span>
                                      <span className="font-semibold font-mono text-foreground truncate">{hol.occasion}</span>
                                    </div>
                                    <span className="text-xs text-muted-foreground block font-mono">
                                      {formatHolidayDates(hol.startDate, hol.endDate)} ({isHalfDay(hol) && hol.halfDay ? `half day, ${HALF_DAY_LABEL[hol.halfDay]}` : `${hol.count} ${hol.count === 1 ? 'day' : 'days'}`})
                                    </span>
                                    {isRegularHoliday && attachedBday && (
                                      <div className="flex flex-wrap items-center gap-2 pt-1">
                                        <span className="bg-primary/10 text-primary border border-primary/40 rounded-sm px-2 text-xs leading-5 font-mono font-semibold">
                                          + {attachedBday.count}d 🎂 ({formatUkDate(attachedBday.startDate)})
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleRemoveBirthdayFromHoliday(hol, attachedBday);
                                          }}
                                          aria-label="Remove Birthday Day Off from this leave"
                                          className="text-xs font-mono text-muted-foreground hover:text-destructive underline"
                                        >
                                          Remove 🎂
                                        </button>
                                      </div>
                                    )}
                                    {isRegularHoliday && !attachedBday && settings.birthdayLeaveEnabled && eligibleBdayDate && !yearBdayEntry && (
                                      <div className="pt-1">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleApplyBirthdayToHoliday(hol, eligibleBdayDate);
                                          }}
                                          aria-label="Use Birthday Day Off on this leave (saves one day)"
                                          className="bg-primary/10 hover:border-primary/70 text-primary border border-primary/40 rounded-md px-2 text-xs leading-5 font-mono font-semibold transition-colors"
                                        >
                                          🎂 Use Birthday Day (-1d)
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStartEditHoliday(hol, monthIdx);
                                      }}
                                      className="h-7 w-7 rounded-lg hover:bg-muted/40 text-muted-foreground hover:text-foreground"
                                      title={isSick ? "Edit sick day" : isBirthday ? "Edit birthday leave" : "Edit holiday"}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteHoliday(hol.id);
                                      }}
                                      className="h-7 w-7 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                                      title={isSick ? "Delete entry" : "Delete holiday"}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-xs text-muted-foreground font-mono italic text-center py-1">
                            No leave or sick days recorded for this month.
                          </div>
                        )}
                      </div>

                      {/* Booking opens a dialog; these start one in this month. */}
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartNewHoliday(monthIdx, 'holiday');
                          }}
                          className="w-full h-8 rounded-lg text-xs gap-1 border-dashed border-border/40 hover:bg-muted/50 font-mono"
                        >
                          <Plus className="h-3 w-3" /> Book Leave
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartNewHoliday(monthIdx, 'sick');
                          }}
                          className="w-full h-8 rounded-lg text-xs gap-1 border-dashed border-border/40 hover:bg-muted/50 font-mono"
                        >
                          <Plus className="h-3 w-3" /> Record Sick Day
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </TooltipProvider>

      </div>

    </div>

  </div>

</div>
<Dialog
  open={inlineBookMonthIdx !== null}
  onOpenChange={(open) => {
    if (!open) resetInlineHolidayForm();
  }}
>
  <DialogContent className="max-w-md">
    <DialogHeader>
      <DialogTitle className="text-base font-mono font-semibold text-foreground">
        {editingHolidayId
          ? inlineType === 'sick'
            ? 'Edit sick day'
            : inlineType === 'birthday'
              ? 'Edit birthday day off'
              : 'Edit leave'
          : inlineType === 'sick'
            ? 'Record sick day'
            : inlineType === 'birthday'
              ? 'Book birthday day off'
              : 'Book leave'}
      </DialogTitle>
      <DialogDescription className="text-xs text-muted-foreground font-mono">
        Click the first and last day; weekends and bank holidays don’t count.
      </DialogDescription>
    </DialogHeader>

    <div className="space-y-3 font-mono text-left">
      <div role="group" aria-label="Leave type" className="flex flex-wrap items-center gap-1 p-1 bg-background/80 rounded-lg border border-border/40 w-fit max-w-full">
        <button
          type="button"
          aria-pressed={inlineType === 'holiday'}
          onClick={() => setInlineType('holiday')}
          className={cn(
            "px-3 py-1 rounded text-xs font-mono font-medium whitespace-nowrap transition-colors border",
            inlineType === 'holiday'
              ? "bg-positive/10 text-positive border-positive/40 font-semibold shadow-xs"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          🌴 Holiday
        </button>
        {(settings.birthdayLeaveEnabled || inlineType === 'birthday') && (
          <button
            type="button"
            aria-pressed={inlineType === 'birthday'}
            onClick={() => {
              setInlineType('birthday');
              setInlineUseBirthdayDay(false);
              setInlineBirthdayIntent(false);
              if (!inlineOccasion.trim()) {
                setInlineOccasion('Birthday Day Off');
              }
              const pad = (n: number) => n.toString().padStart(2, '0');
              // The month on the calendar now, not the one the dialog opened on.
              const monthPrefix = `${inlinePickerMonth.getFullYear()}-${pad(inlinePickerMonth.getMonth() + 1)}-`;
              const eligibleInMonth = birthdayWindow?.eligibleDates.find(d => d.startsWith(monthPrefix));
              if (eligibleInMonth) {
                setInlineStartDate(eligibleInMonth);
                setInlineEndDate(eligibleInMonth);
                setInlineCount('1');
                setInlineHalfDay(null);
                setInlinePickerMonth(isoToLocalDate(eligibleInMonth) ?? inlinePickerMonth);
                setInlinePickingEnd(false);
              }
            }}
            className={cn(
              "px-3 py-1 rounded text-xs font-mono font-medium whitespace-nowrap transition-colors border",
              inlineType === 'birthday'
                ? "bg-primary/10 text-primary border-primary/40 font-semibold shadow-xs"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            🎂 Birthday
          </button>
        )}
        <button
          type="button"
          aria-pressed={inlineType === 'sick'}
          onClick={() => {
            setInlineType('sick');
            setInlineUseBirthdayDay(false);
            setInlineBirthdayIntent(false);
          }}
          className={cn(
            "px-3 py-1 rounded text-xs font-mono font-medium whitespace-nowrap transition-colors border",
            inlineType === 'sick'
              ? "bg-chart-4/10 text-chart-4 border-chart-4/40 font-semibold shadow-xs"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          🤒 Sick day
        </button>
      </div>

      <div className="space-y-1">
        <Label htmlFor="holiday-inline-occasion" className="text-xs text-muted-foreground font-mono">
          {inlineType === 'sick' ? 'Reason or notes' : 'Occasion'}
        </Label>
        <Input
          id="holiday-inline-occasion"
          placeholder={inlineType === 'sick' ? 'e.g. Cold / Flu, Migraine, Doctor visit' : 'e.g. Skiing, Paris Trip'}
          value={inlineOccasion}
          onChange={(e) => setInlineOccasion(e.target.value)}
          className="h-9 rounded-lg text-xs border-border/40 bg-background/50 font-mono"
        />
      </div>

      <div className="rounded-lg border border-border/40 bg-background/40 flex flex-col items-center">
        <DayCalendar
          mode="range"
          weekStartsOn={1}
          month={inlinePickerMonth}
          onMonthChange={setInlinePickerMonth}
          selected={{ from: isoToLocalDate(inlineStartDate), to: isoToLocalDate(inlineEndDate) }}
          onSelect={(_range, day) => pickInlineDay(day)}
          showOutsideDays={false}
          modifiers={{ bankHoliday: pickerBankHolidays, weekend: { dayOfWeek: [0, 6] } }}
          // Once selected, a bank holiday keeps only its underline: chart-5
          // text on the range band is 4.3:1 in dark. Weekends stay muted in the
          // band because they are not counted, and lift to foreground under the
          // pointer, where the hover tint takes muted below 4.5:1.
          modifiersClassNames={{
            bankHoliday: 'font-semibold underline decoration-2 underline-offset-4 decoration-chart-5 [&:not([aria-selected])]:text-chart-5',
            weekend: 'text-muted-foreground [&.day-range-middle]:!text-muted-foreground [&.day-range-middle:hover]:!text-foreground',
          }}
          // Colour and underline are not read out, so the day says it too. The
          // icons repeat the Calendar's own, which `components` replaces.
          components={{
            IconLeft: () => <ChevronLeft className="h-4 w-4" />,
            IconRight: () => <ChevronRight className="h-4 w-4" />,
            DayContent: ({ date, activeModifiers }) => (
              <>
                {date.getDate()}
                {activeModifiers.bankHoliday ? (
                  <span className="sr-only">, bank holiday</span>
                ) : activeModifiers.weekend ? (
                  <span className="sr-only">, weekend</span>
                ) : null}
              </>
            ),
          }}
          // Columns share the width rather than each taking 2.25rem, so the
          // touch-size rule cannot push a day over its neighbour. The ends are
          // solid; the days between sit on a quiet band in the body colour.
          classNames={{
            months: "flex w-full",
            month: "w-full space-y-3",
            table: "w-full max-w-[18rem] mx-auto border-collapse",
            head_row: "flex",
            head_cell: "flex-1 text-muted-foreground font-normal text-[0.8rem]",
            row: "flex w-full mt-2",
            cell: "flex-1 text-center text-sm p-0 relative focus-within:relative focus-within:z-20 [&:has([aria-selected])]:bg-primary/15 [&:has(.day-range-start)]:rounded-l-md [&:has(.day-range-end)]:rounded-r-md first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md",
            day: cn(buttonVariants({ variant: 'ghost' }), "holiday-day h-9 w-full p-0 font-normal aria-selected:opacity-100"),
            day_range_start: "day-range-start",
            day_range_end: "day-range-end",
            day_range_middle: "day-range-middle aria-selected:bg-transparent aria-selected:text-foreground hover:aria-selected:bg-primary/25",
          }}
          className="w-full p-2 font-mono"
        />
        <p aria-live="polite" className="pb-2 text-xs text-muted-foreground">
          {inlinePickingEnd ? 'Now click the last day.' : 'Click the first day.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 [&>*]:min-w-0">
        <div className="space-y-1">
          <Label htmlFor="holiday-inline-start" className="text-xs text-muted-foreground font-mono">First day</Label>
          <Input
            id="holiday-inline-start"
            type="date"
            value={inlineStartDate}
            onChange={(e) => {
              const val = e.target.value;
              setInlineStartDate(val);
              setInlinePickingEnd(false);
              const asDate = isoToLocalDate(val);
              if (asDate) setInlinePickerMonth(asDate);
              if (inlineEndDate) recountInline(val, inlineEndDate);
            }}
            className="h-9 rounded-lg text-xs border-border/40 bg-background/50 font-mono"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="holiday-inline-end" className="text-xs text-muted-foreground font-mono">Last day</Label>
          <Input
            id="holiday-inline-end"
            type="date"
            value={inlineEndDate}
            onChange={(e) => {
              const val = e.target.value;
              setInlineEndDate(val);
              setInlinePickingEnd(false);
              if (inlineStartDate) recountInline(inlineStartDate, val);
            }}
            className="h-9 rounded-lg text-xs border-border/40 bg-background/50 font-mono"
          />
        </div>
      </div>

      {inlineIsSingleDay && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span id="holiday-inline-length-label" className="text-xs font-medium leading-snug text-muted-foreground font-mono">Length</span>
          <div role="group" aria-labelledby="holiday-inline-length-label" className="flex items-center gap-1 p-1 bg-background/80 rounded-lg border border-border/40">
            {([null, 'am', 'pm'] as const).map(half => {
              const selected = inlineHalfDay === half;
              return (
                <button
                  key={half ?? 'full'}
                  type="button"
                  aria-pressed={selected}
                  disabled={half !== null && !inlineDayIsWorking}
                  title={half !== null && !inlineDayIsWorking ? 'Not a working day' : undefined}
                  onClick={() => chooseInlineLength(half)}
                  className={cn(
                    "px-3 py-1 rounded text-xs font-mono font-medium transition-colors border disabled:opacity-40 disabled:pointer-events-none",
                    selected
                      ? "bg-primary/15 text-foreground border-primary/40 font-semibold shadow-xs"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {half ? HALF_DAY_BUTTON[half] : 'Full day'}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {inlineType === 'holiday' &&
        !inlineIsSingleDay &&
        inlineEligibleBdayDate &&
        (!getBirthdayLeaveUsedEntry() ||
          (editingHolidayId &&
            getBirthdayEntryInsideRange(inlineStartDate, inlineEndDate)?.id === getBirthdayLeaveUsedEntry()?.id)) && (
          <div className="rounded-lg border border-primary/30 bg-primary/10 p-2 flex items-center justify-between gap-2">
            <span className="text-xs text-foreground">
              🎂 Use Birthday Day Off on <span className="font-semibold">{formatUkDate(inlineEligibleBdayDate)}</span> (saves {inlineBirthdayCount}d annual leave)
            </span>
            <Button
              type="button"
              size="sm"
              variant={inlineUseBirthdayDay ? 'default' : 'outline'}
              aria-pressed={inlineUseBirthdayDay}
              onClick={() => {
                const nextVal = !inlineUseBirthdayDay;
                const count = inlineCount.trim() === '' ? null : adjustHolidayCountForBirthday(Number(inlineCount), inlineBirthdayCount, nextVal);
                if (count === null) {
                  toast({ title: 'Check the leave count', description: 'Enter at least one day of leave to attach it.', variant: 'destructive' });
                  return;
                }
                setInlineUseBirthdayDay(nextVal);
                setInlineBirthdayIntent(nextVal);
                setInlineCount(String(count));
              }}
              className="h-7 px-3 rounded-lg text-xs font-mono shrink-0"
            >
              {inlineUseBirthdayDay ? `Included (-${inlineBirthdayCount}d)` : `Use +${inlineBirthdayCount}d 🎂`}
            </Button>
          </div>
        )}

      {inlineType !== 'birthday' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="holiday-inline-count" className="text-xs text-muted-foreground font-mono">Days counted</Label>
            <Input
              id="holiday-inline-count"
              type="number"
              step="0.5"
              min="0"
              value={inlineCount}
              disabled={!!inlineHalfDay}
              aria-describedby="holiday-inline-count-note"
              onChange={(e) => setInlineCount(e.target.value)}
              className="h-9 w-20 rounded-lg text-xs text-right tabular-nums border-border/40 bg-background/50 font-mono"
            />
          </div>
          <div id="holiday-inline-count-note" className="space-y-2">
            {inlineRangeSummary && !inlineHalfDay && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                {countOf(inlineRangeSummary.workingDays, 'working day')}
                {(inlineRangeSummary.weekendDays > 0 || inlineRangeSummary.bankHolidayDates.length > 0) && (
                  <>
                    {', skipping '}
                    {[
                      inlineRangeSummary.weekendDays > 0 ? countOf(inlineRangeSummary.weekendDays, 'weekend day') : null,
                      inlineRangeSummary.bankHolidayDates.length > 0
                        ? `${countOf(inlineRangeSummary.bankHolidayDates.length, 'bank holiday')} (${inlineRangeSummary.bankHolidayDates.map(shortUkDate).join(', ')})`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' and ')}
                  </>
                )}
                .
              </p>
            )}
            {inlineCountDiffers && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-chart-5/40 bg-chart-5/10 px-3 py-1">
                <span className="text-xs text-foreground">
                  {editingHolidayId && inlineOriginalHoliday && Number(inlineCount) === inlineOriginalHoliday.count
                    ? `Saved as ${inlineCount}; these dates count ${inlineExpectedCount}.`
                    : `These dates count ${inlineExpectedCount}.`}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setInlineCount(String(inlineExpectedCount))}
                  className="h-7 px-3 rounded-lg text-xs font-mono shrink-0"
                >
                  Use {inlineExpectedCount}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>

    <DialogFooter className="pt-4 border-t border-border/40 gap-2">
      <Button
        type="button"
        variant="ghost"
        onClick={resetInlineHolidayForm}
        className="rounded-lg font-mono text-xs h-8 px-4"
      >
        Cancel
      </Button>
      <Button
        type="button"
        onClick={handleSaveInlineHoliday}
        className="rounded-lg bg-primary text-primary-foreground font-semibold font-mono text-xs h-8 px-4"
      >
        {editingHolidayId ? 'Update' : 'Save'}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
<Dialog open={isBenefitsDialogOpen} onOpenChange={setIsBenefitsDialogOpen}>
  <DialogContent className="sm:rounded-lg border border-border/40 bg-card p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto">
    <DialogHeader>
      <DialogTitle className="text-sm uppercase tracking-wider font-mono font-semibold text-foreground flex items-center gap-2">
        <Gift className="w-4 h-4 text-primary" /> Manage Package Benefits & Perks
      </DialogTitle>
      <DialogDescription className="text-xs text-muted-foreground font-mono">
        Bonuses, allowances, equity and benefits in kind from your employer.
      </DialogDescription>
    </DialogHeader>

    <div className="space-y-5 pt-2">

      {/* Total Summary */}
      <div className="rounded-lg border border-border/30 bg-muted/20 p-4 flex items-start justify-between gap-4 font-mono">
        <div className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Active Benefits</span>
            <InfoTip title="How benefits are taxed">
              <p>Cash is taxed through payroll and shown after tax.</p>
              <p>A benefit in kind is taxed on its value, worked out from your salary, region and tax code.</p>
              {results.benefitTaxCollectedByCode && (
                <p>Your allowance is below {formatGBPNoPence(UK_STATUTORY_PERSONAL_ALLOWANCE)}, so that tax is collected through your tax code and not taken again here.</p>
              )}
            </InfoTip>
          </span>
          <span className="font-mono text-xl font-bold text-foreground">
            {formatGBP(results.totalBenefitsValue)}
            <span className="text-xs font-normal text-muted-foreground ml-2">/ year</span>
          </span>
          {results.benefitTaxDeduction > 0 && (
            <span className="block text-xs font-mono text-destructive mt-1">
              -{formatGBP(results.benefitTaxDeduction)}/yr benefit-in-kind tax (-{formatGBP(results.benefitTaxDeduction / 12)}/mo)
            </span>
          )}
          {results.benefitTaxCollectedByCode && (
            <span className="block text-xs font-mono text-muted-foreground mt-1">
              About {formatGBP(results.benefitTax)}/yr tax collected via your tax code
            </span>
          )}
        </div>
        <div className="text-right shrink-0 whitespace-nowrap">
          <span className="text-xs font-semibold text-primary">
            {(settings.packageBenefits?.length || 0)} {(settings.packageBenefits?.length || 0) === 1 ? 'item' : 'items'} added
          </span>
        </div>
      </div>

      {/* Add / Edit Benefit Form */}
      {(() => {
        const showBenefitForm = isAddBenefitOpen || editingBenefitId !== null || !(settings.packageBenefits?.length);
        return (
          <div className="rounded-lg border border-border/30 bg-muted/10 p-4 space-y-3 font-mono">
            <button
              type="button"
              aria-expanded={showBenefitForm}
              onClick={() => setIsAddBenefitOpen(v => !v)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-bold uppercase tracking-wider text-foreground"
            >
              <span className="flex items-center gap-2">
                {editingBenefitId ? (
                  <>
                    <Pencil className="w-3.5 h-3.5 text-primary" /> Edit Benefit
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5 text-primary" /> Add Benefit or Addition
                  </>
                )}
              </span>
              {showBenefitForm
                ? <ChevronDown className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                : <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />}
            </button>

            {showBenefitForm && (
              <>
        <div className="space-y-1">
          <Label htmlFor="benefit-preset" className="text-xs text-muted-foreground font-mono">Benefit Preset</Label>
          <Select value={selectedBenefitPreset} onValueChange={handleSelectBenefitPreset}>
            <SelectTrigger id="benefit-preset" className="h-9 rounded-lg font-mono text-xs border-border/40 bg-background/60">
              <SelectValue placeholder="Choose a benefit preset or custom..." />
            </SelectTrigger>
            <SelectContent className="font-mono text-xs">
              {BENEFIT_PRESETS.map(preset => (
                <SelectItem key={preset.key} value={preset.key}>
                  {preset.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="benefit-emoji" className="text-xs text-muted-foreground font-mono">Emoji</Label>
            <Input
              id="benefit-emoji"
              value={newBenefitEmoji}
              onChange={(e) => setNewBenefitEmoji(e.target.value)}
              className="h-9 rounded-lg text-center font-emoji border-border/40"
              placeholder="🎁"
            />
          </div>
          <div className="sm:col-span-6 space-y-1">
            <Label htmlFor="benefit-name" className="text-xs text-muted-foreground font-mono">Benefit Name</Label>
            <Input
              id="benefit-name"
              value={newBenefitName}
              onChange={(e) => setNewBenefitName(e.target.value)}
              className="h-9 rounded-lg font-mono text-xs border-border/40"
              placeholder="e.g. Private Medical Insurance"
            />
          </div>
          <div className="sm:col-span-4 space-y-1">
            <Label htmlFor="benefit-type" className="text-xs text-muted-foreground font-mono">Type</Label>
            <Select value={newBenefitType} onValueChange={(val: 'monetary' | 'percentage') => setNewBenefitType(val)}>
              <SelectTrigger id="benefit-type" className="h-9 rounded-lg font-mono text-xs border-border/40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="font-mono text-xs">
                <SelectItem value="monetary">Fixed (£)</SelectItem>
                <SelectItem value="percentage">% of Base Salary</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 space-y-1">
            <Label htmlFor="benefit-amount" className="text-xs text-muted-foreground font-mono">Amount / Value ({newBenefitType === 'percentage' ? '%' : '£ / year'})</Label>
            <Input
              id="benefit-amount"
              type="number"
              inputMode="decimal"
              step={newBenefitType === 'percentage' ? '0.1' : '1'}
              value={newBenefitAmount}
              onChange={(e) => setNewBenefitAmount(e.target.value)}
              className="h-9 rounded-lg font-mono text-xs border-border/40"
              placeholder={newBenefitType === 'percentage' ? '10' : '1500'}
            />
          </div>
          <div className="sm:col-span-6 space-y-1">
            <Label htmlFor="benefit-notes" className="text-xs text-muted-foreground font-mono">Notes (optional)</Label>
            <Input
              id="benefit-notes"
              value={newBenefitNotes}
              onChange={(e) => setNewBenefitNotes(e.target.value)}
              className="h-9 rounded-lg font-mono text-xs border-border/40"
              placeholder="e.g. Taxable Benefit in Kind (P11D)"
            />
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <span id="benefit-kind-label" className="block text-xs text-muted-foreground font-mono">Taxed as</span>
          <PillSwitch
            label="Taxed as"
            options={BENEFIT_KINDS}
            value={newBenefitKind}
            onChange={setNewBenefitKind}
          />
          <p className="text-xs text-muted-foreground font-mono">
            {newBenefitKind === 'cash'
              ? 'Paid through payroll; tax, NI and student loan come off it.'
              : 'Not paid to you; income tax is due on its value.'}
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          {editingBenefitId && (
            <Button
              type="button"
              variant="ghost"
              onClick={resetBenefitForm}
              className="h-9 rounded-lg text-xs font-mono"
            >
              Cancel
            </Button>
          )}
          <Button
            type="button"
            onClick={handleAddBenefit}
            className="h-9 rounded-lg gap-2 bg-primary text-primary-foreground font-semibold text-xs font-mono px-4"
          >
            {editingBenefitId ? (
              <>
                <Pencil className="w-3.5 h-3.5" /> Update Benefit
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" /> Add Benefit
              </>
            )}
          </Button>
        </div>
              </>
            )}
          </div>
        );
      })()}

      {/* Active Benefits List */}
      <div role="group" aria-labelledby="benefit-list-label" className="space-y-2">
        <p id="benefit-list-label" className="text-xs font-medium leading-snug text-muted-foreground font-mono">Configured Package Additions</p>
        <div className="space-y-2">
          {(settings.packageBenefits || []).map((benefit) => {
            const annualVal = benefitValueOf(benefit, settings.grossSalary);
            return (
              <div key={benefit.id} className="flex items-center justify-between p-3 rounded-lg border border-border/40 bg-card/40 hover:bg-card/60 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-lg shrink-0">{benefit.emoji || '🎁'}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold font-mono text-foreground truncate">{benefit.name}</p>
                    <p className="text-xs text-muted-foreground font-mono">
                      {benefit.kind === 'cash'
                        ? `Cash · ${benefit.type === 'percentage' ? `${benefit.amount}% of base salary` : 'Fixed annual'} · about ${formatGBP(results.cashBenefits.find(c => c.id === benefit.id)?.net ?? 0)}/yr after tax`
                        : `Benefit in kind · ${benefit.type === 'percentage' ? `${benefit.amount}% of base salary` : 'Fixed annual'}`}
                    </p>
                    {benefit.notes && !/benefit\s+in\s+kind/i.test(benefit.notes) && (
                      <p className="text-xs text-muted-foreground font-mono">{benefit.notes}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right pr-1">
                    <span className="block font-mono text-xs font-bold text-foreground tabular-nums">+{formatGBP(annualVal)}</span>
                    <span className="block font-mono text-xs text-muted-foreground tabular-nums">+{formatGBP(annualVal / 12)}/mo</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleStartEditBenefit(benefit)}
                    className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    title="Edit benefit"
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDeleteBenefit(benefit.id)}
                    className="h-8 w-8 rounded-lg text-destructive hover:text-destructive hover:bg-destructive/10"
                    title="Delete benefit"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            );
          })}

          {(!settings.packageBenefits || settings.packageBenefits.length === 0) && (
            <div className="text-center py-6 border border-dashed border-border/40 rounded-lg font-mono">
              <Gift className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
              <p className="text-xs font-medium text-muted-foreground">No extra benefits added yet.</p>
            </div>
          )}
        </div>
      </div>

    </div>

    <DialogFooter className="pt-4 border-t border-border/40">
      <Button onClick={() => setIsBenefitsDialogOpen(false)} className="rounded-lg bg-primary text-primary-foreground font-semibold font-mono text-xs h-8 px-4">
        Done
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>

{/* UK Statutory Minimums Comparison Dialog */}
<Dialog open={isMinimumsDialogOpen} onOpenChange={setIsMinimumsDialogOpen}>
  <DialogContent className="sm:rounded-lg border border-border/40 bg-card max-w-lg max-h-[85dvh] overflow-y-auto p-6">
    <DialogHeader>
      <DialogTitle className="text-sm font-mono uppercase tracking-wider font-semibold text-foreground flex items-center gap-2">
        <TrendingUp className="w-4 h-4 text-positive" aria-hidden="true" /> Compared to UK Minimums
      </DialogTitle>
      <DialogDescription className="text-xs font-mono text-muted-foreground">
        Your pay, pension and leave against UK statutory minimums.
      </DialogDescription>
    </DialogHeader>

    {(() => {
      const UK_MIN_HOLIDAYS = 20; // 28 days incl. 8 bank holidays
      const UK_MIN_EMPLOYER_PENSION_PCT = 3;
      const UK_MIN_TOTAL_PENSION_PCT = 8;
      const UK_NLW_2026_HOURLY = 12.71;
      const workingDaysPerYear = 260;
      const hoursPerDay = settings.workingHoursPerDay || 7.5;
      const dayRate = settings.grossSalary / workingDaysPerYear;
      const hourlyRate = dayRate / hoursPerDay;

      const extraLeaveDays = Math.max(0, settings.workHolidays - UK_MIN_HOLIDAYS);
      const extraLeaveValue = extraLeaveDays * dayRate;

      const extraEmployerPct = Math.max(0, settings.employerPensionPercent - UK_MIN_EMPLOYER_PENSION_PCT);
      const extraEmployerValue = (settings.grossSalary * extraEmployerPct) / 100;
      const totalPensionPct = settings.personalPensionPercent + settings.employerPensionPercent;

      const hourlyMultiple = hourlyRate / UK_NLW_2026_HOURLY;
      const annualNlw = UK_NLW_2026_HOURLY * hoursPerDay * workingDaysPerYear;
      const aboveNlwAnnual = Math.max(0, settings.grossSalary - annualNlw);
      const combinedExtras = extraLeaveValue + extraEmployerValue;

      return (
        <div className="space-y-4 pt-2 font-mono">
          <div className="rounded-lg border border-border/30 bg-muted/20 p-4">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
              Extra Leave + Employer Pension Above Minimum
            </span>
            <span className="mt-1 block text-xl font-bold text-positive tabular-nums">
              +{formatGBP(combinedExtras)}
              <span className="text-xs font-normal text-muted-foreground ml-2">/ year</span>
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              Value of extra leave and employer pension.
            </span>
          </div>

          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4 rounded-lg border border-border/40 bg-card/40 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <span className="block text-xs font-semibold text-foreground">Paid Annual Leave</span>
                <p className="text-xs text-muted-foreground">
                  {settings.workHolidays} days vs {UK_MIN_HOLIDAYS} minimum (28 with bank holidays), at {formatGBP(dayRate)}/day.
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <span className="block text-xs font-bold text-positive whitespace-nowrap">
                  {extraLeaveDays > 0 ? `+${extraLeaveDays} days` : 'At minimum'}
                </span>
                {extraLeaveDays > 0 && (
                  <span className="block text-xs text-muted-foreground whitespace-nowrap">
                    +{formatGBP(extraLeaveValue)}/yr
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-start justify-between gap-4 rounded-lg border border-border/40 bg-card/40 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <span className="block text-xs font-semibold text-foreground">Workplace Pension</span>
                <p className="text-xs text-muted-foreground">
                  Employer puts in {settings.employerPensionPercent}% vs {UK_MIN_EMPLOYER_PENSION_PCT}% minimum ({totalPensionPct}% combined vs {UK_MIN_TOTAL_PENSION_PCT}% total).
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <span className="block text-xs font-bold text-positive whitespace-nowrap">
                  {extraEmployerPct > 0 ? `+${extraEmployerPct}% employer` : 'At minimum'}
                </span>
                {extraEmployerPct > 0 && (
                  <span className="block text-xs text-muted-foreground whitespace-nowrap">
                    +{formatGBP(extraEmployerValue)}/yr
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-start justify-between gap-4 rounded-lg border border-border/40 bg-card/40 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <span className="block text-xs font-semibold text-foreground">Hourly Pay vs Living Wage</span>
                <p className="text-xs text-muted-foreground">
                  National Living Wage (21+, 2026/27): {formatGBP(UK_NLW_2026_HOURLY)}/hr, {formatGBP(annualNlw)}/yr at {hoursPerDay}h/day. You are {formatGBP(aboveNlwAnnual)}/yr above.
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <span className="block text-xs font-bold text-positive whitespace-nowrap">
                  {hourlyMultiple.toFixed(2)}×
                </span>
                <span className="block text-xs text-muted-foreground whitespace-nowrap">
                  {formatGBP(hourlyRate)}/hr
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    })()}

    <DialogFooter className="pt-4 border-t border-border/40">
      <Button onClick={() => setIsMinimumsDialogOpen(false)} className="rounded-lg bg-primary text-primary-foreground font-semibold font-mono text-xs h-8 px-4">
        Done
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
      {deleteDialog}
    </>
  );
}
