import { Fragment, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { exactTaxYearOf, UK_TAX_YEARS, ukTaxRules, ukTaxYearLabel } from '@/lib/finance/uk-tax-years';
import { useFinanceData } from '../../FinanceDataContext';
import { calculateFinance } from '../../finance-calcs';
import { useGlobalFiguresHidden } from '../../useHiddenFigures';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { pathForIncome } from './paths';
import { RateTables } from './RateTables';
import { cellText, paidYears, rateYears, sameSalaryYears, type TakeYear } from './tax-years-model';
import { CARD, LINK, Seg, STACK } from '../ui';
import { SEG_BOX } from '@/components/shared/segments';

const WIDE = 'hidden [@container(min-width:38rem)]:table-cell';
/** Read again in the opened year, so a phone leaves them out of the row. */
const WIDE_CELL: Record<string, string> = { top: WIDE, wage: WIDE, pension: WIDE, higher: 'hidden [@container(min-width:20rem)]:table-cell' };
const HEAD = 'py-2 pl-2 align-bottom font-normal sm:pl-3';

const share = (part: number, whole: number) => (part > 0 && whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '');

function RatesByYear() {
  const { settings } = useFinanceData();
  const [open, setOpen] = useState<number | null>(null);
  const id = useId();
  const { ukRegion: region, studentLoanPlan: loan } = settings;
  const years = useMemo(() => rateYears(region === 'scotland' ? 'scotland' : 'rUK', loan, new Date()), [region, loan]);
  const columns = years[0]!.cells;
  return (
    <section aria-label="The rates, by year" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6 [container-type:inline-size]')}>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-bold">The rates, by year</h2>
        <span className="text-sm text-muted-foreground"><b className="text-foreground">Bold</b> changed that year. Open a year for all of its rates.</span>
      </div>
      {/* Published rates, not the owner's figures, so the hidden-figures mask leaves them clear. */}
      <table data-reveal-figures="true" className="w-full text-xs tabular-nums min-[420px]:text-sm">
        <thead>
          <tr className="text-right text-xs text-muted-foreground">
            <th scope="col" className="py-2 text-left align-bottom font-normal">Tax year</th>
            {columns.map(c => <th key={c.key} scope="col" className={cn(HEAD, WIDE_CELL[c.key])}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {years.map(({ year, when, cells }) => {
            const isOpen = open === year;
            const rules = ukTaxRules(year);
            const more = cells.filter(c => c.key === 'wage' || c.key === 'pension');
            return (
              <Fragment key={year}>
                <tr className="border-t border-border text-right">
                  <th scope="row" className="py-1 text-left font-normal">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? `${id}-${year}` : undefined}
                      onClick={() => setOpen(isOpen ? null : year)}
                      className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>
                        {ukTaxYearLabel(year)}
                        {when !== 'past' && <span className="block text-xs text-muted-foreground">{when}</span>}
                      </span>
                      <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', isOpen && 'rotate-180')} />
                    </button>
                  </th>
                  {cells.map(c => (
                    <td key={c.key} className={cn('py-1 pl-2 sm:pl-3', WIDE_CELL[c.key], c.changed ? 'font-bold' : 'text-muted-foreground')}>
                      {cellText(c, formatWholeGBP, formatGBP)}{c.changed && <span className="sr-only"> (changed)</span>}
                    </td>
                  ))}
                </tr>
                {isOpen && (
                  <tr>
                    <td id={`${id}-${year}`} colSpan={cells.length + 1} className="pb-3">
                      <div className="flex flex-col gap-4 rounded-xl bg-well p-3 sm:p-4">
                        <RateTables region={region} loan={loan} rules={rules} className="[@container(min-width:44rem)]:grid [@container(min-width:44rem)]:grid-cols-3 [@container(min-width:44rem)]:gap-6" />
                        <p className="text-sm text-muted-foreground [@container(min-width:38rem)]:hidden">
                          {more.map((c, i) => <Fragment key={c.key}>{i > 0 && ' · '}{c.label} <b className="font-medium text-foreground">{cellText(c, formatWholeGBP, formatGBP)}</b></Fragment>)}
                        </p>
                        {rules.note && <p className="max-w-prose text-sm text-muted-foreground">{rules.note}</p>}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Take({ rows }: { rows: TakeYear[] }) {
  const hasLoan = rows.some(r => r.studentLoan > 0);
  const hasPension = rows.some(r => r.pension > 0);
  // The mask covers amounts only, and a tax share to a tenth gives the salary away.
  const hidden = useGlobalFiguresHidden();
  const amount = (part: number, whole: number) => (
    <>{formatWholeGBP(part)}<span className="block text-xs font-normal text-muted-foreground">{!hidden && share(part, whole)}</span></>
  );
  return (
    <table className="w-full text-xs tabular-nums min-[420px]:text-sm">
      <thead>
        <tr className="text-right text-xs text-muted-foreground">
          <th scope="col" className="py-2 text-left font-normal">Tax year</th>
          <th scope="col" className={cn(HEAD, WIDE)}>Earned</th>
          <th scope="col" className={HEAD}>Tax & NI</th>
          {hasLoan && <th scope="col" className={HEAD}>Loan</th>}
          {hasPension && <th scope="col" className={cn(HEAD, WIDE)}>Pension</th>}
          <th scope="col" className={HEAD}>You keep</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.year} className="border-t border-border text-right align-top">
            <th scope="row" className="py-2 text-left font-normal">
              {ukTaxYearLabel(r.year)}
              <span className="block text-xs text-muted-foreground">
                {r.slips !== undefined ? `${r.slips} payslip${r.slips === 1 ? '' : 's'}`
                  : r.gain === undefined ? '' : r.gain === 0 ? 'no change' : <span className={r.gain > 0 ? 'text-positive' : 'text-chart-5'}>{r.gain > 0 ? '+' : '−'}{formatWholeGBP(Math.abs(r.gain))}</span>}
              </span>
            </th>
            <td className={cn('py-2 pl-2 sm:pl-3', WIDE)}>{formatWholeGBP(r.gross)}</td>
            <td className="py-2 pl-2 sm:pl-3">{amount(r.taxAndNi, r.gross)}</td>
            {hasLoan && <td className="py-2 pl-2 sm:pl-3">{amount(r.studentLoan, r.gross)}</td>}
            {hasPension && <td className={cn('py-2 pl-2 sm:pl-3', WIDE)}>{amount(r.pension, r.gross)}</td>}
            <td className="py-2 pl-2 sm:pl-3 font-bold">{amount(r.net, r.gross)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function WhatTheyTake() {
  const { settings, payslips } = useFinanceData();
  const paid = useMemo(() => paidYears(payslips), [payslips]);
  const input = useMemo(() => calculateFinance(settings).taxInput, [settings]);
  const same = useMemo(() => (input.income > 0 ? sameSalaryYears(input) : []), [input]);
  const [asked, setAsked] = useState<'paid' | 'same' | null>(null);
  const view = asked ?? (paid.length > 0 ? 'paid' : 'same');
  return (
    <section aria-label="What came off your pay" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6 [container-type:inline-size]')}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-base font-bold">What comes off your pay</h2>
        <div role="group" aria-label="Which pay" className={SEG_BOX}>
          <Seg on={view === 'paid'} onClick={() => setAsked('paid')}>Payslips</Seg>
          <Seg on={view === 'same'} onClick={() => setAsked('same')}>Salary today</Seg>
        </div>
      </div>
      {view === 'paid'
        ? (paid.length > 0 ? <Take rows={paid} /> : <p className="text-sm text-muted-foreground">No payslips yet. <Link to={pathForIncome('payslips')} className="underline underline-offset-4">Add one</Link> and its tax year shows here.</p>)
        : (same.length > 0 ? (
          <>
            <Take rows={same} />
            <span className="text-xs text-muted-foreground">{formatWholeGBP(input.income)} in every year, with today’s pension{settings.studentLoanPlan === 'none' ? '' : ' and student loan plan'}, so only the rules change.</span>
          </>
        ) : <p className="text-sm text-muted-foreground">Set your salary in Your setup to see what each year’s rules would leave you.</p>)}
    </section>
  );
}

/** Every tax year since 2020/21: its rates, and what they took. */
export function TaxYears() {
  const last = UK_TAX_YEARS[UK_TAX_YEARS.length - 1]!;
  return (
    <div className={STACK}>
      <Link to={pathForIncome('')} className={cn(LINK, 'self-start')}>← Back to overview</Link>
      {exactTaxYearOf(new Date()) > last && (
        <p role="status" className={cn(CARD, 'p-4 text-sm sm:p-6')}>The app has no {ukTaxYearLabel(last + 1)} rates yet, so it still uses {ukTaxYearLabel(last)}’s.</p>
      )}
      <WhatTheyTake />
      <RatesByYear />
    </div>
  );
}
