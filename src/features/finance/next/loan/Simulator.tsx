import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Clock, Minus, Percent, Plus, Table2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import {
  STUDENT_LOAN_PLAN_LABELS,
  STUDENT_LOAN_WRITE_OFF_YEARS,
  academicYearDraws,
  firstRepaymentDue,
  simulateStudentLoan,
  studentLoanLedger,
  toISODate,
  type StudentLoanPlanKey,
  type StudentLoanSimInput,
} from '@/lib/finance';
import { cn } from '@/lib/utils';
import { StudentLoanLedger } from '../../components/StudentLoanLedger';
import { StudentLoanTimeline } from '../../components/StudentLoanTimeline';
import { useFinanceData } from '../../FinanceDataContext';
import { useStudentLoanRules } from '../../useStudentLoanRules';
import { CARD, LINK } from '../ui';
import { Est, NumberField, PAGE, QUIET, STAYS, VERDICT } from './bits';
import { monthYear, numberOr, roughly, taxYearLabel, verdictOf, type YearRow } from './loan-model';
import { LoanRows, NoRatesNotice, Notices, useLoanRows, type LoanRow } from './LoanRows';
import { Rates } from './Rates';
import { ThisMonth } from './ThisMonth';
import type { Assumptions } from './useAssumptions';
import { WhatYouOwe } from './WhatYouOwe';

const PLANS = Object.keys(STUDENT_LOAN_PLAN_LABELS) as StudentLoanPlanKey[];
const DEFAULT_YEAR: YearRow = { tuition: '9535', maintenance: '6000' };
const FALLBACK_SALARY = 30000;

export interface SimulatedLoan { plan: StudentLoanPlanKey; courseStart: string; years: YearRow[]; salary: string }

export const newSimulatedLoan = (): SimulatedLoan => ({
  plan: 'plan5',
  courseStart: `${new Date().getFullYear()}-09-01`,
  years: [DEFAULT_YEAR, DEFAULT_YEAR, DEFAULT_YEAR],
  salary: '',
});

/** Any loan at all, run through the same engine as your own. Nothing typed here is saved. */
export function Simulator({ backTo, sim, onSim, onUseMine, guesses, real, onReal }: {
  backTo: string;
  sim: SimulatedLoan;
  onSim: (patch: Partial<SimulatedLoan>) => void;
  /** Fills the form from your own loan; unset without one. */
  onUseMine?: () => void;
  guesses: Assumptions;
  real: boolean;
  onReal: (real: boolean) => void;
}) {
  const { settings } = useFinanceData();
  const { rows: rateRows, rowNow, planRules } = useStudentLoanRules();
  const today = toISODate(new Date());
  const { open, toggle, tab, setTab, ratesRef, addRates } = useLoanRows('assumed');
  const backRef = useRef<HTMLAnchorElement>(null);

  // A page of its own, though the address changes only after the "?": start at its top.
  useEffect(() => {
    document.querySelector('.app-frame')?.scrollTo(0, 0);
    backRef.current?.focus({ preventScroll: true });
  }, []);

  const { plan, courseStart, years } = sim;
  const courseEnd = `${Number(courseStart.slice(0, 4)) + years.length}-06-30`;
  const firstDue = firstRepaymentDue(courseEnd);
  // The salary field means "now" once repayments have begun, and "starting
  // salary" before -- so a loan already in repayment is not charged against
  // today's pay back in its first year.
  const salaryFrom = firstDue > today ? firstDue : today;
  const salary = settings.grossSalary || FALLBACK_SALARY;
  const input: StudentLoanSimInput = {
    plan,
    draws: academicYearDraws(courseStart, years.map(y => ({ tuition: numberOr(y.tuition), maintenance: numberOr(y.maintenance) }))),
    courseEnd,
    salary: numberOr(sim.salary, salary),
    salaryFrom,
    salaryGrowth: guesses.payRises,
    ...planRules(plan),
    writeOffYears: STUDENT_LOAN_WRITE_OFF_YEARS[plan],
    assumptions: guesses.assumptions,
    rateSchedule: rateRows,
    slcTiming: guesses.slcTiming,
    today,
  };
  // Stringified so the memo follows the values, not the object rebuilt each render.
  const inputKey = JSON.stringify(input);
  const result = useMemo(() => simulateStudentLoan(JSON.parse(inputKey) as StudentLoanSimInput), [inputKey]);
  const ledgerNow = useMemo(() => studentLoanLedger(result).months.find(m => m.date === `${today.slice(0, 7)}-01`), [result, today]);
  const running = result.months.length > 0;
  const [verdict, when] = verdictOf(result);
  const setYear = (k: number, patch: Partial<YearRow>) => onSim({ years: years.map((y, j) => (j === k ? { ...y, ...patch } : y)) });

  const rows: LoanRow[] = [
    ...(running ? [
      { key: 'ledger', icon: Table2, name: 'Paid and interest', body: () => <StudentLoanLedger result={result} today={today} realTerms={real} /> },
      { key: 'months', icon: Clock, name: 'Month by month', figure: `to ${result.months[result.months.length - 1].date.slice(0, 4)}`, body: () => <StudentLoanTimeline result={result} realTerms={real} today={today} /> },
    ] : []),
    { key: 'rates', icon: Percent, name: 'Rates and assumptions', body: () => <div ref={ratesRef} tabIndex={-1} className="outline-none"><Rates id="sim" tab={tab} onTab={setTab} guesses={guesses} plan={plan} /></div> },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Link ref={backRef} to={backTo} className={cn(LINK, 'my-0 -ml-1 self-start pr-2')}><ChevronLeft className="size-4" aria-hidden="true" />Student loan</Link>
      <div className={PAGE}>
        <section aria-label="Simulated loan" className={cn(CARD, STAYS, 'flex min-w-0 flex-col gap-4 p-4 [container-type:inline-size] sm:p-6')}>
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">Simulator · nothing is saved</span>
            {running ? (
              <>
                <p className={VERDICT}>{verdict} <b>{when}</b></p>
                <p className="m-0 text-sm text-muted-foreground">
                  You pay <b className="whitespace-nowrap tabular-nums text-foreground">{roughly(real ? result.totalPaidReal : result.totalPaid)}</b><Est />{real && ' in today’s money'} on {formatWholeGBP(result.totalDrawn)} borrowed.
                </p>
              </>
            ) : <p className="m-0 text-sm">Add some borrowing to see how it plays out.</p>}
          </div>
          {running && (
            <WhatYouOwe
              result={result}
              from={salaryFrom}
              today={today}
              real={real}
              onReal={onReal}
              first={firstDue > today ? <p className="m-0 text-sm">Repayments start in {monthYear(firstDue)}.</p>
                : ledgerNow ? <ThisMonth month={ledgerNow} /> : <p className="m-0 text-sm">Nothing moves this month.</p>}
            />
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          <section aria-label="The loan" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 [container-type:inline-size] sm:p-6')}>
            <div className="flex min-h-11 items-center justify-between gap-3">
              <h2 className="text-base font-bold">The loan</h2>
              {onUseMine && <button type="button" onClick={onUseMine} className={cn(QUIET, 'bg-muted')}>Use my loan</button>}
            </div>
            <div className="grid grid-cols-1 gap-4 [@container(min-width:20rem)]:grid-cols-2 [@container(min-width:38rem)]:grid-cols-4 [&>*]:min-w-0">
              <div className="flex flex-col gap-2">
                <Label htmlFor="sim-plan" className="text-xs text-muted-foreground">Plan</Label>
                <Select value={plan} onValueChange={v => onSim({ plan: v as StudentLoanPlanKey })}>
                  <SelectTrigger id="sim-plan" className="[@media(pointer:coarse)]:!min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>{PLANS.map(p => <SelectItem key={p} value={p}>{STUDENT_LOAN_PLAN_LABELS[p]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="sim-start" className="text-xs text-muted-foreground">Course starts</Label>
                <Input id="sim-start" type="date" value={courseStart} onChange={e => e.target.value && onSim({ courseStart: e.target.value })} />
              </div>
              <NumberField id="sim-salary" label={firstDue > today ? `Starting salary, ${firstDue.slice(0, 4)} (£)` : 'Salary now (£)'} value={sim.salary || String(salary)} onChange={v => onSim({ salary: v })} />
              <NumberField id="sim-rises" label="Pay rises, % a year" value={guesses.text.payRises} onChange={v => guesses.set('payRises', v)} />
            </div>
            <div className="flex items-center gap-2" role="group" aria-label="Course length">
              <Button type="button" variant="secondary" size="icon" className="rounded-full" aria-label="One year shorter" disabled={years.length <= 1} onClick={() => onSim({ years: years.slice(0, -1) })}>
                <Minus className="h-4 w-4" aria-hidden />
              </Button>
              <span aria-live="polite" className="min-w-24 text-center text-sm tabular-nums">{years.length}-year course</span>
              <Button type="button" variant="secondary" size="icon" className="rounded-full" aria-label="One year longer" disabled={years.length >= 7} onClick={() => onSim({ years: [...years, years[years.length - 1] ?? DEFAULT_YEAR] })}>
                <Plus className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            <table className="w-full table-fixed text-sm">
              <caption className="sr-only">Borrowing per academic year</caption>
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="w-20 pb-2 font-normal">Year</th>
                  <th scope="col" className="pb-2 font-normal">Tuition (£)</th>
                  <th scope="col" className="pb-2 pl-2 font-normal">Living (£)</th>
                </tr>
              </thead>
              <tbody>
                {years.map((y, k) => (
                  <tr key={k}>
                    <th scope="row" className="py-1 text-left font-normal text-muted-foreground">{taxYearLabel(Number(courseStart.slice(0, 4)) + k)}</th>
                    <td className="py-1"><Input inputMode="decimal" aria-label={`Year ${k + 1} tuition`} value={y.tuition} onChange={e => setYear(k, { tuition: e.target.value })} className="tabular-nums" /></td>
                    <td className="py-1 pl-2"><Input inputMode="decimal" aria-label={`Year ${k + 1} living costs`} value={y.maintenance} onChange={e => setYear(k, { maintenance: e.target.value })} className="tabular-nums" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="m-0 text-xs text-muted-foreground">
              Course ends {monthYear(courseEnd)}. Repayments from {monthYear(firstDue)}. Any left is written off {STUDENT_LOAN_WRITE_OFF_YEARS[plan]} years later.
            </p>
          </section>
          {!rowNow && <Notices><NoRatesNotice onAdd={addRates} /></Notices>}
          <LoanRows label="More about this loan" rows={rows} open={open} onToggle={toggle} />
        </div>
      </div>
    </div>
  );
}
