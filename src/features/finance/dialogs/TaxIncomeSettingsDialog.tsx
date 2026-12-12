import React, { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  DollarSign,
  Calendar,
  Sliders,
  ChevronDown,
  Trash2,
  Plus,
  ShieldAlert,
  Briefcase,
  Undo2,
  Loader2,
  Check,
  Gift,
  Clock
} from 'lucide-react';
import { useFinanceData } from '../FinanceDataContext';
import { useFinanceTotals } from '../useFinanceTotals';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import {
  formatNumberInput,
  parseFormattedFloat,
  parseFormattedInt,
  formatGBP
} from '@/features/finance/utils/calculations';
import {
  ALL_SAVINGS_IDS,
  createDefaultFinanceSettings,
  createEmptyTaxConfig,
  currentTaxYear,
  DEFAULT_BIWEEKLY_ANCHOR,
  DEFAULT_RECURRING_TEMPLATES,
  DEFAULT_CATEGORY_TEMPLATES,
  MONTH_NAMES,
  SAVINGS_PRESETS
} from '../finance-defaults';
import {
  BIRTHDAY_LEAVE_RULES,
  BIRTHDAY_LEAVE_RULE_LABELS,
  allowanceFromTaxCode,
  getDaysInMonth,
  normalizeLeavePolicy,
  type BirthdayLeaveRule,
  type BuyLeaveWindow,
  type LeavePolicy,
} from '@/lib/finance';
import type { FinanceSettings, TaxConfig, RecurringTemplate, CreditBureauConfig } from '../finance-types';
import { supabase } from '@/integrations/supabase/client';

interface TaxIncomeSettingsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenBenefits?: () => void;
}

export function TaxIncomeSettingsDialog({
  isOpen,
  onOpenChange,
  onOpenBenefits
}: TaxIncomeSettingsDialogProps) {
  const {
    settings,
    setSettings,
    taxConfig,
    setTaxConfig,
    resetTaxConfigs,
    recurringTemplates,
    setRecurringTemplates,
    creditBureaus,
    setCreditBureaus,
    databaseDefaults,
    setDefaultBudgetCategories,
    saveDataToSupabase,
    savingDb,
    setSavingDb,
    fetchingHolidays,
    profileId,
    fetchSupabaseData
  } = useFinanceData();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { results } = useFinanceTotals();
  const { isAdmin } = useAuth();
  const { toast } = useToast();

  // 2020 through currentTaxYear() + 6, plus whatever the loaded settings carry
  // even if it falls outside that range -- a stored year should stay selectable.
  const taxYearOptions = useMemo(() => {
    const years = new Set<number>();
    for (let y = 2020; y <= currentTaxYear() + 6; y++) years.add(y);
    years.add(settings.taxYear);
    return Array.from(years).sort((a, b) => a - b);
  }, [settings.taxYear]);

  // Form Draft States for Configuration Editor
  const [draftTaxConfig, setDraftTaxConfig] = useState<TaxConfig>(taxConfig);
  const [draftRecurringTemplates, setDraftRecurringTemplates] = useState<RecurringTemplate[]>(recurringTemplates);
  const [draftCreditBureaus, setDraftCreditBureaus] = useState<CreditBureauConfig[]>(creditBureaus);
  const [draftActiveSavingsTypes, setDraftActiveSavingsTypes] = useState<string[]>([]);
  const [expandedSection, setExpandedSection] = useState<'none' | 'tax' | 'recurring' | 'bureaus' | 'savings'>('none');

  // Config settings form inputs
  const [grossInput, setGrossInput] = useState(formatNumberInput(settings.grossSalary));
  const [personalPensionInput, setPersonalPensionInput] = useState(settings.personalPensionPercent.toString());
  const [employerPensionInput, setEmployerPensionInput] = useState(settings.employerPensionPercent.toString());
  const [taxCodeInput, setTaxCodeInput] = useState(settings.taxCode);
  const [allowanceInput, setAllowanceInput] = useState(formatNumberInput(settings.personalAllowance));
  const [weekendsInput, setWeekendsInput] = useState(settings.weekends.toString());
  const [bankHolsInput, setBankHolsInput] = useState(settings.bankHolidays.toString());
  const [workHolsInput, setWorkHolsInput] = useState(settings.workHolidays.toString());
  const [hoursInput, setHoursInput] = useState(settings.workingHoursPerDay.toString());
  const [payDayInput, setPayDayInput] = useState((settings.payDayOfMonth || 25).toString());
  const [paydaySchedule, setPaydaySchedule] = useState<FinanceSettings['paydaySchedule']>(settings.paydaySchedule || 'monthly_date');
  const [paydayWeekday, setPaydayWeekday] = useState<number>(settings.paydayWeekday !== undefined ? settings.paydayWeekday : 5);
  const [paydayBiweeklyAnchor, setPaydayBiweeklyAnchor] = useState<string>(settings.paydayBiweeklyAnchor || DEFAULT_BIWEEKLY_ANCHOR);
  const [birthdayLeaveEnabled, setBirthdayLeaveEnabled] = useState<boolean>(Boolean(settings.birthdayLeaveEnabled));
  const [birthdayLeaveRule, setBirthdayLeaveRule] = useState<BirthdayLeaveRule>(settings.birthdayLeaveRule || 'within_week');
  const [birthdayDayInput, setBirthdayDayInput] = useState<string>(settings.birthdayDay ? String(settings.birthdayDay) : '');
  const [birthdayMonthInput, setBirthdayMonthInput] = useState<string>(settings.birthdayMonth ? String(settings.birthdayMonth) : 'none');
  const [leavePolicy, setLeavePolicy] = useState<LeavePolicy>(() => normalizeLeavePolicy(settings.leavePolicy));

  useEffect(() => {
    if (isOpen) {
      setDraftTaxConfig(taxConfig);
      setDraftRecurringTemplates(recurringTemplates);
      setDraftCreditBureaus(creditBureaus);
      setDraftActiveSavingsTypes(settings.activeSavingsTypes || ALL_SAVINGS_IDS);
      setExpandedSection('none');
      setGrossInput(formatNumberInput(settings.grossSalary));
      setPersonalPensionInput(settings.personalPensionPercent.toString());
      setEmployerPensionInput(settings.employerPensionPercent.toString());
      setTaxCodeInput(settings.taxCode);
      setAllowanceInput(formatNumberInput(settings.personalAllowance));
      setWeekendsInput(settings.weekends.toString());
      setBankHolsInput(settings.bankHolidays.toString());
      setWorkHolsInput(settings.workHolidays.toString());
      setHoursInput(settings.workingHoursPerDay.toString());
      setPayDayInput((settings.payDayOfMonth || 25).toString());
      setPaydaySchedule(settings.paydaySchedule || 'monthly_date');
      setPaydayWeekday(settings.paydayWeekday !== undefined ? settings.paydayWeekday : 5);
      setPaydayBiweeklyAnchor(settings.paydayBiweeklyAnchor || DEFAULT_BIWEEKLY_ANCHOR);
      setBirthdayLeaveEnabled(Boolean(settings.birthdayLeaveEnabled));
      setBirthdayLeaveRule(settings.birthdayLeaveRule || 'within_week');
      setBirthdayDayInput(settings.birthdayDay ? String(settings.birthdayDay) : '');
      setBirthdayMonthInput(settings.birthdayMonth ? String(settings.birthdayMonth) : 'none');
      setLeavePolicy(normalizeLeavePolicy(settings.leavePolicy));
    }
  }, [isOpen, taxConfig, recurringTemplates, creditBureaus, settings]);

  const handleTaxCodeChange = (code: string) => {
    setTaxCodeInput(code);
    const parsed = allowanceFromTaxCode(code);
    if (parsed) setAllowanceInput(formatNumberInput(parsed.allowance));
  };
  const taxCodeNonCumulative = allowanceFromTaxCode(taxCodeInput)?.nonCumulative ?? false;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();

    const newGross = parseFormattedFloat(grossInput);
    const newPersonalPension = parseFloat(personalPensionInput);
    const newEmployerPension = parseFloat(employerPensionInput);
    const newAllowance = parseFormattedFloat(allowanceInput);
    const newWeekends = parseInt(weekendsInput, 10);
    const newBankHols = parseInt(bankHolsInput, 10);
    const newWorkHols = parseInt(workHolsInput, 10);
    const newHours = parseFloat(hoursInput);

    if (isNaN(newGross) || newGross < 0) {
      toast({ title: 'Invalid Salary', description: 'Please enter a valid gross salary.', variant: 'destructive' });
      return;
    }
    if (isNaN(newPersonalPension) || newPersonalPension < 0 || newPersonalPension > 100) {
      toast({ title: 'Invalid Pension', description: 'Personal pension contribution must be 0% - 100%.', variant: 'destructive' });
      return;
    }
    if (isNaN(newEmployerPension) || newEmployerPension < 0 || newEmployerPension > 100) {
      toast({ title: 'Invalid Pension', description: 'Employer pension contribution must be 0% - 100%.', variant: 'destructive' });
      return;
    }
    if (isNaN(newAllowance) || newAllowance < 0) {
      toast({ title: 'Invalid Allowance', description: 'Personal allowance must be a positive number.', variant: 'destructive' });
      return;
    }
    if (isNaN(newWeekends) || newWeekends < 0 || newWeekends > 365) {
      toast({ title: 'Invalid Days', description: 'Weekends must be 0 - 365 days.', variant: 'destructive' });
      return;
    }
    if (isNaN(newHours) || newHours <= 0 || newHours > 24) {
      toast({ title: 'Invalid Hours', description: 'Working hours must be 0.1 - 24 hours/day.', variant: 'destructive' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draftTaxConfig.effectiveFrom)) {
      toast({ title: 'Invalid rate date', description: 'Choose the first date these tax rates apply.', variant: 'destructive' });
      return;
    }

    let newPayDay = parseInt(payDayInput, 10);
    if (paydaySchedule === 'monthly_date') {
      if (isNaN(newPayDay) || newPayDay < 1 || newPayDay > 31) {
        toast({ title: 'Invalid Payday', description: 'Pay day of month must be between 1 and 31.', variant: 'destructive' });
        return;
      }
    } else {
      if (isNaN(newPayDay) || newPayDay < 1 || newPayDay > 31) {
        newPayDay = 25; // default fallback
      }
    }

    // Additional biweekly anchor validation
    if (paydaySchedule === 'biweekly' && !paydayBiweeklyAnchor) {
      toast({ title: 'Invalid Anchor Date', description: 'Please select a reference anchor date for the bi-weekly schedule.', variant: 'destructive' });
      return;
    }

    const parsedBdayDay = birthdayDayInput.trim() ? parseInt(birthdayDayInput.trim(), 10) : null;
    const parsedBdayMonth = birthdayMonthInput !== 'none' ? parseInt(birthdayMonthInput, 10) : null;

    if ((parsedBdayDay !== null && parsedBdayMonth === null) || (parsedBdayDay === null && parsedBdayMonth !== null)) {
      toast({ title: 'Incomplete Birthday Date', description: 'Please provide both day (DD) and month (MM) for your birthday, or clear both.', variant: 'destructive' });
      return;
    }
    if (parsedBdayDay !== null && parsedBdayMonth !== null) {
      if (isNaN(parsedBdayMonth) || parsedBdayMonth < 1 || parsedBdayMonth > 12) {
        toast({ title: 'Invalid Birthday Month', description: 'Month must be between 1 and 12.', variant: 'destructive' });
        return;
      }
      const maxDays = getDaysInMonth(2024, parsedBdayMonth - 1);
      if (isNaN(parsedBdayDay) || parsedBdayDay < 1 || parsedBdayDay > maxDays) {
        toast({ title: 'Invalid Birthday Day', description: `Day must be between 1 and ${maxDays} for ${MONTH_NAMES[parsedBdayMonth - 1]}.`, variant: 'destructive' });
        return;
      }
    }

    const updatedSettings: FinanceSettings = {
      ...settings,
      grossSalary: newGross,
      personalPensionPercent: newPersonalPension,
      employerPensionPercent: newEmployerPension,
      taxCode: taxCodeInput.trim() || '1257L',
      personalAllowance: newAllowance,
      weekends: newWeekends,
      bankHolidays: newBankHols,
      workHolidays: newWorkHols,
      workingHoursPerDay: newHours,
      payDayOfMonth: newPayDay,
      paydaySchedule,
      paydayWeekday,
      paydayBiweeklyAnchor,
      activeSavingsTypes: draftActiveSavingsTypes,
      birthdayLeaveEnabled,
      birthdayLeaveRule,
      birthdayMonth: parsedBdayMonth,
      birthdayDay: parsedBdayDay,
      leavePolicy: normalizeLeavePolicy(leavePolicy),
    };

    setSettings(updatedSettings);
    setTaxConfig(draftTaxConfig);
    setRecurringTemplates(draftRecurringTemplates);
    setCreditBureaus(draftCreditBureaus);

    setSavingDb(true);
    try {
      await Promise.all([
        saveDataToSupabase('settings', updatedSettings),
        saveDataToSupabase('tax_config', draftTaxConfig),
        saveDataToSupabase('recurring_templates', draftRecurringTemplates),
        saveDataToSupabase('credit_bureaus', draftCreditBureaus)
      ]);
      toast({ title: 'Settings Saved', description: 'Configurations synchronized with Supabase.' });
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      toast({ title: 'Local Save Only', description: 'Failed to sync with Supabase, saved to browser cache.', variant: 'destructive' });
      onOpenChange(false);
    } finally {
      setSavingDb(false);
    }
  };

  const handleResetDefaults = () => askDelete({
    title: 'Reset settings to defaults?',
    description: 'Tax and income settings and holidays for this profile, plus the shared tax rates, recurring templates, credit bureaus, holiday defaults and budget presets, go back to their defaults. Accounts, transactions, budget, bills and goals are not touched.',
    confirmLabel: 'Reset',
    onConfirm: performResetDefaults,
  });

  const performResetDefaults = async () => {
    const defaultSettings: FinanceSettings = databaseDefaults.settings || createDefaultFinanceSettings(ALL_SAVINGS_IDS);
    const defaultTaxConfig: TaxConfig = databaseDefaults.tax_config || createEmptyTaxConfig();
    const defaultRecurringTemplates = databaseDefaults.recurring_templates?.length
      ? databaseDefaults.recurring_templates
      : DEFAULT_RECURRING_TEMPLATES;
    const defaultCreditBureaus = databaseDefaults.credit_bureaus || [];
    const defaultCategoryTemplates = databaseDefaults.default_budget_categories?.length
      ? databaseDefaults.default_budget_categories
      : DEFAULT_CATEGORY_TEMPLATES;

    setSettings(defaultSettings);
    resetTaxConfigs(defaultTaxConfig);
    setDraftTaxConfig(defaultTaxConfig);
    setDraftRecurringTemplates(defaultRecurringTemplates);
    setDraftCreditBureaus(defaultCreditBureaus);
    setDraftActiveSavingsTypes(defaultSettings.activeSavingsTypes || ALL_SAVINGS_IDS);
    setDefaultBudgetCategories(defaultCategoryTemplates);

    setGrossInput(formatNumberInput(defaultSettings.grossSalary));
    setPersonalPensionInput(defaultSettings.personalPensionPercent.toString());
    setEmployerPensionInput(defaultSettings.employerPensionPercent.toString());
    setTaxCodeInput(defaultSettings.taxCode);
    setAllowanceInput(formatNumberInput(defaultSettings.personalAllowance));
    setWeekendsInput(defaultSettings.weekends.toString());
    setBankHolsInput(defaultSettings.bankHolidays.toString());
    setWorkHolsInput(defaultSettings.workHolidays.toString());
    setHoursInput(defaultSettings.workingHoursPerDay.toString());
    setPayDayInput((defaultSettings.payDayOfMonth || 25).toString());
    setPaydaySchedule(defaultSettings.paydaySchedule || 'monthly_date');
    setPaydayWeekday(defaultSettings.paydayWeekday !== undefined ? defaultSettings.paydayWeekday : 5);
    setPaydayBiweeklyAnchor(defaultSettings.paydayBiweeklyAnchor || DEFAULT_BIWEEKLY_ANCHOR);
    setBirthdayLeaveEnabled(Boolean(defaultSettings.birthdayLeaveEnabled));
    setBirthdayLeaveRule(defaultSettings.birthdayLeaveRule || 'within_week');
    setBirthdayDayInput(defaultSettings.birthdayDay ? String(defaultSettings.birthdayDay) : '');
    setBirthdayMonthInput(defaultSettings.birthdayMonth ? String(defaultSettings.birthdayMonth) : 'none');
    setLeavePolicy(normalizeLeavePolicy(defaultSettings.leavePolicy));

    if (isAdmin) {
      try {
        if (!profileId) throw new Error('No profile loaded');
        // Only what this dialog edits. Settings and holidays are this
        // profile's; the reference tables carry no profile_id and are shared.
        // The ledger (accounts, transactions, budget, bills, goals) is never
        // cleared from here: it used to be, for every profile, in one click.
        const profileTables = ['finance_settings', 'finance_user_holidays'];
        const referenceTables = [
          'finance_tax_configs', 'finance_recurring_templates',
          'finance_credit_bureaus', 'finance_holiday_defaults', 'finance_budget_presets'
        ];
        const deleteResults = await Promise.all([
          ...profileTables.map(t => supabase.from(t as 'finance_settings').delete().eq('is_default', false).eq('profile_id', profileId)),
          ...referenceTables.map(t => supabase.from(t as 'finance_settings').delete().eq('is_default', false)),
        ]);
        const failed = deleteResults.find(r => r.error);
        if (failed?.error) throw failed.error;
        // Reload so nothing on screen still shows a deleted row, which the
        // next save would otherwise write straight back.
        await fetchSupabaseData();
        toast({ title: 'Reset successful', description: 'Database and local configurations reverted to defaults.' });
      } catch (err) {
        console.error('Failed to reset custom database records:', err);
        toast({ title: 'Local Reset successful', description: 'Returned configurations to default values. Failed to clear database.', variant: 'destructive' });
      }
    } else {
      toast({ title: 'Reset successful', description: 'Returned configurations to default values.' });
    }
  };

  return (
    <>
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      {/* Focus the dialog, not its first field: that is the salary, and a
          focused number field shows its value while figures are hidden. */}
      <DialogContent
        onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        className="!flex !flex-col sm:rounded-lg border border-border/40 bg-card font-mono w-[calc(100vw-1.5rem)] sm:w-full max-w-2xl lg:max-w-3xl max-h-[90dvh] gap-0 p-0 overflow-hidden shadow-none"
      >
        <DialogHeader className="px-4 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-border/40 text-left shrink-0">
          <DialogTitle className="font-mono text-base font-bold tracking-tight text-foreground">Tax & Income Settings</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground font-mono">
            Salary, pension, tax code, and working day parameters.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSaveSettings} className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted/20 border border-border/30">
                  <DollarSign className="h-3.5 w-3.5 text-primary" />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">Salary & Pension</h3>
                  <p className="text-xs text-muted-foreground">Core income and contribution settings</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="grossSalary" className="text-xs font-medium text-muted-foreground">Annual gross salary</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">£</span>
                    <Input
                      id="grossSalary"
                      type="text"
                      inputMode="decimal"
                      value={grossInput}
                      onChange={(e) => setGrossInput(formatNumberInput(e.target.value))}
                      className="rounded-lg h-9 pl-7 border border-border/40 bg-background/50 font-mono text-xs"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="paydaySchedule" className="text-xs font-medium text-muted-foreground">Payday schedule</Label>
                  <Select
                    value={paydaySchedule}
                    onValueChange={(val) => setPaydaySchedule(val as FinanceSettings['paydaySchedule'])}
                  >
                    <SelectTrigger id="paydaySchedule" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                      <SelectValue placeholder="Select schedule..." />
                    </SelectTrigger>
                    <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                      <SelectItem value="monthly_date">Monthly on specific date</SelectItem>
                      <SelectItem value="last_working_day">Last working day of month</SelectItem>
                      <SelectItem value="last_friday">Last Friday of month</SelectItem>
                      <SelectItem value="biweekly">Every 2 weeks (Bi-weekly)</SelectItem>
                      <SelectItem value="weekly">Every week (Weekly)</SelectItem>
                      <SelectItem value="semimonthly">Semi-monthly (15th & Last working day)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {paydaySchedule === 'monthly_date' && (
                  <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
                    <Label htmlFor="payDay" className="text-xs font-medium text-muted-foreground">Scheduled payday (day of month)</Label>
                    <Input
                      id="payDay"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="31"
                      value={payDayInput}
                      onChange={(e) => setPayDayInput(e.target.value)}
                      className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs"
                      required
                    />
                  </div>
                )}

                {paydaySchedule === 'weekly' && (
                  <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
                    <Label htmlFor="paydayWeekday" className="text-xs font-medium text-muted-foreground">Weekly payday</Label>
                    <Select
                      value={paydayWeekday.toString()}
                      onValueChange={(val) => setPaydayWeekday(parseInt(val, 10))}
                    >
                      <SelectTrigger id="paydayWeekday" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                        <SelectValue placeholder="Select day..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                        <SelectItem value="1">Monday</SelectItem>
                        <SelectItem value="2">Tuesday</SelectItem>
                        <SelectItem value="3">Wednesday</SelectItem>
                        <SelectItem value="4">Thursday</SelectItem>
                        <SelectItem value="5">Friday</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {paydaySchedule === 'biweekly' && (
                  <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
                    <Label htmlFor="biweeklyAnchor" className="text-xs font-medium text-muted-foreground">Reference anchor payday</Label>
                    <Input
                      id="biweeklyAnchor"
                      type="date"
                      value={paydayBiweeklyAnchor}
                      onChange={(e) => setPaydayBiweeklyAnchor(e.target.value)}
                      className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs"
                      required
                    />
                    <p className="text-xs text-muted-foreground">A known past or future payday to establish the 14-day cycle cadence.</p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="pensionType" className="text-xs font-medium text-muted-foreground">Pension arrangement</Label>
                    <Select
                      value={settings.pensionType}
                      onValueChange={(val) => setSettings({ ...settings, pensionType: val as FinanceSettings['pensionType'] })}
                    >
                      <SelectTrigger id="pensionType" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                        <SelectValue placeholder="Select type..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                        <SelectItem value="net_pay">Net pay (pre-tax deduction)</SelectItem>
                        <SelectItem value="salary_sacrifice">Salary sacrifice</SelectItem>
                        <SelectItem value="relief_at_source">Relief at source (post-tax)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="studentLoanPlan" className="text-xs font-medium text-muted-foreground">Student loan plan</Label>
                    <Select
                      value={settings.studentLoanPlan}
                      onValueChange={(val) => setSettings({ ...settings, studentLoanPlan: val as FinanceSettings['studentLoanPlan'] })}
                    >
                      <SelectTrigger id="studentLoanPlan" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                        <SelectValue placeholder="Select plan..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                        <SelectItem value="none">No student loan</SelectItem>
                        <SelectItem value="plan1">Plan 1 (pre-2012)</SelectItem>
                        <SelectItem value="plan2">Plan 2 (post-2012)</SelectItem>
                        <SelectItem value="plan4">Plan 4 (Scotland)</SelectItem>
                        <SelectItem value="plan5">Plan 5 (post-2023)</SelectItem>
                        <SelectItem value="postgrad">Postgraduate loan</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="personalPension" className="text-xs font-medium text-muted-foreground">Personal contribution</Label>
                    <div className="relative">
                      <Input
                        id="personalPension"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100"
                        step="0.1"
                        value={personalPensionInput}
                        onChange={(e) => setPersonalPensionInput(e.target.value)}
                        className="rounded-lg h-9 pr-7 border border-border/40 bg-background/50 font-mono text-xs"
                        required
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="employerPension" className="text-xs font-medium text-muted-foreground">Employer contribution</Label>
                    <div className="relative">
                      <Input
                        id="employerPension"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100"
                        step="0.1"
                        value={employerPensionInput}
                        onChange={(e) => setEmployerPensionInput(e.target.value)}
                        className="rounded-lg h-9 pr-7 border border-border/40 bg-background/50 font-mono text-xs"
                        required
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-muted/20 border border-border/30 rounded-lg flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-foreground flex items-center gap-2">
                      <Gift className="w-3.5 h-3.5 text-primary" /> Benefits & Package Perks
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {settings.packageBenefits?.length ? `${settings.packageBenefits.length} active additions (${formatGBP(results.totalBenefitsValue)}/yr)` : 'No custom benefits added yet'}
                    </p>
                  </div>
                  {onOpenBenefits && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onOpenBenefits}
                      className="h-7 rounded-lg text-xs gap-2 border border-border/40 bg-background/60 hover:bg-muted/30 font-mono"
                    >
                      <Gift className="w-3 h-3 text-primary" /> Manage Perks
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="taxCode" className="text-xs font-medium text-muted-foreground">Tax code</Label>
                    <Input
                      id="taxCode"
                      type="text"
                      value={taxCodeInput}
                      onChange={(e) => handleTaxCodeChange(e.target.value)}
                      className="rounded-lg h-9 border border-border/40 bg-background/50 uppercase font-mono text-xs"
                      placeholder="1257L"
                      required
                    />
                    {taxCodeNonCumulative && (
                      <p className="text-xs text-muted-foreground">
                        X, M1 or W1: each month is taxed on its own. Steady pay comes out the same; a year with a pay
                        change can overpay until HMRC moves you back to a cumulative code.
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="allowance" className="text-xs font-medium text-muted-foreground">Personal allowance override</Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">£</span>
                      <Input
                        id="allowance"
                        type="text"
                        inputMode="numeric"
                        value={allowanceInput}
                        onChange={(e) => setAllowanceInput(formatNumberInput(e.target.value))}
                        className="rounded-lg h-9 pl-7 border border-border/40 bg-background/50 font-mono text-xs"
                        required
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-4 pt-2 border-t border-border/40">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted/20 border border-border/30">
                  <Calendar className="h-3.5 w-3.5 text-primary" />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">Working days</h3>
                  <p className="text-xs text-muted-foreground">Region, tax year, leave, and hours</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="ukRegion" className="text-xs font-medium text-muted-foreground">UK region</Label>
                    <Select
                      value={settings.ukRegion}
                      onValueChange={(val) => setSettings({ ...settings, ukRegion: val as FinanceSettings['ukRegion'] })}
                    >
                      <SelectTrigger id="ukRegion" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                        <SelectValue placeholder="Select region..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                        <SelectItem value="england-and-wales">England & Wales</SelectItem>
                        <SelectItem value="scotland">Scotland</SelectItem>
                        <SelectItem value="northern-ireland">Northern Ireland</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="taxYear" className="text-xs font-medium text-muted-foreground">Tax year</Label>
                    <Select
                      value={settings.taxYear.toString()}
                      onValueChange={(val) => setSettings({ ...settings, taxYear: parseInt(val, 10) })}
                    >
                      <SelectTrigger id="taxYear" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                        <SelectValue placeholder="Select year..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                        {taxYearOptions.map(year => (
                          <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border/30 bg-muted/20 px-3 py-2">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Weekends</p>
                    <p className="mt-1 text-xs font-mono font-semibold text-foreground">
                      {settings.weekends}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">days</span>
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/30 bg-muted/20 px-3 py-2">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      Bank holidays
                      {fetchingHolidays && <Loader2 className="h-3 w-3 animate-spin" />}
                    </p>
                    <p className="mt-1 text-xs font-mono font-semibold text-foreground">
                      {settings.bankHolidays}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">days</span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="workHolidays" className="text-xs font-medium text-muted-foreground">Annual work leave</Label>
                    <Input
                      id="workHolidays"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="365"
                      value={workHolsInput}
                      onChange={(e) => setWorkHolsInput(e.target.value)}
                      className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="hours" className="text-xs font-medium text-muted-foreground">Hours per day</Label>
                    <Input
                      id="hours"
                      type="number"
                      inputMode="decimal"
                      min="0.1"
                      max="24"
                      step="0.1"
                      value={hoursInput}
                      onChange={(e) => setHoursInput(e.target.value)}
                      className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs"
                      required
                    />
                  </div>
                </div>

                {/* Birthday Day Off Benefit */}
                <div className="rounded-lg border border-border/30 bg-muted/20 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <Label htmlFor="birthdayLeaveEnabled" className="text-xs font-semibold text-foreground flex items-center gap-2">
                        <span aria-hidden="true">🎂</span> Birthday Day Off Benefit
                      </Label>
                      <p id="birthdayLeaveEnabled-hint" className="text-xs text-muted-foreground">
                        +1 paid leave day for your birthday that does not deduct from your annual work leave
                      </p>
                    </div>
                    <Switch
                      id="birthdayLeaveEnabled"
                      checked={birthdayLeaveEnabled}
                      onCheckedChange={setBirthdayLeaveEnabled}
                      aria-describedby="birthdayLeaveEnabled-hint"
                    />
                  </div>

                  {birthdayLeaveEnabled && (
                    <div className="space-y-3 pt-2 border-t border-border/30">
                      <div className="space-y-2">
                        <Label htmlFor="birthdayLeaveRule" className="text-xs font-medium text-muted-foreground">Usage window rule</Label>
                        <Select
                          value={birthdayLeaveRule}
                          onValueChange={(val) => setBirthdayLeaveRule(val as BirthdayLeaveRule)}
                        >
                          <SelectTrigger id="birthdayLeaveRule" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                            <SelectValue placeholder="Select rule..." />
                          </SelectTrigger>
                          <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                            {BIRTHDAY_LEAVE_RULES.map(rule => (
                              <SelectItem key={rule} value={rule}>
                                {BIRTHDAY_LEAVE_RULE_LABELS[rule].label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {BIRTHDAY_LEAVE_RULE_LABELS[birthdayLeaveRule].description}
                        </p>
                      </div>

                      <div role="group" aria-labelledby="birthdayDate-label" className="space-y-2">
                        <p id="birthdayDate-label" className="text-xs font-medium leading-snug text-muted-foreground">
                          Birthday Date (UK format: Day / Month)
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label htmlFor="birthdayDay" className="text-xs text-muted-foreground">Day (DD)</Label>
                            <Input
                              id="birthdayDay"
                              type="number"
                              inputMode="numeric"
                              min="1"
                              max="31"
                              placeholder="e.g. 15"
                              value={birthdayDayInput}
                              onChange={(e) => setBirthdayDayInput(e.target.value)}
                              className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="birthdayMonth" className="text-xs text-muted-foreground">Month</Label>
                            <Select
                              value={birthdayMonthInput}
                              onValueChange={setBirthdayMonthInput}
                            >
                              <SelectTrigger id="birthdayMonth" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                                <SelectValue placeholder="Month..." />
                              </SelectTrigger>
                              <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                                <SelectItem value="none">Not set</SelectItem>
                                {MONTH_NAMES.map((mName, idx) => {
                                  const mNum = idx + 1;
                                  const padM = String(mNum).padStart(2, '0');
                                  return (
                                    <SelectItem key={mNum} value={String(mNum)}>
                                      {padM} — {mName}
                                    </SelectItem>
                                  );
                                })}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Employer Leave Policy (Leave year, Carry-over, Buy leave) */}
                <div className="rounded-lg border border-border/30 bg-muted/20 p-4 space-y-4">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Leave year, carry-over &amp; buying days</p>
                    <p className="text-xs text-muted-foreground">
                      Employer rules used by the leave optimiser across year boundaries
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="leaveYearStartMonth" className="text-xs font-medium text-muted-foreground">Leave year starts</Label>
                    <Select
                      value={String(leavePolicy.leaveYearStartMonth)}
                      onValueChange={(val) => setLeavePolicy(p => ({ ...p, leaveYearStartMonth: parseInt(val, 10) || 1 }))}
                    >
                      <SelectTrigger id="leaveYearStartMonth" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                        <SelectValue placeholder="Select start month..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                        {MONTH_NAMES.map((mName, idx) => {
                          const mNum = idx + 1;
                          const suffix = mNum === 1 ? ' (Calendar year)' : mNum === 4 ? ' (UK tax / NHS year)' : mNum === 9 ? ' (Academic year)' : '';
                          return (
                            <SelectItem key={mNum} value={String(mNum)}>
                              {mName}{suffix}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="maxCarryOverDays" className="text-xs font-medium text-muted-foreground">Max carry-over days</Label>
                      <Input
                        id="maxCarryOverDays"
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max="60"
                        value={leavePolicy.maxCarryOverDays}
                        onChange={(e) => setLeavePolicy(p => ({ ...p, maxCarryOverDays: Math.max(0, Math.min(60, parseInt(e.target.value, 10) || 0)) }))}
                        className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="carryOverExpiryMonth" className="text-xs font-medium text-muted-foreground">Carry-over expires end of</Label>
                      <Select
                        value={leavePolicy.carryOverExpiryMonth ? String(leavePolicy.carryOverExpiryMonth) : 'none'}
                        onValueChange={(val) => setLeavePolicy(p => ({ ...p, carryOverExpiryMonth: val === 'none' ? null : parseInt(val, 10) }))}
                        disabled={leavePolicy.maxCarryOverDays === 0}
                      >
                        <SelectTrigger id="carryOverExpiryMonth" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                          <SelectValue placeholder="No expiry" />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                          <SelectItem value="none">No expiry</SelectItem>
                          {MONTH_NAMES.map((mName, idx) => (
                            <SelectItem key={idx + 1} value={String(idx + 1)}>
                              End of {mName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border/30 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <Label htmlFor="canBuyLeave" className="text-xs font-semibold text-foreground">
                          Can buy extra leave
                        </Label>
                        <p id="canBuyLeave-hint" className="text-xs text-muted-foreground">
                          Recommend buying days when they unlock high-value breaks, with take-home cost
                        </p>
                      </div>
                      <Switch
                        id="canBuyLeave"
                        checked={leavePolicy.canBuyLeave}
                        onCheckedChange={(checked) => setLeavePolicy(p => ({ ...p, canBuyLeave: checked }))}
                        aria-describedby="canBuyLeave-hint"
                      />
                    </div>

                    {leavePolicy.canBuyLeave && (
                      <div className="space-y-3 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label htmlFor="maxBuyDays" className="text-xs font-medium text-muted-foreground">Max days to buy</Label>
                            <Input
                              id="maxBuyDays"
                              type="number"
                              inputMode="numeric"
                              min="1"
                              max="30"
                              value={leavePolicy.maxBuyDays}
                              onChange={(e) => setLeavePolicy(p => ({ ...p, maxBuyDays: Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 1)) }))}
                              className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="buyLeaveWindow" className="text-xs font-medium text-muted-foreground">When you can buy</Label>
                            <Select
                              value={leavePolicy.buyLeaveWindow}
                              onValueChange={(val) => setLeavePolicy(p => ({
                                ...p,
                                buyLeaveWindow: val as BuyLeaveWindow,
                                buyLeaveWindowMonth: val === 'window' ? (p.buyLeaveWindowMonth ?? 11) : null,
                              }))}
                            >
                              <SelectTrigger id="buyLeaveWindow" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                                <SelectItem value="anytime">Anytime in year</SelectItem>
                                <SelectItem value="window">Annual enrolment month</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        {leavePolicy.buyLeaveWindow === 'window' && (
                          <div className="space-y-1.5">
                            <Label htmlFor="buyLeaveWindowMonth" className="text-xs font-medium text-muted-foreground">Enrolment month</Label>
                            <Select
                              value={String(leavePolicy.buyLeaveWindowMonth ?? 11)}
                              onValueChange={(val) => setLeavePolicy(p => ({ ...p, buyLeaveWindowMonth: parseInt(val, 10) }))}
                            >
                              <SelectTrigger id="buyLeaveWindowMonth" className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="rounded-lg border border-border/40 bg-popover font-mono text-xs">
                                {MONTH_NAMES.map((mName, idx) => (
                                  <SelectItem key={idx + 1} value={String(idx + 1)}>
                                    {mName}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <Label htmlFor="buyLeaveSalarySacrifice" className="text-xs font-medium text-foreground">
                              Salary sacrifice (pre-tax)
                            </Label>
                            <p id="buyLeaveSalarySacrifice-hint" className="text-xs text-muted-foreground">
                              Net cost reflects Income Tax, NI &amp; student loan savings
                            </p>
                          </div>
                          <Switch
                            id="buyLeaveSalarySacrifice"
                            checked={leavePolicy.buyLeaveSalarySacrifice}
                            onCheckedChange={(checked) => setLeavePolicy(p => ({ ...p, buyLeaveSalarySacrifice: checked }))}
                            aria-describedby="buyLeaveSalarySacrifice-hint"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION: Advanced Database Configurations */}
            <section className="space-y-4 pt-4 border-t border-border/40">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted/20 border border-border/30">
                    <Sliders className="h-3.5 w-3.5 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">Advanced Configurations</h3>
                    <p className="text-xs text-muted-foreground">Reference rates, recurring templates, and credit bureaus</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {/* Item 1: Tax Bands */}
                <div className="rounded-lg border border-border/30 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedSection(expandedSection === 'tax' ? 'none' : 'tax')}
                    className="w-full flex items-center justify-between p-3 bg-muted/10 text-xs font-semibold hover:bg-muted/20 transition-colors text-left font-mono"
                  >
                    <span className="flex items-center gap-2"><DollarSign className="w-3.5 h-3.5 text-primary" /> Income Tax & NI Bands</span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${expandedSection === 'tax' ? 'rotate-180' : ''}`} />
                  </button>
                  {expandedSection === 'tax' && (
                    <div className="p-4 bg-background/30 border-t border-border/20 space-y-4 text-xs">
                      <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-2">
                        <Label htmlFor="tax-effective-from" className="text-xs text-muted-foreground">Rates effective from</Label>
                        <Input
                          id="tax-effective-from"
                          type="date"
                          value={draftTaxConfig.effectiveFrom}
                          onChange={(event) => setDraftTaxConfig({
                            ...draftTaxConfig,
                            effectiveFrom: event.target.value,
                          })}
                          className="h-9 rounded-lg font-mono text-xs border-border/40"
                          required
                        />
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Take-home on Tax &amp; Income and the Tax Calculator uses the built-in 2026/27 rules, not these bands. The student loan thresholds still drive the Student Loan section; saving a new date creates a new rate set for it.
                        </p>
                      </div>
                      <div className="space-y-3">
                        <h4 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider font-mono">Income Tax Bands (£)</h4>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Basic Rate Limit</Label>
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={formatNumberInput(draftTaxConfig.incomeTaxBands.basicRateLimit)}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                incomeTaxBands: {
                                  ...draftTaxConfig.incomeTaxBands,
                                  basicRateLimit: parseFormattedFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Higher Rate Limit</Label>
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={formatNumberInput(draftTaxConfig.incomeTaxBands.higherRateLimit)}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                incomeTaxBands: {
                                  ...draftTaxConfig.incomeTaxBands,
                                  higherRateLimit: parseFormattedFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Basic Rate %</Label>
                            <Input
                              type="number"
                              value={draftTaxConfig.incomeTaxBands.basicRatePercent}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                incomeTaxBands: {
                                  ...draftTaxConfig.incomeTaxBands,
                                  basicRatePercent: parseFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Higher Rate %</Label>
                            <Input
                              type="number"
                              value={draftTaxConfig.incomeTaxBands.higherRatePercent}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                incomeTaxBands: {
                                  ...draftTaxConfig.incomeTaxBands,
                                  higherRatePercent: parseFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Additional Rate %</Label>
                            <Input
                              type="number"
                              value={draftTaxConfig.incomeTaxBands.additionalRatePercent}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                incomeTaxBands: {
                                  ...draftTaxConfig.incomeTaxBands,
                                  additionalRatePercent: parseFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3 pt-3 border-t border-border/20">
                        <h4 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider font-mono">National Insurance Bands (£)</h4>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Lower Threshold</Label>
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={formatNumberInput(draftTaxConfig.nationalInsuranceBands.lowerThreshold)}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                nationalInsuranceBands: {
                                  ...draftTaxConfig.nationalInsuranceBands,
                                  lowerThreshold: parseFormattedFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Upper Threshold</Label>
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={formatNumberInput(draftTaxConfig.nationalInsuranceBands.upperThreshold)}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                nationalInsuranceBands: {
                                  ...draftTaxConfig.nationalInsuranceBands,
                                  upperThreshold: parseFormattedFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Main Rate %</Label>
                            <Input
                              type="number"
                              value={draftTaxConfig.nationalInsuranceBands.mainRatePercent}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                nationalInsuranceBands: {
                                  ...draftTaxConfig.nationalInsuranceBands,
                                  mainRatePercent: parseFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Upper Rate %</Label>
                            <Input
                              type="number"
                              value={draftTaxConfig.nationalInsuranceBands.upperRatePercent}
                              onChange={(e) => setDraftTaxConfig({
                                ...draftTaxConfig,
                                nationalInsuranceBands: {
                                  ...draftTaxConfig.nationalInsuranceBands,
                                  upperRatePercent: parseFloat(e.target.value) || 0
                                }
                              })}
                              className="h-9 rounded-lg font-mono text-xs border-border/40"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3 pt-3 border-t border-border/20">
                        <h4 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider font-mono">Student Loan Thresholds (£)</h4>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                          {(Object.keys(draftTaxConfig.studentLoanThresholds) as Array<keyof typeof draftTaxConfig.studentLoanThresholds>).map((plan) => {
                            if (plan === 'none') return null;
                            return (
                              <div key={String(plan)} className="space-y-1">
                                <Label className="text-xs text-muted-foreground uppercase">{String(plan)}</Label>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  value={formatNumberInput(draftTaxConfig.studentLoanThresholds[plan])}
                                  onChange={(e) => setDraftTaxConfig({
                                    ...draftTaxConfig,
                                    studentLoanThresholds: {
                                      ...draftTaxConfig.studentLoanThresholds,
                                      [plan]: parseFormattedFloat(e.target.value) || 0
                                    }
                                  })}
                                  className="h-9 rounded-lg font-mono text-xs border-border/40"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Item 2: Recurring Bill Templates */}
                <div className="rounded-lg border border-border/30 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedSection(expandedSection === 'recurring' ? 'none' : 'recurring')}
                    className="w-full flex items-center justify-between p-3 bg-muted/10 text-xs font-semibold hover:bg-muted/20 transition-colors text-left font-mono"
                  >
                    <span className="flex items-center gap-2"><Clock className="w-3.5 h-3.5 text-primary" /> Recurring Bill Templates</span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${expandedSection === 'recurring' ? 'rotate-180' : ''}`} />
                  </button>
                  {expandedSection === 'recurring' && (
                    <div className="p-4 bg-background/30 border-t border-border/20 space-y-4 text-xs">
                      <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                        {draftRecurringTemplates.map((template, idx) => (
                          <div key={idx} className="flex flex-col gap-2 p-3 rounded-lg border border-border/30 bg-card/50 group">
                            <div className="flex items-end gap-2">
                              <div className="grid min-w-0 flex-1 grid-cols-12 gap-2">
                                <div className="col-span-2 space-y-1">
                                  <Label className="text-xs text-muted-foreground">Emoji</Label>
                                  <Input
                                    value={template.emoji}
                                    onChange={(e) => {
                                      const updated = [...draftRecurringTemplates];
                                      updated[idx] = { ...template, emoji: e.target.value };
                                      setDraftRecurringTemplates(updated);
                                    }}
                                    className="h-8 text-center rounded-lg text-xs p-1 border-border/40"
                                  />
                                </div>
                                <div className="col-span-5 space-y-1">
                                  <Label className="text-xs text-muted-foreground">Name</Label>
                                  <Input
                                    value={template.name}
                                    onChange={(e) => {
                                      const updated = [...draftRecurringTemplates];
                                      updated[idx] = { ...template, name: e.target.value };
                                      setDraftRecurringTemplates(updated);
                                    }}
                                    className="h-8 rounded-lg text-xs border-border/40"
                                  />
                                </div>
                                <div className="col-span-5 space-y-1">
                                  <Label className="text-xs text-muted-foreground">Category</Label>
                                  <Input
                                    value={template.category}
                                    onChange={(e) => {
                                      const updated = [...draftRecurringTemplates];
                                      updated[idx] = { ...template, category: e.target.value };
                                      setDraftRecurringTemplates(updated);
                                    }}
                                    className="h-8 rounded-lg text-xs border-border/40"
                                  />
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setDraftRecurringTemplates(draftRecurringTemplates.filter((_, i) => i !== idx))}
                                aria-label={`Remove ${template.name || 'template'}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center text-destructive hover:text-destructive opacity-60 group-hover:opacity-100 transition-opacity"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Amount (£)</Label>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  value={formatNumberInput(template.defaultAmount)}
                                  onChange={(e) => {
                                    const updated = [...draftRecurringTemplates];
                                    updated[idx] = { ...template, defaultAmount: parseFormattedFloat(e.target.value) || 0 };
                                    setDraftRecurringTemplates(updated);
                                  }}
                                  className="h-8 rounded-lg text-xs font-mono border-border/40"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Tag</Label>
                                <Input
                                  value={template.tag}
                                  onChange={(e) => {
                                    const updated = [...draftRecurringTemplates];
                                    updated[idx] = { ...template, tag: e.target.value.toUpperCase() };
                                    setDraftRecurringTemplates(updated);
                                  }}
                                  className="h-8 rounded-lg text-xs font-mono uppercase border-border/40"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Frequency</Label>
                                <Select
                                  value={template.frequency}
                                  onValueChange={(value) => {
                                    const updated = [...draftRecurringTemplates];
                                    updated[idx] = { ...template, frequency: value as RecurringTemplate['frequency'] };
                                    setDraftRecurringTemplates(updated);
                                  }}
                                >
                                  <SelectTrigger className="h-8 min-h-8 rounded-lg border-border/40 bg-background/50 px-2 py-0 text-xs text-foreground font-mono [@media(pointer:coarse)]:min-h-11">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="weekly">Weekly</SelectItem>
                                    <SelectItem value="monthly">Monthly</SelectItem>
                                    <SelectItem value="quarterly">Quarterly</SelectItem>
                                    <SelectItem value="annually">Annually</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setDraftRecurringTemplates([
                          ...draftRecurringTemplates,
                          { name: 'New Bill', category: 'General', emoji: '💸', tag: 'NEW_BILL', defaultAmount: 10, frequency: 'monthly', linkedBudgetItemId: '' }
                        ])}
                        className="w-full h-8 text-xs rounded-lg border-dashed border-border/40 font-mono"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Custom Template
                      </Button>
                    </div>
                  )}
                </div>

                {/* Item 3: Credit Bureaus */}
                <div className="rounded-lg border border-border/30 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedSection(expandedSection === 'bureaus' ? 'none' : 'bureaus')}
                    className="w-full flex items-center justify-between p-3 bg-muted/10 text-xs font-semibold hover:bg-muted/20 transition-colors text-left font-mono"
                  >
                    <span className="flex items-center gap-2"><ShieldAlert className="w-3.5 h-3.5 text-primary" /> Credit Bureau Gauges</span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${expandedSection === 'bureaus' ? 'rotate-180' : ''}`} />
                  </button>
                  {expandedSection === 'bureaus' && (
                    <div className="p-4 bg-background/30 border-t border-border/20 space-y-4 text-xs">
                      <div className="space-y-3">
                        {draftCreditBureaus.map((bureau, idx) => (
                          <div key={bureau.key} className="flex flex-col gap-2 p-3 rounded-lg border border-border/30 bg-card/50">
                            <div className="flex items-center gap-2 font-semibold text-foreground mb-1">
                              {bureau.emoji} {bureau.label} Config
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Label</Label>
                                <Input
                                  value={bureau.label}
                                  onChange={(e) => {
                                    const updated = [...draftCreditBureaus];
                                    updated[idx] = { ...bureau, label: e.target.value };
                                    setDraftCreditBureaus(updated);
                                  }}
                                  className="h-8 rounded-lg text-xs border-border/40"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Max Score</Label>
                                <Input
                                  type="text"
                                  inputMode="numeric"
                                  value={formatNumberInput(bureau.maxScore)}
                                  onChange={(e) => {
                                    const updated = [...draftCreditBureaus];
                                    updated[idx] = { ...bureau, maxScore: parseFormattedInt(e.target.value) || 1000 };
                                    setDraftCreditBureaus(updated);
                                  }}
                                  className="h-8 rounded-lg text-xs font-mono border-border/40"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Emoji</Label>
                                <Input
                                  value={bureau.emoji}
                                  onChange={(e) => {
                                    const updated = [...draftCreditBureaus];
                                    updated[idx] = { ...bureau, emoji: e.target.value };
                                    setDraftCreditBureaus(updated);
                                  }}
                                  className="h-8 rounded-lg text-xs text-center border-border/40"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Item 4: Active Savings Types */}
                <div className="rounded-lg border border-border/30 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedSection(expandedSection === 'savings' ? 'none' : 'savings')}
                    className="w-full flex items-center justify-between p-3 bg-muted/10 text-xs font-semibold hover:bg-muted/20 transition-colors text-left font-mono"
                  >
                    <span className="flex items-center gap-2"><Briefcase className="w-3.5 h-3.5 text-primary" /> Active Savings Types</span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${expandedSection === 'savings' ? 'rotate-180' : ''}`} />
                  </button>
                  {expandedSection === 'savings' && (
                    <div className="p-4 bg-background/30 border-t border-border/20 space-y-3 text-xs">
                      <p className="text-xs text-muted-foreground mb-2">Enable or disable specific savings vehicles inside your budget and wealth trackers.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[220px] overflow-y-auto pr-1">
                        {SAVINGS_PRESETS.map((preset) => {
                          const key = preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                          const isChecked = draftActiveSavingsTypes.includes(key);
                          return (
                            <label key={key} className="flex items-center gap-2 p-2 rounded-lg border border-border/30 bg-card/40 hover:bg-muted/10 cursor-pointer select-none text-xs font-mono">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setDraftActiveSavingsTypes([...draftActiveSavingsTypes, key]);
                                  } else {
                                    setDraftActiveSavingsTypes(draftActiveSavingsTypes.filter(t => t !== key));
                                  }
                                }}
                                className="h-3.5 w-3.5 rounded-sm border-border/40 text-primary focus:ring-primary/30 cursor-pointer"
                              />
                              <span className="text-base leading-none shrink-0">{preset.emoji}</span>
                              <span className="font-medium text-foreground">{preset.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>

          <DialogFooter className="shrink-0 gap-2 sm:gap-3 px-4 sm:px-6 py-3 border-t border-border/40 bg-background/95">
            <Button
              type="button"
              variant="outline"
              onClick={handleResetDefaults}
              className="w-full sm:w-auto rounded-lg h-9 gap-2 border-border/40 text-xs font-mono"
              disabled={savingDb}
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="sm:hidden">Reset</span>
              <span className="hidden sm:inline">Reset to defaults</span>
            </Button>
            <Button
              type="submit"
              className="w-full sm:w-auto rounded-lg h-9 gap-2 px-5 bg-primary text-primary-foreground text-xs font-mono"
              disabled={savingDb}
            >
              {savingDb ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Save settings
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {deleteDialog}
    </>
  );
}
