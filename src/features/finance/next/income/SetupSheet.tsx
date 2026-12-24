import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { PillCardContent } from '@/components/ui/pill-card';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { beginSave } from '@/lib/load-metrics';
import { cn } from '@/lib/utils';
import { BIRTHDAY_LEAVE_RULES, BIRTHDAY_LEAVE_RULE_LABELS, allowanceFromTaxCode, getDaysInMonth } from '@/lib/finance';
import { toISODate } from '@/lib/finance/dates';
import { MAX_BUY_DAYS, MAX_CARRY_OVER_DAYS, normalizeLeavePolicy } from '@/lib/finance/holiday-core';
import { calculateUkTax } from '@/lib/finance/uk-tax-calculator';
import { UK_TAX_YEAR_LABEL } from '@/lib/finance/uk-tax-core';
import { formatNumberInput, formatWholeGBP, parseFormattedFloat } from '../../utils/calculations';
import { DEFAULT_BIWEEKLY_ANCHOR, MONTH_NAMES } from '../../finance-defaults';
import { ukTaxInputFromSettings } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import type { FinanceSettings } from '../../finance-types';
import { MINIMUM_LEAVE_BEFORE_BANK_HOLIDAYS, USUAL_BANK_HOLIDAYS } from './minimums-model';
import { incomeTaxRows, loanRows, niRows } from './tax-rates-model';
import { More } from '../form';
import { Label, SEG_OFF, SEG_ON } from '../ui';

const CHOICE = 'inline-flex min-h-11 flex-auto items-center justify-center whitespace-nowrap rounded-full px-1 text-sm sm:px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const SELECT = 'min-h-11 w-auto gap-2 rounded-lg text-sm text-foreground';
const NUM = 'min-h-11 w-16 text-center tabular-nums';
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const REGIONS: { key: FinanceSettings['ukRegion']; label: string }[] = [
  { key: 'england-and-wales', label: 'England & Wales' },
  { key: 'scotland', label: 'Scotland' },
  { key: 'northern-ireland', label: 'Northern Ireland' },
];
const PENSION_TYPES: { key: FinanceSettings['pensionType']; label: string }[] = [
  { key: 'salary_sacrifice', label: 'Sacrifice' },
  { key: 'net_pay', label: 'Net pay' },
  { key: 'relief_at_source', label: 'At source' },
];
const LOANS: { key: FinanceSettings['studentLoanPlan']; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'plan1', label: 'Plan 1' },
  { key: 'plan2', label: 'Plan 2' },
  { key: 'plan4', label: 'Plan 4 (Scotland)' },
  { key: 'plan5', label: 'Plan 5' },
  { key: 'postgrad', label: 'Postgraduate' },
];
const SCHEDULES: { key: NonNullable<FinanceSettings['paydaySchedule']>; label: string }[] = [
  { key: 'monthly_date', label: 'On day' },
  { key: 'last_working_day', label: 'Last working day' },
  { key: 'last_friday', label: 'Last Friday' },
  { key: 'weekly', label: 'Weekly on' },
  { key: 'biweekly', label: 'Every two weeks from' },
  { key: 'semimonthly', label: 'Twice a month' },
];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((label, i) => ({ key: String(i + 1), label }));
const BDAY_RULES = BIRTHDAY_LEAVE_RULES.map(r => ({ key: r, label: BIRTHDAY_LEAVE_RULE_LABELS[r].label }));
const MONTHS = MONTH_NAMES.map((label, i) => ({ key: String(i + 1), label }));

/** One setting: label on the left, its controls on the right, a message under the controls. */
export function Row({ label, htmlFor, msg, error, children }: {
  label: string;
  /** Labels the first control; the message id is this plus "-msg". */
  htmlFor?: string;
  msg?: string;
  error?: boolean;
  children: ReactNode;
}) {
  return (
    // Label beside the controls once the sheet has room; above them on a phone.
    <div className="grid grid-cols-1 items-center gap-x-3 gap-y-1 border-t border-border py-2 first-of-type:border-t-0 [@container(min-width:26rem)]:grid-cols-[6.5rem_minmax(0,1fr)]">
      {htmlFor
        ? <label htmlFor={htmlFor} className="text-sm text-muted-foreground">{label}</label>
        : <span className="text-sm text-muted-foreground">{label}</span>}
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">{children}</div>
      {msg && <p id={htmlFor && `${htmlFor}-msg`} className={cn('text-xs [@container(min-width:26rem)]:col-start-2', error ? 'text-destructive' : 'text-muted-foreground')}>{msg}</p>}
    </div>
  );
}

/** id, aria-invalid and aria-describedby for a control a Row labels. */
export const aria = (id: string, msg?: string, error?: string) => ({
  id,
  'aria-invalid': !!error,
  'aria-describedby': msg || error ? `${id}-msg` : undefined,
});

export const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="flex flex-col">
    <legend className="pb-1"><Label>{title}</Label></legend>
    {children}
  </fieldset>
);

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { key: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex min-w-0 flex-1 flex-wrap gap-1 rounded-3xl bg-muted p-1">
      {options.map(o => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(CHOICE, value === o.key ? SEG_ON : SEG_OFF)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const inRange = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
const isWhole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/** The site's own select, never the native popup. */
export function Pick({ a, value, options, onChange, label }: {
  a?: { id: string; 'aria-describedby'?: string; 'aria-invalid': boolean };
  label?: string;
  value: string;
  options: { key: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...a} aria-label={label} className={SELECT}><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map(o => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

const pct = (rate: number) => `${Math.round(rate * 1000) / 10}%`;

/** The rules every figure on the page uses, read from the engine. Nothing here is editable: the engine is fixed to one tax year. */
function TaxRates({ region, loan }: {
  region: FinanceSettings['ukRegion'];
  loan: FinanceSettings['studentLoanPlan'];
}) {
  const sections: { title: string; rows: { key: string; label: string; note: string; rate: number }[] }[] = [
    { title: 'Income tax', rows: incomeTaxRows(region === 'scotland' ? 'scotland' : 'rUK').map(r => ({ ...r, note: r.upTo === null ? 'above' : `to ${formatWholeGBP(r.upTo)}` })) },
    { title: 'National Insurance', rows: niRows().map(r => ({ ...r, note: r.upTo === null ? 'above' : `to ${formatWholeGBP(r.upTo)}` })) },
    {
      title: 'Student loan',
      rows: loanRows().map(r => ({
        key: r.plan,
        label: `${LOANS.find(l => l.key === r.plan)?.label ?? r.plan}${r.plan === loan ? ' · yours' : ''}`,
        note: `over ${formatWholeGBP(r.over)}`,
        rate: r.rate,
      })),
    },
  ];
  return (
    // Published thresholds, not the owner's figures, so the hidden-figures mask leaves them clear.
    <div data-reveal-figures="true" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      {sections.map(s => (
        <section key={s.title} aria-label={s.title.toLowerCase()} className="flex flex-col">
          <Label>{s.title}</Label>
          <table className="mt-1 w-full text-sm tabular-nums">
            <tbody>
              {s.rows.map(r => (
                <tr key={r.key} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">{r.label}</th>
                  <td className="py-2 pl-3 text-right text-muted-foreground">{r.note}</td>
                  <td className="w-14 py-2 pl-3 text-right font-bold">{pct(r.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p className="m-0 text-xs text-muted-foreground">The allowance shrinks £1 for every £2 over £100,000. Every figure on this page uses these {UK_TAX_YEAR_LABEL} rules.</p>
    </div>
  );
}

function SetupBody({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const { settings, setSettings, saveDataToSupabase } = useFinanceData();
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<'setup' | 'rates'>('setup');
  const ratesButton = useRef<HTMLButtonElement>(null);
  const policy = normalizeLeavePolicy(settings.leavePolicy);

  const [salary, setSalary] = useState(formatNumberInput(settings.grossSalary));
  const [taxCode, setTaxCode] = useState(settings.taxCode);
  const [taxFree, setTaxFree] = useState(formatNumberInput(settings.personalAllowance));
  const [region, setRegion] = useState(settings.ukRegion || 'england-and-wales');
  const [pensionType, setPensionType] = useState(settings.pensionType);
  // The same method either side of the date is no change, which older saves can hold.
  const savedSince = settings.pensionTypeBefore === settings.pensionType ? '' : settings.pensionTypeSince ?? '';
  const [pensionSince, setPensionSince] = useState(savedSince);
  // Null until picked here, so the suggestion below can follow the other two fields.
  const [pensionBefore, setPensionBefore] = useState<FinanceSettings['pensionType'] | null>(null);
  const [pension, setPension] = useState(String(settings.personalPensionPercent));
  const [employer, setEmployer] = useState(String(settings.employerPensionPercent));
  const [loan, setLoan] = useState(settings.studentLoanPlan);
  const [schedule, setSchedule] = useState(settings.paydaySchedule || 'monthly_date');
  const [payDay, setPayDay] = useState(String(settings.payDayOfMonth || 25));
  const [weekday, setWeekday] = useState(settings.paydayWeekday ?? 5);
  const [anchor, setAnchor] = useState(settings.paydayBiweeklyAnchor || DEFAULT_BIWEEKLY_ANCHOR);
  const [hours, setHours] = useState(String(settings.workingHoursPerDay));
  const [leave, setLeave] = useState(String(settings.workHolidays));
  const [yearStart, setYearStart] = useState(String(policy.leaveYearStartMonth));
  const [carry, setCarry] = useState(String(policy.maxCarryOverDays));
  const [expiry, setExpiry] = useState(policy.carryOverExpiryMonth ? String(policy.carryOverExpiryMonth) : 'none');
  const [buy, setBuy] = useState(String(policy.canBuyLeave ? policy.maxBuyDays : 0));
  const [buyWhen, setBuyWhen] = useState(policy.buyLeaveWindow === 'window' && policy.buyLeaveWindowMonth ? String(policy.buyLeaveWindowMonth) : 'anytime');
  const [buyBeforeTax, setBuyBeforeTax] = useState(policy.buyLeaveSalarySacrifice);
  const [bdayOn, setBdayOn] = useState(Boolean(settings.birthdayLeaveEnabled));
  const [bdayRule, setBdayRule] = useState(settings.birthdayLeaveRule || 'within_week');
  const [bdayDay, setBdayDay] = useState(settings.birthdayDay ? String(settings.birthdayDay) : '');
  const [bdayMonth, setBdayMonth] = useState(settings.birthdayMonth ? String(settings.birthdayMonth) : '');

  const gross = parseFormattedFloat(salary);
  const allowance = parseFormattedFloat(taxFree);
  const personal = parseFloat(pension);
  const employerPct = parseFloat(employer);
  const hoursNum = parseFloat(hours);
  const leaveNum = Number(leave);
  const carryNum = Number(carry);
  const buyNum = Number(buy);
  const payDayNum = parseInt(payDay, 10);
  const dayNum = bdayDay.trim() ? parseInt(bdayDay, 10) : null;
  const monthNum = bdayMonth.trim() ? parseInt(bdayMonth, 10) : null;

  // Another method from another date is a new change, so the saved method came before it.
  // shortcut: one change is kept, so a second forgets the first; keep a dated list if that happens.
  const methodChanged = pensionType !== settings.pensionType;
  const methodBefore = pensionBefore
    ?? (methodChanged && pensionSince !== savedSince ? settings.pensionType : settings.pensionTypeBefore ?? null);

  const errors: Record<string, string> = {};
  if (!(gross >= 0)) errors.salary = 'Enter a salary of 0 or more.';
  if (!(allowance >= 0)) errors.taxFree = 'Use an amount of 0 or more.';
  if (!inRange(personal, 0, 100) || !inRange(employerPct, 0, 100)) errors.pension = 'Use 0 to 100.';
  // "Taken by" is how it is taken now, and take-home already uses it.
  if (pensionSince > toISODate(new Date())) errors.pensionSince = 'Use today or an earlier date.';
  if (pensionSince && (!methodBefore || methodBefore === pensionType)) errors.pensionBefore = 'Pick how it was taken before that date.';
  if (!inRange(hoursNum, 0.1, 24)) errors.hours = 'Use 0.1 to 24 hours.';
  if (!isWhole(leaveNum, 0, 365)) errors.leave = 'Use a whole number, 0 to 365.';
  // The same limits the leave policy is stored under, so what is typed is what is kept.
  if (!isWhole(carryNum, 0, MAX_CARRY_OVER_DAYS)) errors.carry = `Use a whole number, 0 to ${MAX_CARRY_OVER_DAYS}.`;
  if (!isWhole(buyNum, 0, MAX_BUY_DAYS)) errors.buy = `Use a whole number, 0 to ${MAX_BUY_DAYS}.`;
  if (schedule === 'monthly_date' && !inRange(payDayNum, 1, 31)) errors.payDay = 'Use 1 to 31.';
  if (schedule === 'biweekly' && !anchor) errors.payDay = 'Pick a payday to count from.';
  // Only checked while the day off is on, where the message can be seen.
  if (bdayOn && (dayNum === null) !== (monthNum === null)) {
    errors.birthday = 'Give both day and month, or clear both.';
  } else if (bdayOn && dayNum !== null && monthNum !== null) {
    if (!inRange(monthNum, 1, 12)) errors.birthday = 'Month must be 1 to 12.';
    else if (!inRange(dayNum, 1, getDaysInMonth(2024, monthNum - 1))) {
      errors.birthday = `${MONTH_NAMES[monthNum - 1]} has ${getDaysInMonth(2024, monthNum - 1)} days at most.`;
    }
  }
  const valid = Object.keys(errors).length === 0;

  const code = taxCode.trim() || '1257L';
  const read = allowanceFromTaxCode(code);
  // A code this cannot read (K, BR, D0, NT, a typo) leaves tax-free pay as it was; say so rather than guess.
  const codeMsg = !read ? 'This code cannot be read here. Check tax-free pay, under Tax.'
    : read.nonCumulative ? 'X, M1 or W1: each month is taxed on its own, so a year with a pay change can overpay until HMRC changes the code.' : undefined;
  // Tax is worked out from tax-free pay, so a new code moves it. One that cannot be read goes back to the saved
  // amount: clearing the box on the way to it reads as 1257L.
  const changeCode = (next: string) => {
    setTaxCode(next);
    const readNext = allowanceFromTaxCode(next.trim() || '1257L');
    setTaxFree(formatNumberInput(readNext ? readNext.allowance : settings.personalAllowance));
  };
  const start = parseInt(yearStart, 10);
  const draft: Partial<FinanceSettings> = {
    grossSalary: gross,
    taxCode: code,
    personalAllowance: allowance,
    ukRegion: region,
    pensionType,
    pensionTypeBefore: pensionSince ? methodBefore : null,
    pensionTypeSince: pensionSince || null,
    personalPensionPercent: personal,
    employerPensionPercent: employerPct,
    studentLoanPlan: loan,
    paydaySchedule: schedule,
    payDayOfMonth: inRange(payDayNum, 1, 31) ? payDayNum : 25,
    paydayWeekday: weekday,
    paydayBiweeklyAnchor: anchor,
    workingHoursPerDay: hoursNum,
    workHolidays: leaveNum,
    leavePolicy: {
      ...policy,
      leaveYearStartMonth: start,
      maxCarryOverDays: carryNum,
      carryOverExpiryMonth: expiry === 'none' ? null : parseInt(expiry, 10),
      // Zero days to buy is how "no buying" reads here.
      canBuyLeave: buyNum > 0,
      maxBuyDays: buyNum > 0 ? buyNum : policy.maxBuyDays,
      buyLeaveWindow: buyWhen === 'anytime' ? 'anytime' : 'window',
      buyLeaveWindowMonth: buyWhen === 'anytime' ? policy.buyLeaveWindowMonth : parseInt(buyWhen, 10),
      buyLeaveSalarySacrifice: buyBeforeTax,
    },
    birthdayLeaveEnabled: bdayOn,
    birthdayLeaveRule: bdayRule,
    birthdayMonth: bdayOn ? monthNum : settings.birthdayMonth,
    birthdayDay: bdayOn ? dayNum : settings.birthdayDay,
  };

  const paydayWords = schedule === 'monthly_date' ? `Day ${payDay}`
    : schedule === 'weekly' ? `Every ${WEEKDAYS.find(d => d.key === String(weekday))?.label}`
      : schedule === 'biweekly' ? 'Every two weeks' : SCHEDULES.find(o => o.key === schedule)?.label;
  const monthly = valid && gross > 0
    ? calculateUkTax(ukTaxInputFromSettings({ ...settings, ...draft } as FinanceSettings)).takeHome / 12
    : null;

  const save = async () => {
    if (!valid || saving) return;
    const confirmed = beginSave('Finance');
    const updated = { ...settings, ...draft } as FinanceSettings;
    setSaving(true);
    // Resolves false on failure, after the data layer's own error toast; it never rejects.
    const ok = await saveDataToSupabase('settings', updated);
    setSaving(false);
    if (!ok) return;
    confirmed();
    setSettings(current => current === settings ? updated : current);
    toast({ title: 'Setup saved' });
    onClose();
  };

  const back = () => {
    setView('setup');
    // The form was hidden, not unmounted; focus returns to what opened the rates.
    requestAnimationFrame(() => ratesButton.current?.focus());
  };

  return (
    <>
      <SheetHeader className="flex-row items-center gap-2 space-y-0 pr-10 text-left">
        {view === 'rates' && (
          <button type="button" autoFocus onClick={back} aria-label="Back to your setup" className={cn('-ml-2 inline-flex size-11 items-center justify-center rounded-lg', FOCUS)}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <SheetTitle>{view === 'rates' ? `Tax rates ${UK_TAX_YEAR_LABEL}` : 'Your setup'}</SheetTitle>
          <SheetDescription className={view === 'rates' ? 'sr-only' : undefined}>
            {view === 'rates' ? 'The rules behind every figure.' : monthly !== null ? `About ${formatWholeGBP(monthly)} a month take-home` : 'Pay, pension and leave for this profile.'}
          </SheetDescription>
        </div>
      </SheetHeader>

      {view === 'rates' && <TaxRates region={region} loan={loan} />}

      {/* Hidden, not unmounted, so the drafts survive a look at the rates. A class, since `flex` beats the hidden attribute. */}
      <div className={cn('min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden [container-type:inline-size]', view === 'rates' ? 'hidden' : 'flex')}>
        <div>
          <Row label="Salary" htmlFor="setup-salary" msg={errors.salary} error>
            <span className="relative">
              <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm">£</span>
              <Input {...aria('setup-salary', undefined, errors.salary)} inputMode="decimal" value={salary} onChange={e => setSalary(formatNumberInput(e.target.value))} className="min-h-11 w-32 pl-7 tabular-nums" />
            </span>
          </Row>
          <Row label="Tax code" htmlFor="setup-code" msg={codeMsg}>
            <Input {...aria('setup-code', codeMsg)} value={taxCode} onChange={e => changeCode(e.target.value)} placeholder="1257L" className="min-h-11 w-24" />
            {allowance >= 0 && <span className="text-xs text-muted-foreground">{formatWholeGBP(allowance)} tax-free</span>}
          </Row>
          <Row label="Pension" htmlFor="setup-pension" msg={errors.pension} error>
            <Input {...aria('setup-pension', undefined, errors.pension)} aria-label="Your pension, % of salary" inputMode="decimal" value={pension} onChange={e => setPension(e.target.value)} className={NUM} />
            <span>% you</span>
            <Input aria-label="Employer pension, % of salary" aria-invalid={!!errors.pension} aria-describedby={errors.pension ? 'setup-pension-msg' : undefined} inputMode="decimal" value={employer} onChange={e => setEmployer(e.target.value)} className={NUM} />
            <span>% employer</span>
          </Row>
          <Row label="Student loan" htmlFor="setup-loan">
            <Pick a={{ id: 'setup-loan', 'aria-invalid': false }} value={loan} options={LOANS} onChange={v => setLoan(v as typeof loan)} />
          </Row>
        </div>

        <div className="divide-y divide-border border-t border-border">
          <More title="Pension taken by" value={PENSION_TYPES.find(t => t.key === pensionType)?.label} wrong={Boolean(errors.pensionSince || errors.pensionBefore)}>
            <div>
              <Row label="Taken by">
                <Segmented<FinanceSettings['pensionType']> label="How your pension is taken" value={pensionType} options={PENSION_TYPES} onChange={setPensionType} />
              </Row>
              <Row label="Changed on" htmlFor="setup-pension-since" error={!!errors.pensionSince} msg={errors.pensionSince ?? (methodChanged && (!pensionSince || pensionSince === savedSince)
                ? 'If your pension really changed, set the date it did, or older payslips move to the new method. Leave this as it is if you are correcting a mistake.'
                : 'Only if the method changed. Payslips before this date use the old one.')}>
                <Input {...aria('setup-pension-since', 'msg', errors.pensionSince)} type="date" value={pensionSince} onChange={e => setPensionSince(e.target.value)} className="min-h-11 w-auto" />
              </Row>
              {pensionSince && (
                <Row label="Before that" msg={errors.pensionBefore} error>
                  <Segmented<FinanceSettings['pensionType'] | ''> label="How your pension was taken before" value={methodBefore ?? ''} options={PENSION_TYPES} onChange={v => { if (v) setPensionBefore(v); }} />
                </Row>
              )}
            </div>
          </More>
          <More title="Tax" value={REGIONS.find(r => r.key === region)?.label} wrong={!!errors.taxFree}>
            <div>
              <Row label="Region" htmlFor="setup-region">
                <Pick a={{ id: 'setup-region', 'aria-invalid': false }} value={region} options={REGIONS} onChange={v => setRegion(v as typeof region)} />
              </Row>
              <Row label="Tax-free pay" htmlFor="setup-taxfree" msg={errors.taxFree ?? 'Your tax code sets this. Change it only if HMRC gave you a different amount.'} error={!!errors.taxFree}>
                <span className="relative">
                  <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm">£</span>
                  <Input {...aria('setup-taxfree', 'msg', errors.taxFree)} inputMode="decimal" value={taxFree} onChange={e => setTaxFree(formatNumberInput(e.target.value))} className="min-h-11 w-32 pl-7 tabular-nums" />
                </span>
              </Row>
            </div>
          </More>
          <More title="Payday and hours" value={`${paydayWords}, ${hours} hours`} wrong={Boolean(errors.payDay || errors.hours)}>
            <div>
              <Row label="Payday" htmlFor="setup-payday" msg={errors.payDay} error>
                <Pick a={{ id: 'setup-payday', 'aria-invalid': !!errors.payDay, 'aria-describedby': errors.payDay ? 'setup-payday-msg' : undefined }} value={schedule} options={SCHEDULES} onChange={v => setSchedule(v as typeof schedule)} />
                {schedule === 'monthly_date' && (
                  <>
                    <Input aria-label="Day of the month" aria-invalid={!!errors.payDay} aria-describedby={errors.payDay ? 'setup-payday-msg' : undefined} inputMode="numeric" value={payDay} onChange={e => setPayDay(e.target.value)} className={NUM} />
                    <span>of the month</span>
                  </>
                )}
                {schedule === 'weekly' && <Pick label="Weekday" value={String(weekday)} options={WEEKDAYS} onChange={v => setWeekday(parseInt(v, 10))} />}
                {schedule === 'biweekly' && (
                  <Input aria-label="A payday to count from" type="date" value={anchor} onChange={e => setAnchor(e.target.value)} className="min-h-11 w-auto" />
                )}
              </Row>
              <Row label="Hours a day" htmlFor="setup-hours" msg={errors.hours} error>
                <Input {...aria('setup-hours', undefined, errors.hours)} inputMode="decimal" value={hours} onChange={e => setHours(e.target.value)} className={NUM} />
              </Row>
            </div>
          </More>
          <More title="Leave" value={`${leave} days from ${MONTH_NAMES[start - 1]}`} wrong={Boolean(errors.leave || errors.carry || errors.buy || errors.birthday)}>
            <div>
              <Row
                label="Leave"
                htmlFor="setup-leave"
                msg={errors.leave ?? (leaveNum < MINIMUM_LEAVE_BEFORE_BANK_HOLIDAYS ? `The legal minimum is ${MINIMUM_LEAVE_BEFORE_BANK_HOLIDAYS}.` : undefined)}
                error={!!errors.leave}
              >
                <Input {...aria('setup-leave', leaveNum < MINIMUM_LEAVE_BEFORE_BANK_HOLIDAYS ? 'x' : undefined, errors.leave)} inputMode="numeric" value={leave} onChange={e => setLeave(e.target.value)} className={NUM} />
                <span>days + {USUAL_BANK_HOLIDAYS} bank holidays</span>
              </Row>
              <Row label="Leave year" htmlFor="setup-year">
                <Pick a={{ id: 'setup-year', 'aria-invalid': false }} value={yearStart} options={MONTHS} onChange={setYearStart} />
                <span className="text-muted-foreground">to {MONTH_NAMES[(start + 10) % 12]}</span>
              </Row>
              <Row label="Carry over" htmlFor="setup-carry" msg={errors.carry} error>
                <Input {...aria('setup-carry', undefined, errors.carry)} inputMode="numeric" value={carry} onChange={e => setCarry(e.target.value)} className={NUM} />
                <span>days</span>
                {carryNum > 0 && (
                  <>
                    <span>use by</span>
                    <Pick label="Use carried days by" value={expiry} options={[{ key: 'none', label: 'Any time' }, ...MONTHS]} onChange={setExpiry} />
                  </>
                )}
              </Row>
              <Row label="Buy leave" htmlFor="setup-buy" msg={errors.buy} error>
                <Input {...aria('setup-buy', undefined, errors.buy)} inputMode="numeric" value={buy} onChange={e => setBuy(e.target.value)} className={NUM} />
                <span>days</span>
                {buyNum > 0 && (
                  <>
                    <span>in</span>
                    <Pick label="When you can buy" value={buyWhen} options={[{ key: 'anytime', label: 'Any month' }, ...MONTHS]} onChange={setBuyWhen} />
                    <Pick label="How bought days are paid for" value={buyBeforeTax ? 'before' : 'after'} options={[{ key: 'before', label: 'Before tax' }, { key: 'after', label: 'After tax' }]} onChange={v => setBuyBeforeTax(v === 'before')} />
                  </>
                )}
              </Row>
              <Row label="Birthday" htmlFor="setup-bday" msg={errors.birthday} error>
                <Switch id="setup-bday" checked={bdayOn} onCheckedChange={setBdayOn} aria-describedby={errors.birthday ? 'setup-bday-msg' : undefined} />
                {bdayOn && (
                  <>
                    <Input aria-label="Birthday day" aria-invalid={!!errors.birthday} aria-describedby={errors.birthday ? 'setup-bday-msg' : undefined} inputMode="numeric" maxLength={2} placeholder="DD" value={bdayDay} onChange={e => setBdayDay(e.target.value)} className={cn(NUM, 'w-14')} />
                    <Input aria-label="Birthday month" aria-invalid={!!errors.birthday} aria-describedby={errors.birthday ? 'setup-bday-msg' : undefined} inputMode="numeric" maxLength={2} placeholder="MM" value={bdayMonth} onChange={e => setBdayMonth(e.target.value)} className={cn(NUM, 'w-14')} />
                    <Pick label="When the birthday day can be taken" value={bdayRule} options={BDAY_RULES} onChange={v => setBdayRule(v as typeof bdayRule)} />
                  </>
                )}
              </Row>
            </div>
          </More>
          <div>
            <button ref={ratesButton} type="button" onClick={() => setView('rates')} className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-lg py-2 text-left text-sm font-medium text-muted-foreground', FOCUS)}>
              Tax rates {UK_TAX_YEAR_LABEL}
              <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className={cn('justify-end gap-2 border-t border-border pt-4', view === 'rates' ? 'hidden' : 'flex')}>
        <button type="button" disabled={saving} onClick={onClose} className={cn('inline-flex min-h-11 items-center rounded-full px-4 text-sm text-muted-foreground', FOCUS)}>
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!valid || saving}
          className={cn('inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50', FOCUS)}
        >
          {saving ? 'Saving' : 'Save'}
        </button>
      </div>
    </>
  );
}

/** Your setup: pay, pension and loan in sight, and what is set once folded under its answer. The one place these are changed. */
export function SetupSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  // A new key on each opening remounts the body, so its drafts start from the saved settings.
  const [seen, setSeen] = useState({ open: false, key: 0 });
  if (open !== seen.open) setSeen({ open, key: seen.key + (open ? 1 : 0) });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <PillCardContent className="sm:max-w-lg">
        <SetupBody key={seen.key} onClose={() => onOpenChange(false)} />
      </PillCardContent>
    </Sheet>
  );
}
