import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { cn } from '@/lib/utils';
import { toISODate } from '@/lib/finance/dates';
import { inTaxYear, sumPayslips, taxYearOf, type Payslip } from '@/lib/finance/payslip';
import { summarizeLeaveYear } from '@/lib/finance/leave-insights';
import { leaveYearOfDate, normalizeLeavePolicy } from '@/lib/finance';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { getNextPaydayDetails, getNormalizedHolidays } from '../../finance-calcs';
import { getPlanName } from '../../finance-defaults';
import { fmtDays } from './leave-model';
import { formatGBP } from '../../utils/calculations';
import { formatGBPNoPence, PENSION_TYPE_LABEL } from '../../surfaces/tax-income-helpers';
import { pathForIncome } from './paths';
import { EmployerMark, useEmployerOrgs } from './EmployerMark';
import { taxYearLabel } from './payslips-model';
import {
  axisMoney, barHeights, daysUntilText, moneyTicks, sharePercent, monthlyPay, paydayMoveNote, payShare, percentOf,
} from './overview-model';

const CARD = 'rounded-2xl border border-border bg-card shadow-sm';
const LINK = 'inline-flex min-h-11 items-center rounded-lg text-sm font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const SHARE_COLOUR = { net: 'bg-positive', tax: 'bg-chart-5', ni: 'bg-chart-4', pension: 'bg-chart-2', loan: 'bg-muted-foreground', other: 'bg-chart-3' } as const;
const REGION: Record<string, string> = { 'england-and-wales': 'England & Wales', scotland: 'Scotland', 'northern-ireland': 'Northern Ireland' };

const paydayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const slipFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long' });

const dayOf = (iso: string): Date => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

function Label({ children }: { children: string }) {
  return <DotMatrixText text={children.toUpperCase()} size="xs" />;
}

function Tile({ label, value, detail, positive }: { label: string; value: string; detail: ReactNode; positive?: boolean }) {
  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-5')}>
      <Label>{label}</Label>
      <span className="break-words text-3xl font-bold tracking-tight">{value}</span>
      <span className={cn('text-xs', positive ? 'font-bold text-positive' : 'text-muted-foreground')}>{detail}</span>
    </div>
  );
}

export function Overview({ onEditSetup, onOpenPayslip }: { onEditSetup: () => void; onOpenPayslip: (p: Payslip) => void }) {
  const { payslips, settings, bankHolidaysList, fetchedBankHolidays, fetchedBankHolidaysMap, holidayDefaults } = useFinanceData();
  const { results, breakdownRates } = useFinanceTotals();

  const today = useMemo(() => new Date(), []);
  const todayIso = toISODate(today);
  const taxYear = taxYearOf(todayIso);
  const yearLabel = taxYearLabel(taxYear);
  const hasSalary = settings.grossSalary > 0;

  const yearSlips = useMemo(() => inTaxYear(payslips, taxYear), [payslips, taxYear]);
  const totals = useMemo(() => sumPayslips(yearSlips), [yearSlips]);
  const hasPay = yearSlips.length > 0;
  const expectedMonthly = hasSalary ? results.netTakeHome / 12 : 0;
  const bars = useMemo(() => monthlyPay(payslips, taxYear, expectedMonthly, todayIso), [payslips, taxYear, expectedMonthly, todayIso]);
  const ticks = useMemo(() => moneyTicks(Math.max(0, ...bars.map(b => b.value))), [bars]);
  const axisTop = ticks[ticks.length - 1] ?? 0;
  const heights = useMemo(() => barHeights(bars, axisTop || undefined), [bars, axisTop]);
  const shares = useMemo(() => payShare(totals), [totals]);
  const orgs = useEmployerOrgs();
  const recent = useMemo(
    () => [...payslips].sort((a, b) => b.payDate.localeCompare(a.payDate)).slice(0, 3),
    [payslips],
  );
  const payday = useMemo(() => getNextPaydayDetails(settings, bankHolidaysList), [settings, bankHolidaysList]);
  const leave = useMemo(() => {
    if (!(settings.workHolidays > 0)) return null;
    const asOf = toISODate(today);
    const holidays = getNormalizedHolidays(settings, holidayDefaults);
    // Same leave year and carry-in as the Leave tab, so the two never disagree.
    const policy = normalizeLeavePolicy(settings.leavePolicy);
    const year = leaveYearOfDate(asOf, policy.leaveYearStartMonth) ?? today.getFullYear();
    const base = {
      asOf, allowance: settings.workHolidays, holidays, region: settings.ukRegion || 'england-and-wales',
      fetchedBankHolidays, fetchedBankHolidaysMap, birthdayLeaveEnabled: !!settings.birthdayLeaveEnabled,
      birthdayLeaveRule: settings.birthdayLeaveRule,
      birthday: settings.birthdayMonth && settings.birthdayDay ? { month: settings.birthdayMonth, day: settings.birthdayDay } : null,
      policy,
    };
    const last = summarizeLeaveYear({ ...base, year: year - 1 });
    const carriedInDays = policy.maxCarryOverDays > 0 && last.allowanceUsed > 0
      ? Math.min(policy.maxCarryOverDays, Math.max(0, last.remaining))
      : 0;
    return summarizeLeaveYear({ ...base, year, carriedInDays });
  }, [settings, holidayDefaults, fetchedBankHolidays, fetchedBankHolidaysMap, today]);

  const taxNi = totals.incomeTax + totals.nationalInsurance;
  const taxNiPct = percentOf(taxNi, totals.gross);
  const noPay = `No payslips in ${yearLabel} yet`;
  const move = payday ? paydayMoveNote(payday.adjusted, payday.adjustReason) : null;
  const extraMonth = bars.find(b => b.extra > 0);
  const chartLabel = `Monthly take-home, ${yearLabel}: ${bars.map(b => (b.kind === 'none' ? `${b.label} none` : `${b.label} ${formatGBPNoPence(b.value)}${b.kind === 'expected' ? ' expected' : ''}`)).join(', ')}`;
  const periods = [
    { label: 'Year', net: breakdownRates.postTax.annual, gross: breakdownRates.preTax.annual, unit: '' },
    { label: 'Month', net: breakdownRates.postTax.monthly, gross: breakdownRates.preTax.monthly, unit: '' },
    { label: 'Week', net: breakdownRates.postTax.weekly, gross: breakdownRates.preTax.weekly, unit: '' },
    { label: 'Day', net: breakdownRates.postTax.daily, gross: breakdownRates.preTax.daily, unit: '' },
    { label: 'Hour', net: breakdownRates.postTax.hourly, gross: breakdownRates.preTax.hourly, unit: ` · ${settings.workingHoursPerDay} h` },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6 [container-type:inline-size]">
      <p className="text-sm text-muted-foreground">
        {yearLabel} tax year · {yearSlips.length} {yearSlips.length === 1 ? 'payslip' : 'payslips'} in
      </p>

      <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 [@container(min-width:56rem)]:grid-cols-4">
        <Tile label="Take-home so far" value={hasPay ? formatGBPNoPence(totals.net) : '–'} detail={hasPay ? `from ${formatGBPNoPence(totals.gross)} earned` : noPay} />
        <Tile
          label="Tax & NI paid"
          value={hasPay ? formatGBPNoPence(taxNi) : '–'}
          detail={hasPay ? `${taxNiPct === null ? '' : `${taxNiPct}% of `}${formatGBPNoPence(totals.gross)} earned` : noPay}
        />
        <Tile
          label="Into pension"
          value={hasPay ? formatGBPNoPence(totals.pensionEmployee) : '–'}
          detail={hasPay ? `+ ${formatGBPNoPence(totals.pensionEmployer)} from employer` : noPay}
        />
        <Tile
          label="Next payday"
          value={payday && (hasSalary || hasPay) ? paydayFormat.format(payday.date) : '–'}
          detail={payday && (hasSalary || hasPay)
            ? `${daysUntilText(payday.daysRemaining)}${move ? ` · ${move}` : ''}`
            : 'Set your pay day in Your setup'}
        />
      </div>

      <div className="flex flex-wrap gap-4">
        <section aria-label="Monthly pay" className={cn(CARD, 'flex min-w-0 flex-[999_1_480px] flex-col gap-5 p-6')}>
          <h2 className="text-base font-bold">Monthly pay</h2>
          {bars.some(b => b.kind !== 'none') ? (
            <>
              <div role="img" aria-label={chartLabel} className="flex gap-2">
                <div aria-hidden="true" className="relative h-48 w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                  {ticks.map(t => (
                    <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / axisTop) * 100}%` }}>{axisMoney(t)}</span>
                  ))}
                </div>
                <div className="relative h-48 min-w-0 flex-1">
                  {ticks.map(t => (
                    <div key={t} aria-hidden="true" className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: `${(t / axisTop) * 100}%` }} />
                  ))}
                  <div className="relative grid h-full grid-cols-12 items-end gap-2">
                    {bars.map((b, i) => (
                      <div
                        key={b.label}
                        style={{ height: `${Math.max(heights[i], b.kind === 'none' ? 0 : 2)}%` }}
                        className={cn('rounded-t-md', b.kind === 'actual' ? 'bg-positive' : 'bg-positive/30')}
                      />
                    ))}
                  </div>
                </div>
              </div>
              {/* ml-14 = the axis column (w-12) plus its gap, so labels sit under their bars. */}
              <div aria-hidden="true" className="ml-14 grid grid-cols-12 gap-2 text-center text-xs text-muted-foreground">
                {bars.map(b => <span key={b.label} className="min-w-0 truncate">{b.label}</span>)}
              </div>
              <span className="text-xs text-muted-foreground">
                {bars.some(b => b.kind === 'expected') ? 'Pale bars are expected pay. ' : ''}
                {bars.some((b, i) => b.kind === 'none' && bars.slice(i + 1).some(n => n.kind === 'actual')) ? 'A gap is a month with no payslip. ' : ''}
                {extraMonth ? `${extraMonth.label} includes ${formatGBPNoPence(extraMonth.extra)} of extra pay.` : ''}
              </span>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Monthly bars appear once you add a payslip or set your salary in Your setup.
            </p>
          )}
        </section>

        <section aria-label="Where your pay goes" className={cn(CARD, 'flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-6')}>
          <h2 className="text-base font-bold">Where your pay goes</h2>
          {shares.length ? (
            <ul className="flex flex-col gap-4 text-sm">
              {shares.map(row => (
                <li key={row.key} className="flex flex-col gap-2">
                  <div className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">{row.label}</span>
                    <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                      <span className="text-xs text-muted-foreground">{sharePercent(row.pct)}</span>
                      <b>{formatGBPNoPence(row.amount)}</b>
                    </span>
                  </div>
                  <div aria-hidden="true" className="h-2 rounded-full bg-muted">
                    <div className={cn('h-full rounded-full', SHARE_COLOUR[row.key])} style={{ width: `${row.pct}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{noPay}. Add a payslip to see how your pay splits.</p>
          )}
        </section>
      </div>

      <section aria-label="Your pay per period" className={cn(CARD, 'flex flex-col gap-4 p-6')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold">Your pay, per period</h2>
          <Link to={pathForIncome('breakdown')} className={LINK}>Full breakdown →</Link>
        </div>
        {hasSalary ? (
          <div className="grid grid-cols-2 gap-3 [&>*:last-child]:col-span-2 [@container(min-width:40rem)]:grid-cols-5 [@container(min-width:40rem)]:[&>*:last-child]:col-span-1">
            {periods.map(p => (
              <div key={p.label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-muted px-4 py-3">
                <Label>{p.label}</Label>
                <b className="break-words text-lg">{p.label === 'Hour' ? formatGBP(p.net) : formatGBPNoPence(p.net)}</b>
                <span className="break-words text-xs text-muted-foreground">
                  of {p.label === 'Hour' ? formatGBP(p.gross) : formatGBPNoPence(p.gross)}{p.unit}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Set your salary in Your setup to see what you earn per month, week, day and hour.</p>
        )}
      </section>

      <div className="flex flex-wrap gap-4">
        <section aria-label="Recent payslips" className={cn(CARD, 'flex min-w-0 flex-[999_1_480px] flex-col gap-3 p-6')}>
          <h2 className="text-base font-bold">Recent payslips</h2>
          {recent.length ? (
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="w-2/5 py-2 font-normal">Payslip</th>
                  <th scope="col" className="py-2 pl-4 text-right font-normal">Gross</th>
                  <th scope="col" className="py-2 pl-4 text-right font-normal">Take-home</th>
                  <th scope="col" className="hidden w-24 py-2 pl-4 text-right font-normal sm:table-cell">PDF</th>
                </tr>
              </thead>
              <tbody>
                {recent.map(p => {
                  const when = dayOf(p.payDate);
                  const valid = !Number.isNaN(when.getTime());
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onOpenPayslip(p)}
                      className="cursor-pointer border-t border-border transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/40"
                    >
                      <th scope="row" className="py-2 text-left font-bold">
                        <button
                          type="button"
                          data-payslip-row={p.id}
                          onClick={e => { e.stopPropagation(); onOpenPayslip(p); }}
                          className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        >
                          <EmployerMark employer={p.employer} orgs={orgs} />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate">{valid ? monthFormat.format(when) : p.payDate}</span>
                            <span className="truncate text-xs font-normal text-muted-foreground">
                              {p.employer ? `${p.employer} · ` : ''}{valid ? slipFormat.format(when) : ''}
                            </span>
                          </span>
                        </button>
                      </th>
                      <td className="py-3 pl-4 text-right tabular-nums text-muted-foreground">{formatGBP(p.gross)}</td>
                      <td className="py-3 pl-4 text-right font-bold tabular-nums">{formatGBP(p.net)}</td>
                      <td className="hidden py-3 pl-4 text-right sm:table-cell">
                        <span className={cn('rounded-full px-2 py-1 text-xs font-bold', p.storagePath ? 'bg-positive/10 text-positive' : 'bg-chart-4/10 text-chart-4')}>
                          {p.storagePath ? 'Saved' : 'No PDF'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted-foreground">No payslips yet. Add one from the Payslips tab and it shows here.</p>
          )}
          <Link to={pathForIncome('payslips')} className={cn(LINK, 'self-start')}>See all payslips →</Link>
        </section>

        <section aria-label="Your setup" className={cn(CARD, 'flex min-w-0 flex-[1_1_320px] flex-col gap-2 p-6 text-sm')}>
          <h2 className="mb-1 text-base font-bold">Your setup</h2>
          {!hasSalary && <p className="text-muted-foreground">No salary set yet. Edit your setup to add one.</p>}
          <SetupRow label="Salary" value={hasSalary ? formatGBPNoPence(settings.grossSalary) : 'Not set'} />
          <SetupRow label="Tax code" value={settings.taxCode || 'Not set'} />
          <SetupRow label="Region" value={REGION[settings.ukRegion] ?? 'England & Wales'} />
          <SetupRow
            label="Pension"
            value={settings.personalPensionPercent > 0 ? `${settings.personalPensionPercent}% ${PENSION_TYPE_LABEL[settings.pensionType].toLowerCase()}` : 'None'}
          />
          <SetupRow label="Student loan" value={getPlanName(settings.studentLoanPlan) ?? 'None'} />
          <SetupRow
            label="Leave left"
            last
            value={
              <Link to={pathForIncome('leave')} className="inline-flex min-h-11 items-center font-bold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {leave ? `${fmtDays(leave.remaining)} of ${fmtDays(leave.allowance)} days` : 'Open leave'}
              </Link>
            }
          />
          <button type="button" onClick={onEditSetup} className={cn(LINK, 'self-start')}>Edit setup</button>
        </section>
      </div>
    </div>
  );
}

function SetupRow({ label, value, last }: { label: string; value: ReactNode; last?: boolean }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 py-2', !last && 'border-b border-border')}>
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <b className="min-w-0 break-words text-right">{value}</b>
    </div>
  );
}
