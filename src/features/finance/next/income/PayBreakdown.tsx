import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { taxYearOf } from '@/lib/finance/payslip';
import { toISODate } from '@/lib/finance/dates';
import { UK_AUTO_ENROLMENT, UK_TAX_YEAR_LABEL } from '@/lib/finance/uk-tax-core';
import type { BreakdownRateMode } from '../../finance-data-helpers';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { benefitValueOf, ukTaxInputFromSettings } from '../../finance-calcs';
import { getPlanName } from '../../finance-defaults';
import { formatGBP } from '../../utils/calculations';
import { formatGBPNoPence, PENSION_TYPE_LABEL, RATE_MODES } from '../../surfaces/tax-income-helpers';
import { CARD } from '../ui';
import { pathForIncome } from './paths';
import { taxYearLabel } from './payslips-model';
import { sliceRows, type SliceRow } from './calculator-model';
import { compareToMinimums, UK_MINIMUMS, type MinimumRow } from './minimums-model';
import { PackageSheet, type PackageTarget } from './PackageSheet';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import type { PackageBenefit } from '@/lib/finance/types';

const PERIODS = ['annual', 'monthly', 'weekly', 'daily', 'hourly'] as const;
type Rates = Record<(typeof PERIODS)[number], number>;

// Week, day and hour drop out on a narrow card, so the table fits it. A figure
// too long even then scrolls inside its card, never the page.
const cell = (p: (typeof PERIODS)[number]) => (p === 'annual' || p === 'monthly' ? '' : 'hidden [@container(min-width:32rem)]:table-cell');

const fmt = (period: (typeof PERIODS)[number], n: number) => (period === 'annual' ? formatGBPNoPence(n) : formatGBP(n));

function Head({ title }: { title: string }) {
  return (
    <thead>
      <tr className="text-right text-xs text-muted-foreground">
        <th scope="col" className="py-2 text-left font-normal">
          {title}
        </th>
        {PERIODS.map((p, i) => <th key={p} scope="col" className={cn('py-2 pl-2 font-normal', cell(p))}>{['Year', 'Month', 'Week', 'Day', 'Hour'][i]}</th>)}
      </tr>
    </thead>
  );
}

function Row({ label, note, rates, sign }: { label: string; note?: ReactNode; rates: Rates; sign?: '−' }) {
  return (
    <tr className="border-t border-border">
      <th scope="row" className="min-w-0 break-words py-3 pr-2 text-left font-normal">
        {label} {note && <span className="text-muted-foreground">{note}</span>}
      </th>
      {PERIODS.map(p => <td key={p} className={cn('whitespace-nowrap py-3 pl-2 text-right', cell(p))}>{sign}{fmt(p, rates[p])}</td>)}
    </tr>
  );
}

function Foot({ label, rates, tone, sign }: { label: string; rates: Rates; tone: string; sign?: '−' }) {
  return (
    <tfoot>
      <tr className={cn('border-t border-border font-bold', tone)}>
        <th scope="row" className="py-3 pr-2 text-left">{label}</th>
        {PERIODS.map(p => <td key={p} className={cn('whitespace-nowrap py-3 pl-2 text-right', cell(p))}>{sign}{fmt(p, rates[p])}</td>)}
      </tr>
    </tfoot>
  );
}

const pence = (n: number) => (n > 0 ? `${n}p` : '–');

/** The salary in runs, with the pence of each £1 that stay yours. */
function SliceTable({ rows, salary }: { rows: SliceRow[]; salary: number }) {
  const hasLoan = rows.some(r => r.loan > 0);
  const hasPension = rows.some(r => r.pension > 0);
  const first = rows[0];
  const last = rows[rows.length - 1];
  const side = 'hidden [@container(min-width:36rem)]:table-cell';
  return (
    <section aria-label="Take-home by income slice" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-bold">Your {formatGBPNoPence(salary)}, slice by slice</h2>
        {first && last && rows.length > 1 && (
          <span className="text-sm text-muted-foreground">
            Your first {formatGBPNoPence(first.amount)} keeps <b className="text-positive">{first.yours}p</b> of each £1. Your last {formatGBPNoPence(last.amount)} keeps <b className="text-positive">{last.yours}p</b>.
          </span>
        )}
      </div>
      <div className="min-w-0 overflow-x-auto [container-type:inline-size]">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-right text-xs text-muted-foreground">
              <th scope="col" className="py-2 text-left font-normal">Band</th>
              <th scope="col" className="py-2 pl-3 font-normal">Your pay</th>
              <th scope="col" className="py-2 pl-3 text-left font-normal">Yours of each £1</th>
              <th scope="col" className={cn('py-2 pl-3 font-normal', side)}>Tax</th>
              <th scope="col" className={cn('py-2 pl-3 font-normal', side)}>NI</th>
              {hasLoan && <th scope="col" className={cn('py-2 pl-3 font-normal', side)}>Loan</th>}
              {hasPension && <th scope="col" className={cn('py-2 pl-3 font-normal', side)}>Pension</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.from} className="border-t border-border text-right tabular-nums">
                <th scope="row" className="py-3 text-left font-normal">
                  {formatGBPNoPence(r.from)} – <span className="whitespace-nowrap">{formatGBPNoPence(r.to)}</span>
                </th>
                <td className="py-3 pl-3">{formatGBPNoPence(r.amount)}</td>
                <td className="py-3 pl-3">
                  <div className="flex items-center gap-2">
                    <b className="w-8 shrink-0 text-left text-positive">{r.yours}p</b>
                    <div className="h-2 min-w-12 flex-1 rounded-full bg-muted" aria-hidden="true">
                      <div className="h-full rounded-full bg-positive" style={{ width: `${r.yours}%` }} />
                    </div>
                  </div>
                </td>
                <td className={cn('py-3 pl-3', side)}>{pence(r.tax)}</td>
                <td className={cn('py-3 pl-3', side)}>{pence(r.ni)}</td>
                {hasLoan && <td className={cn('py-3 pl-3', side)}>{pence(r.loan)}</td>}
                {hasPension && <td className={cn('py-3 pl-3', side)}>{pence(r.pension)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <span className="text-xs text-muted-foreground">Pence of the next £1 earned in each band. A wider screen adds where the rest goes.</span>
    </section>
  );
}

const minimumValue = (r: MinimumRow, n: number) =>
  r.unit === 'days' ? `${n} days` : r.key === 'hourly' ? formatGBP(n) : formatGBPNoPence(n);

/** Pay, days off and pension set against the legal floor. */
function MinimumsTable({ rows }: { rows: MinimumRow[] }) {
  // Four columns do not fit a phone, so there the minimum sits under its label instead.
  const side = 'hidden [@container(min-width:28rem)]:table-cell';
  return (
    <section aria-label="Against the UK minimum" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-bold">Against the UK minimum</h2>
        <span className="text-sm text-muted-foreground">What the law guarantees any full-time employee in {UK_TAX_YEAR_LABEL}, next to your job.</span>
      </div>
      <div className="min-w-0 overflow-x-auto [container-type:inline-size]">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-right text-xs text-muted-foreground">
              <th scope="col" className="py-2 text-left font-normal"><span className="sr-only">Measure</span></th>
              <th scope="col" className={cn('py-2 pl-3 font-normal', side)}>Minimum</th>
              <th scope="col" className="py-2 pl-3 font-normal">Yours</th>
              <th scope="col" className="py-2 pl-3 font-normal">Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const under = r.gap < 0;
              const gap = r.unit === 'days' ? `${Math.abs(r.gap)} days` : minimumValue(r, Math.abs(r.gap));
              return (
                <tr key={r.key} className="border-t border-border text-right tabular-nums">
                  <th scope="row" className="py-3 text-left font-normal">
                    {r.label}
                    <span className="block text-xs text-muted-foreground [@container(min-width:28rem)]:hidden">Minimum {minimumValue(r, r.minimum)}</span>
                  </th>
                  <td className={cn('py-3 pl-3 text-muted-foreground', side)}>{minimumValue(r, r.minimum)}</td>
                  <td className="py-3 pl-3 font-bold">{minimumValue(r, r.yours)}</td>
                  <td className={cn('py-3 pl-3 font-bold', under ? 'text-chart-5' : 'text-positive')}>
                    {r.gap === 0 ? 'At the minimum' : <span className="whitespace-nowrap">{under ? '−' : '+'}{gap}</span>}
                    {r.worth !== undefined && <span className="block text-xs font-normal text-muted-foreground">worth {formatGBPNoPence(r.worth)} a year</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <span className="text-xs text-muted-foreground">
        National Living Wage {formatGBP(UK_MINIMUMS.hourlyWage)} an hour (21 and over), counted over 260 paid days a year. Leave is 5.6 weeks, at most 28 days, bank holidays included. Pension minimums are 3% from the employer and 8% in all, of earnings between {formatGBPNoPence(UK_AUTO_ENROLMENT.lowerQualifyingEarnings)} and {formatGBPNoPence(UK_AUTO_ENROLMENT.upperQualifyingEarnings)}, once you earn {formatGBPNoPence(UK_AUTO_ENROLMENT.earningsTrigger)}. Assumes a five-day week.
      </span>
    </section>
  );
}

export function PayBreakdown() {
  const { settings, setSettings, saveDataToSupabase, breakdownRateMode, setBreakdownRateMode } = useFinanceData();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const [pkg, setPkg] = useState<PackageTarget | null>(null);
  const removeItem = (b: PackageBenefit) => {
    setPkg(null);
    askDelete({
      name: b.name,
      onConfirm: async () => {
        const updated = { ...settings, packageBenefits: (settings.packageBenefits ?? []).filter(x => x.id !== b.id) };
        if (await saveDataToSupabase('settings', updated)) setSettings(current => (current === settings ? updated : current));
      },
    });
  };
  const { results, breakdownRates: r, breakdownWorkingDays } = useFinanceTotals();
  const taxYear = taxYearOf(toISODate(new Date()));
  const items = useMemo(() => settings.packageBenefits ?? [], [settings.packageBenefits]);
  const cashAfterTax = useMemo(() => new Map(results.cashBenefits.map(c => [c.id, c.net])), [results.cashBenefits]);
  const slices = useMemo(() => sliceRows(ukTaxInputFromSettings(settings)), [settings]);
  const minimums = useMemo(() => compareToMinimums({
    salary: settings.grossSalary,
    hoursPerDay: settings.workingHoursPerDay,
    leaveDays: settings.workHolidays,
    bankHolidays: settings.bankHolidays,
    personalPensionPercent: settings.personalPensionPercent,
    employerPensionPercent: settings.employerPensionPercent,
  }), [settings]);

  if (!(settings.grossSalary > 0)) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <Link to={pathForIncome('')} className="inline-flex min-h-11 items-center self-start text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">← Back to overview</Link>
        <p className={cn(CARD, 'p-4 sm:p-6 text-sm text-muted-foreground')}>
          No salary is set, so there is nothing to break down yet. Edit your setup on the overview and add one.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Link to={pathForIncome('')} className="inline-flex min-h-11 items-center self-start text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">← Back to overview</Link>
          <span className="text-sm text-muted-foreground">{taxYearLabel(taxYear)} · modelled from your setup, not from payslips</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <label htmlFor="breakdown-days">Days counted</label>
          <Select value={breakdownRateMode} onValueChange={v => setBreakdownRateMode(v as BreakdownRateMode)}>
            <SelectTrigger id="breakdown-days" className="!min-h-11 w-auto rounded-lg bg-card text-sm text-foreground"><SelectValue /></SelectTrigger>
            <SelectContent>
              {RATE_MODES.map(m => <SelectItem key={m.key} value={m.key}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-4 lg:gap-6">
        <section aria-label="Breakdown" className={cn(CARD, 'flex min-w-0 flex-[999_1_620px] flex-col gap-4 p-4 sm:p-6')}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="text-base font-bold">From salary to take-home</h2>
            <span className="text-xs text-muted-foreground">{Math.round(breakdownWorkingDays)} days a year · {settings.workingHoursPerDay} h a day</span>
          </div>
          <div className="flex min-w-0 flex-col gap-4 overflow-x-auto [container-type:inline-size]">
            <table className="w-full text-sm">
              <Head title="Package" />
              <tbody>
                <Row label="Base salary" rates={r.preTax} />
                {results.employerPensionRate > 0 && (
                  <Row label="Employer pension" note={`${settings.employerPensionPercent}%`} rates={r.employerPension} />
                )}
                {results.totalBenefitsValue !== 0 && <Row label="Package items" rates={r.benefits} />}
              </tbody>
              <Foot label="Total package" rates={r.totalPackage} tone="text-positive" />
            </table>
            <table className="w-full text-sm">
              <Head title="Deductions" />
              <tbody>
                {r.pension.annual > 0 && (
                  <Row
                    label="Pension"
                    note={`${settings.personalPensionPercent}% · ${PENSION_TYPE_LABEL[settings.pensionType].toLowerCase()}`}
                    rates={r.pension}
                  />
                )}
                <Row label="Income tax" rates={r.tax} />
                <Row label="National Insurance" rates={r.ni} />
                {r.studentLoan.annual > 0 && (
                  <Row label="Student loan" note={getPlanName(settings.studentLoanPlan)} rates={r.studentLoan} />
                )}
                {r.benefitTax.annual > 0 && <Row label="Benefit-in-kind tax" rates={r.benefitTax} />}
              </tbody>
              <Foot label="Total deductions" rates={r.deductions} tone="text-chart-5" sign="−" />
            </table>
            <table className="w-full rounded-xl bg-positive/10 text-sm">
              <caption className="sr-only">Take-home</caption>
              <tbody>
                <tr className="font-bold text-positive">
                  <th scope="row" className="px-3 py-3 text-left">Take-home</th>
                  {PERIODS.map(p => <td key={p} className={cn('py-3 pl-2 pr-3 text-right', cell(p))}>{fmt(p, r.postTax[p])}</td>)}
                </tr>
              </tbody>
            </table>
            <span className="text-xs text-muted-foreground [@container(min-width:32rem)]:hidden">Week, day and hour show on a wider screen.</span>
          </div>
        </section>

        <aside aria-label="Package items" className={cn(CARD, 'flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-4 sm:p-6 text-sm')}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">Package items</h2>
            <button type="button" onClick={() => setPkg('new')} className="inline-flex min-h-11 items-center rounded-full px-2 font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              + Add
            </button>
          </div>
          {items.length === 0 ? (
            <p className="text-muted-foreground">None yet. Add a bonus, allowance or benefit in kind and it counts in the figures here.</p>
          ) : (
            <ul className="flex flex-col">
              {items.map(b => {
                const cash = b.kind === 'cash';
                const after = cashAfterTax.get(b.id);
                return (
                  <li key={b.id} className="border-b border-border last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setPkg(b)}
                      aria-label={`Edit ${b.name}`}
                      className="flex w-full flex-col gap-1 rounded-md py-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex w-full justify-between gap-2">
                        <b className="min-w-0 break-words">{b.name}{b.type === 'percentage' ? ` ${b.amount}%` : ''}</b>
                        <span className="shrink-0">{formatGBPNoPence(benefitValueOf(b, settings.grossSalary))}</span>
                      </span>
                      <span className="flex w-full justify-between gap-2 text-xs text-muted-foreground">
                        <span><span className={cn('font-bold', cash && 'text-positive')}>{cash ? 'Cash' : 'Benefit in kind'}</span>{cash ? ' · paid through payroll' : ''}</span>
                        {cash && after !== undefined && <span className="shrink-0">{formatGBPNoPence(after)} after tax</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <span className="text-xs text-muted-foreground">
            Cash items stay out of salary take-home. A benefit in kind adds a &quot;Benefit-in-kind tax&quot; deduction.
          </span>
        </aside>
      </div>

      {slices.length > 0 && <SliceTable rows={slices} salary={settings.grossSalary} />}
      <MinimumsTable rows={minimums} />
      <PackageSheet target={pkg} onOpenChange={open => { if (!open) setPkg(null); }} onDelete={removeItem} />
      {deleteDialog}
    </div>
  );
}
