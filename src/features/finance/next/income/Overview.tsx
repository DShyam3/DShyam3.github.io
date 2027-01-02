import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from '@/components/ui/icons';
import { useChoice } from '@/hooks/useChoice';
import { cn } from '@/lib/utils';
import { toISODate } from '@/lib/finance/dates';
import { inTaxYear, sumPayslips, taxYearOf, type Payslip } from '@/lib/finance/payslip';
import { paydaysMet } from '@/lib/finance/pay-received';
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
import { pathForTab } from '../../surfaces';
import { useThings } from '../links/context';
import { MonthBars, PRESS } from '../links/pieces';
import { dayKey, monthName } from '../links/things';
import { CARD, FIGURE, Label, Leading, LINK, Press, ROW, STACK, Tile, type Leads } from '../ui';
import { EmployerMark, useEmployerOrgs } from './EmployerMark';
import { taxYearLabel } from './payslips-model';
import {
  daysUntilText, monthlyPay, paydayMoveNote, payShare, percentOf, taxMonthIndex,
} from './overview-model';

/** One colour for each part of the pay, the same in the tiles and the split, except NI, which shares the tax tile. */
const SHARE_COLOUR = { net: 'bg-positive', tax: 'bg-chart-5', ni: 'bg-chart-4', pension: 'bg-chart-2', loan: 'bg-muted-foreground', other: 'bg-chart-3' } as const;
/** Where each part of the pay can be read in full. */
const SHARE_TO = {
  net: pathForIncome('payslips'), tax: pathForIncome('tax-years'), ni: pathForIncome('tax-years'),
  pension: pathForTab('retirement'), loan: pathForTab('student-loan'), other: pathForIncome('payslips'),
} as const;
const REGION: Record<string, string> = { 'england-and-wales': 'England & Wales', scotland: 'Scotland', 'northern-ireland': 'Northern Ireland' };

const paydayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const slipFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long' });

const dayOf = (iso: string): Date => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

export function Overview({ onEditSetup, onOpenPayslip }: { onEditSetup: () => void; onOpenPayslip: (p: Payslip) => void }) {
  const { payslips, received, settings, bankHolidaysList, fetchedBankHolidays, fetchedBankHolidaysMap, holidayDefaults } = useFinanceData();
  const { results, breakdownRates } = useFinanceTotals();
  const { openThing } = useThings();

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
  const monthKey = (i: number) => `${i < 9 ? taxYear : taxYear + 1}-${String(((i + 3) % 12) + 1).padStart(2, '0')}`;
  const [picked, setPicked] = useState<string>();
  // The latest payslip, until a month is pressed.
  const chosenAt = Math.max(0, picked ? bars.findIndex((_, i) => monthKey(i) === picked) : bars.map(b => b.kind).lastIndexOf('actual'));
  const chosen = bars[chosenAt]!;
  const chosenName = monthName(monthKey(chosenAt), todayIso);
  const chosenSlips = yearSlips.filter(p => taxMonthIndex(p.payDate, taxYear) === chosenAt);
  const shares = useMemo(() => payShare(totals), [totals]);
  const orgs = useEmployerOrgs();
  const recent = useMemo(
    () => [...payslips].sort((a, b) => b.payDate.localeCompare(a.payDate)).slice(0, 3),
    [payslips],
  );
  const payday = useMemo(() => getNextPaydayDetails(settings, bankHolidaysList, paydaysMet(received.pays)), [settings, bankHolidaysList, received]);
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

  const [shown, setShown] = useChoice('show', ['', 'setup'], '');
  // Anything missing keeps it open: it is what is asking to be filled in.
  const missing = !hasSalary || !settings.taxCode || !payday || !leave;
  const setupOpen = missing || shown === 'setup';
  const heading = <h2 className="text-base font-bold">Your setup</h2>;

  const taxNi = totals.incomeTax + totals.nationalInsurance;
  const taxNiPct = percentOf(taxNi, totals.gross);
  const noPay = `No payslips in ${yearLabel} yet`;
  const move = payday ? paydayMoveNote(payday.adjusted, payday.adjustReason) : null;
  const periods = [
    { label: 'Year', net: breakdownRates.postTax.annual, gross: breakdownRates.preTax.annual, unit: '' },
    { label: 'Month', net: breakdownRates.postTax.monthly, gross: breakdownRates.preTax.monthly, unit: '' },
    { label: 'Week', net: breakdownRates.postTax.weekly, gross: breakdownRates.preTax.weekly, unit: '' },
    { label: 'Day', net: breakdownRates.postTax.daily, gross: breakdownRates.preTax.daily, unit: '' },
    { label: 'Hour', net: breakdownRates.postTax.hourly, gross: breakdownRates.preTax.hourly, unit: ` · ${settings.workingHoursPerDay} h` },
  ];

  return (
    <div className={STACK}>
      <p className="text-sm text-muted-foreground">
        {yearLabel} tax year · {yearSlips.length} {yearSlips.length === 1 ? 'payslip' : 'payslips'} in
      </p>

      <div className="grid grid-cols-2 gap-4 lg:gap-6 [@container(min-width:56rem)]:grid-cols-4">
        <Tile
          label="Next payday"
          ink="bg-chart-4"
          onOpen={payday && (hasSalary || hasPay) ? () => openThing(dayKey(toISODate(payday.date))) : onEditSetup}
          value={payday && (hasSalary || hasPay) ? paydayFormat.format(payday.date) : '–'}
          detail={payday && (hasSalary || hasPay)
            ? `${daysUntilText(payday.daysRemaining)}${move ? ` · ${move}` : ''}`
            : 'Set your pay day in Your setup'}
        />
        <Tile label="Take-home so far" ink={SHARE_COLOUR.net} value={hasPay ? formatGBPNoPence(totals.net) : '–'} detail={hasPay ? `from ${formatGBPNoPence(totals.gross)} earned` : noPay} to={pathForIncome('payslips')} />
        <Tile
          label="Tax & NI paid"
          ink={SHARE_COLOUR.tax}
          to={pathForIncome('tax-years')}
          value={hasPay ? formatGBPNoPence(taxNi) : '–'}
          detail={hasPay ? `${taxNiPct === null ? '' : `${taxNiPct}% of `}${formatGBPNoPence(totals.gross)} earned` : noPay}
        />
        <Tile
          label="Into pension"
          ink={SHARE_COLOUR.pension}
          to={pathForTab('retirement')}
          value={hasPay ? formatGBPNoPence(totals.pensionEmployee) : '–'}
          detail={hasPay ? `+ ${formatGBPNoPence(totals.pensionEmployer)} from employer` : noPay}
        />
      </div>

      <div className="flex flex-wrap gap-4 lg:gap-6">
        <section aria-label="Monthly pay" className={cn(CARD, 'flex min-w-0 flex-[999_1_480px] flex-col gap-4 p-4 sm:p-6')}>
          <h2 className="text-base font-bold">Monthly pay</h2>
          {bars.some(b => b.kind !== 'none') ? (
            <>
              <div className="min-h-16" aria-live="polite">
                <div className="flex flex-wrap items-start justify-between gap-x-3">
                  <p className={cn(FIGURE, 'text-3xl')}>{chosen.kind === 'none' ? '–' : formatGBP(chosen.value)}</p>
                  {chosenSlips.map(p => (
                    <button key={p.id} type="button" onClick={() => onOpenPayslip(p)} className={cn(LINK, 'shrink-0')}>Payslip{chosenSlips.length > 1 && ` ${slipFormat.format(dayOf(p.payDate))}`} →</button>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">
                  {chosen.kind === 'none' ? `No payslip in ${chosenName}` : `${chosen.kind === 'expected' ? 'Expected' : 'Take-home'} in ${chosenName}`}
                  {chosen.extra > 0 && `, with ${formatGBP(chosen.extra)} extra pay`}
                </p>
              </div>
              <MonthBars
                tall
                ink="bg-chart-1"
                today={todayIso}
                onPick={setPicked}
                bars={{ what: 'Take-home', on: monthKey(chosenAt), months: bars.map((b, i) => ({ month: monthKey(i), value: b.value, expected: b.kind === 'expected' })) }}
              />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Monthly bars appear once you add a payslip or set your salary in Your setup.
            </p>
          )}
        </section>

        <section aria-label="Where your pay goes" className={cn(CARD, 'flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-4 sm:p-6')}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="text-base font-bold">Where your pay goes</h2>
            <Link to={pathForIncome('tax-years')} className={LINK}>Tax by year →</Link>
          </div>
          {shares.length ? (
            <ul className="flex flex-col gap-1 text-sm">
              {shares.map(row => (
                <li key={row.key}><Press to={SHARE_TO[row.key]} className={cn('-mx-2 flex min-h-11 flex-col gap-2 rounded-xl p-2', PRESS)}>
                  <span className="flex justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1"><span className="truncate">{row.label}</span><Leading /></span>
                    <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                      <span className="text-xs text-muted-foreground">{row.share}</span>
                      <b>{formatGBPNoPence(row.amount)}</b>
                    </span>
                  </span>
                  <span aria-hidden="true" className="ticks block h-3 bg-muted">
                    <span className={cn('block h-full', SHARE_COLOUR[row.key])} style={{ width: `${row.pct}%` }} />
                  </span>
                </Press></li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{noPay}. Add a payslip to see how your pay splits.</p>
          )}
        </section>
      </div>

      <section aria-label="Your pay per period" className={cn(CARD, 'flex flex-col gap-4 p-4 sm:p-6')}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="text-base font-bold">Your pay, per period</h2>
          <Link to={pathForIncome('breakdown')} className={LINK}>Full breakdown →</Link>
        </div>
        {hasSalary ? (
          <div className="grid grid-cols-2 gap-4 [&>*:last-child]:col-span-2 [@container(min-width:48rem)]:grid-cols-5 [@container(min-width:48rem)]:[&>*:last-child]:col-span-1">
            {periods.map(p => (
              <div key={p.label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-positive/10 px-3 py-3">
                <Label>{p.label}</Label>
                <b className="break-words text-base text-positive">{p.label === 'Hour' ? formatGBP(p.net) : formatGBPNoPence(p.net)}</b>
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

      <div className="flex flex-wrap items-start gap-4 lg:gap-6">
        <section aria-label="Recent payslips" className={cn(CARD, 'flex min-w-0 flex-[999_1_480px] flex-col gap-4 p-4 sm:p-6')}>
          <h2 className="text-base font-bold">Recent payslips</h2>
          {recent.length ? (
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 font-normal sm:w-2/5">Payslip</th>
                  <th scope="col" className="hidden py-2 pl-4 text-right font-normal sm:table-cell">Gross</th>
                  <th scope="col" className="w-28 py-2 pl-4 text-right font-normal sm:w-auto">Take-home</th>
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
                              {[valid && slipFormat.format(when), p.employer].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </button>
                      </th>
                      <td className="hidden py-3 pl-4 text-right tabular-nums text-muted-foreground sm:table-cell">{formatGBP(p.gross)}</td>
                      <td className="py-3 pl-4 text-right font-bold tabular-nums text-positive">{formatGBP(p.net)}</td>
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

        <section aria-label="Your setup" className={cn(CARD, 'flex min-w-0 flex-[1_1_320px] flex-col text-sm', setupOpen ? 'gap-2 p-4 sm:p-6' : 'px-4 py-1 sm:px-6')}>
          {missing ? heading : (
            <button type="button" aria-expanded={setupOpen} onClick={() => setShown(setupOpen ? '' : 'setup')} className={cn(ROW, setupOpen && 'min-h-11 py-0')}>
              <span className="flex min-w-0 flex-1 flex-col">
                {heading}
                {!setupOpen && <span className="text-xs text-muted-foreground">{formatGBPNoPence(settings.grossSalary)} salary · {settings.taxCode} · {fmtDays(leave.remaining)} days leave left</span>}
              </span>
              <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', setupOpen && 'rotate-180')} />
            </button>
          )}
          {setupOpen && (
            <>
              {!hasSalary && <p className="text-muted-foreground">No salary set yet. Edit your setup to add one.</p>}
              <SetupRow onOpen={onEditSetup} label="Salary" value={hasSalary ? formatGBPNoPence(settings.grossSalary) : 'Not set'} />
              <SetupRow onOpen={onEditSetup} label="Tax code" value={settings.taxCode || 'Not set'} />
              <SetupRow onOpen={onEditSetup} label="Region" value={REGION[settings.ukRegion] ?? 'England & Wales'} />
              <SetupRow
                onOpen={onEditSetup}
                label="Pension"
                value={settings.personalPensionPercent > 0 ? `${settings.personalPensionPercent}% ${PENSION_TYPE_LABEL[settings.pensionType].toLowerCase()}` : 'None'}
              />
              <SetupRow {...(settings.studentLoanPlan === 'none' ? { onOpen: onEditSetup } : { to: pathForTab('student-loan') })} label="Student loan" value={getPlanName(settings.studentLoanPlan) ?? 'None'} />
              <SetupRow
                to={pathForIncome('leave')}
                label="Leave left"
                last
                value={leave ? `${fmtDays(leave.remaining)} of ${fmtDays(leave.allowance)} days` : 'Not set'}
              />
              <button type="button" onClick={onEditSetup} className={cn(LINK, 'self-start')}>Edit setup</button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function SetupRow({ label, value, last, ...leads }: Leads & { label: string; value: ReactNode; last?: boolean }) {
  return (
    <div className={cn(!last && 'border-b border-border')}>
      <Press {...leads} className={cn('-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-xl px-2 py-2', PRESS)}>
        <span className="flex shrink-0 items-center gap-1 text-muted-foreground">{label}<Leading /></span>
        <b className="min-w-0 break-words text-right">{value}</b>
      </Press>
    </div>
  );
}
