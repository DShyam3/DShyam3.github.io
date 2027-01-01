import { useRef, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Clock, GraduationCap, Layers, ListChecks, Percent, SlidersHorizontal, Table2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import type { Debt } from '@/features/finance/finance-types';
import { formatGBP, formatWholeGBP } from '@/features/finance/utils/calculations';
import { STUDENT_LOAN_PLAN_LABELS } from '@/lib/finance';
import { studentLoanBorrowedByYear, studentLoanSteps } from '@/lib/finance/student-loan-summary';
import { formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { BalanceRecords } from '../../components/BalanceRecords';
import { StudentBeatInterest } from '../../components/BeatInterest';
import { LoanMovements } from '../../components/LoanMovements';
import { StudentLoanChecks } from '../../components/StudentLoanChecks';
import { StudentLoanLedger } from '../../components/StudentLoanLedger';
import { StudentLoanTimeline } from '../../components/StudentLoanTimeline';
import { useDebtMutations } from '../../useDebtMutations';
import { pathForIncome } from '../income/paths';
import { CARD, FIGURE, Leading, LINK, Press, ROW } from '../ui';
import { Est, HALVES, Line, LINES, PAGE, STAYS, VERDICT } from './bits';
import { BuildUp } from './BuildUp';
import { awayFrom, monthName, percent, roughly, signed, taxYearLabel, verdictOf } from './loan-model';
import { LoanRows, NoRatesNotice, Notice, Notices, RowFace, useLoanRows, type LoanRow } from './LoanRows';
import { Rates } from './Rates';
import { ThisMonth } from './ThisMonth';
import type { Assumptions } from './useAssumptions';
import { useMyLoan, type MyLoan as Mine } from './useMyLoan';
import { WhatYouOwe } from './WhatYouOwe';

const COURSE_END_NOTE = {
  saved: '',
  borrowing: 'from your last borrowing',
  start: 'assumed, three years',
  unknown: 'not known, set it in Edit',
} as const;

/** What was borrowed, year by year, and the dates that follow from the course. */
function Borrowed({ mine }: { mine: Mine }) {
  const { borrowed, borrowedGap, courseEnd, courseEndSource, firstDue, writeOffYears, today } = mine;
  const years = studentLoanBorrowedByYear(mine.borrowing);
  const split = years.some(y => y.tuition > 0);
  const note = COURSE_END_NOTE[courseEndSource];
  return (
    <div className={cn(years.length > 0 && HALVES)}>
      {years.length > 0 && (
        <table className="w-full text-xs [@container(min-width:18rem)]:text-sm">
          <caption className="sr-only">Borrowed by academic year</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="pb-2 font-normal">Year</th>
              {split && <th scope="col" className="pb-2 pl-1 text-right [@container(min-width:18rem)]:pl-2 font-normal">Tuition</th>}
              {split && <th scope="col" className="pb-2 pl-1 text-right [@container(min-width:18rem)]:pl-2 font-normal">Other</th>}
              <th scope="col" className="pb-2 pl-1 text-right [@container(min-width:18rem)]:pl-2 font-normal">Borrowed</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {years.map(y => (
              <tr key={y.year}>
                <th scope="row" className="py-1 text-left font-normal text-muted-foreground">{taxYearLabel(y.year)}</th>
                {split && <td className="py-1 pl-1 text-right [@container(min-width:18rem)]:pl-2">{formatWholeGBP(y.tuition)}</td>}
                {split && <td className="py-1 pl-1 text-right [@container(min-width:18rem)]:pl-2">{formatWholeGBP(y.other)}</td>}
                <td className="py-1 pl-1 text-right font-bold">{formatWholeGBP(y.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className={LINES}>
        <Line label="You borrowed" value={borrowed.source === 'none' ? 'Add it in Edit' : formatGBP(borrowed.total)} />
        {borrowedGap && <Line label={<>Now {borrowedGap.direction === 'more' ? 'above' : 'below'} that<Est /></>} value={signed(borrowedGap.direction === 'more' ? borrowedGap.amount : -borrowedGap.amount)} />}
        <Line label={<>Course ends{note && <small className="text-xs text-muted-foreground"> {note}</small>}</>} value={formatMonthYear(courseEnd)} />
        <Line label={firstDue > today ? 'Repayments start' : 'Repayments started'} value={formatMonthYear(firstDue)} />
        <Line label="Any left written off" value={`Apr ${Number(firstDue.slice(0, 4)) + writeOffYears}`} />
      </dl>
    </div>
  );
}

/** A figure at the top, and the row under the picture that explains it. */
const Fact = ({ label, onOpen, children }: { label: ReactNode; onOpen?: () => void; children: ReactNode }) => (
  <div className="min-w-0 last:text-right [@container(min-width:34rem)]:flex [@container(min-width:34rem)]:items-baseline [@container(min-width:34rem)]:justify-between">
    <dt className="whitespace-nowrap text-xs text-muted-foreground [@container(min-width:34rem)]:text-sm">{label}</dt>
    <dd className={cn(FIGURE, 'm-0 whitespace-nowrap text-[clamp(0.875rem,5cqi,1.5rem)] [@container(min-width:34rem)]:text-xl')}>
      <Press onOpen={onOpen} className={cn(LINK, 'my-0 text-[length:inherit] tracking-[inherit] text-foreground')}>{children}{onOpen && <><span className="sr-only">, show how</span><Leading className="size-3" /></>}</Press>
    </dd>
  </div>
);

/** Your loan: how it ends and what it costs until then, one picture of it, and everything else a press away. */
export function MyLoan({ loan, guesses, real, onReal, onEdit, simulatorRef }: {
  loan: Debt;
  guesses: Assumptions;
  real: boolean;
  onReal: (real: boolean) => void;
  onEdit: () => void;
  simulatorRef: RefObject<HTMLAnchorElement>;
}) {
  const mine = useMyLoan(loan, guesses);
  const { saveDebt } = useDebtMutations();
  const { open, toggle, show, tab, setTab, ratesRef, addRates } = useLoanRows('now');
  const cardRef = useRef<HTMLElement>(null);
  const { result, today, ledgerNow, pairs, latestReading, firstDue } = mine;
  const running = result.months.length > 0;
  const [verdict, when] = verdictOf(result);
  const away = awayFrom(today, result.endDate);
  const { leftToPay } = studentLoanSteps(result, today, { real });

  // The notice goes once saved, and its button with it.
  const saveRate = () => {
    void saveDebt({ ...loan, interestRate: mine.roundedRate, minPayment: mine.monthly });
    cardRef.current?.focus({ preventScroll: true });
  };

  const guessedEnd = mine.courseEndSource === 'start' || mine.courseEndSource === 'unknown';
  const notices = [
    guessedEnd && (
      <Notice key="course" action={<Button size="sm" variant="secondary" onClick={onEdit}>Add the date</Button>}>
        {mine.courseEndSource === 'start' ? `Your course is assumed to have ended in ${formatMonthYear(mine.courseEnd)}.` : 'When your course ended is not known.'} The write-off date depends on it.
      </Notice>
    ),
    !mine.ratesPublished && <NoRatesNotice key="published" onAdd={addRates} />,
    mine.storedRateStale && (
      <Notice
        key="saved"
        action={<Button size="sm" variant="secondary" onClick={saveRate}>Save {percent(mine.roundedRate)}</Button>}
      >
        Saved rate is {percent(loan.interestRate)}. The rules give {percent(mine.roundedRate)} today.
      </Notice>
    ),
    mine.payBasisNote && (
      <Notice key="basis" action={<Link to={pathForIncome('')} className={cn(LINK, 'my-0')}>Fix in Income →</Link>}>{mine.payBasisNote}</Notice>
    ),
  ].filter(Boolean);

  const latest = pairs[0]?.check;
  const rows: LoanRow[] = [
    ...(running ? [
      { key: 'build', icon: Layers, name: 'How the balance built up', body: () => <BuildUp walk={mine.walk} pending={mine.pending} owed={mine.owed} checked={!!latestReading} /> },
      {
        key: 'ledger', icon: Table2, name: 'Paid and interest',
        figure: ledgerNow && !ledgerNow.anchored ? `${signed(ledgerNow.owedChange, formatWholeGBP)}/mo${ledgerNow.paymentSource === 'modelled' ? ' est.' : ''}` : undefined,
        body: () => (
          <div className="flex min-w-0 flex-col gap-2">
            <StudentLoanLedger result={result} today={today} realTerms={real} anchorDate={latestReading?.date} />
            <Link to={pathForIncome('payslips')} className={cn(LINK, 'my-0 self-start')}>Payslips →</Link>
          </div>
        ),
      },
      {
        key: 'months', icon: Clock, name: 'Month by month', figure: `to ${result.months[result.months.length - 1].date.slice(0, 4)}`,
        body: () => <StudentLoanTimeline result={result} realTerms={real} today={today} />,
      },
    ] : []),
    {
      key: 'balances', icon: ListChecks, name: 'SLC’s balances',
      figure: latest?.status !== 'checked' ? undefined
        : latest.verdict === 'matches' ? <b className="font-medium text-positive">Match</b> : `${formatWholeGBP(Math.abs(latest.gap))} out`,
      body: () => (
        <div className="flex min-w-0 flex-col gap-4">
          <BalanceRecords debt={loan} expectedOn={mine.expectedOn} explain={mine.explain} hint="From your online account." />
          <StudentLoanChecks readings={mine.readings} pairs={pairs} anchorCheck={result.anchorCheck} hasBorrowing={mine.borrowing.length > 0} />
        </div>
      ),
    },
    {
      key: 'borrowed', icon: GraduationCap, name: 'Borrowed & refunds',
      figure: mine.borrowed.source === 'none' ? undefined : formatWholeGBP(mine.borrowed.total),
      body: () => (
        <div className="flex min-w-0 flex-col gap-4">
          <Borrowed mine={mine} />
          <div className="border-t border-border pt-4"><LoanMovements loan={loan} /></div>
        </div>
      ),
    },
    {
      key: 'rates', icon: Percent, name: 'Rates and assumptions',
      body: () => <div ref={ratesRef} tabIndex={-1} className="outline-none"><Rates id="loan" tab={tab} onTab={setTab} guesses={guesses} plan={mine.plan} mine={mine} /></div>,
    },
  ];

  return (
    <div className={PAGE}>
      <section ref={cardRef} tabIndex={-1} aria-label="Your loan" className={cn(CARD, STAYS, 'flex min-w-0 flex-col gap-4 p-4 outline-none [container-type:inline-size] sm:p-6')}>
        {/* The facts sit under the line on a phone, and beside it, over the sums, where the card is wide. */}
        <div className="grid grid-cols-1 gap-x-6 gap-y-1 [@container(min-width:34rem)]:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="col-span-full flex items-center justify-between gap-3">
            <span className="min-w-0 break-words text-sm text-muted-foreground">{loan.name} · {STUDENT_LOAN_PLAN_LABELS[mine.plan]}</span>
            <button type="button" onClick={onEdit} className={cn(LINK, '-mr-2 shrink-0 px-2')}>Edit</button>
          </div>
          {running ? (
            <div className="flex min-w-0 flex-col gap-1">
              {/* Beside the facts it has the card less their column. */}
              <p className={cn(VERDICT, '[@container(min-width:34rem)]:text-[min(1.75rem,calc((100cqi-19.5rem)/13.2))]')}>{verdict} <b>{when}</b></p>
              <p className="m-0 text-sm text-muted-foreground">
                {away && `${away} on current pay. `}
                {leftToPay < 1 && result.outcome === 'cleared' ? 'Nothing left to pay.' : <>You pay <b className="whitespace-nowrap tabular-nums text-foreground">{roughly(leftToPay)}</b><Est />{real && ' in today’s money'}</>}
              </p>
            </div>
          ) : (
            <p className="m-0 text-sm">Add the balance SLC shows, or what you borrowed, to see when it ends.</p>
          )}
          <dl className="m-0 mt-4 flex flex-wrap justify-between gap-x-3 gap-y-2 [@container(min-width:34rem)]:mt-1 [@container(min-width:34rem)]:flex-col [@container(min-width:34rem)]:gap-1">
            <Fact onOpen={() => show('balances')} label={<>Owed{mine.estimated && <Est />}</>}>{formatWholeGBP(mine.owed)}</Fact>
            <Fact onOpen={running ? () => show('ledger') : undefined} label={<>{firstDue > today ? `From ${firstDue.slice(0, 4)}` : 'From pay'}{!mine.ended && <Est />}</>}>{formatWholeGBP(mine.ended ? 0 : mine.monthly)}<small className="text-xs font-normal text-muted-foreground">/mo</small></Fact>
            <Fact onOpen={() => show('rates')} label={<>Interest{(!mine.ratesPublished || mine.rateByIncome) && <Est />}</>}>{percent(mine.rate.rate)}</Fact>
          </dl>
        </div>

        {running && (
          <WhatYouOwe
            result={result}
            from={today}
            today={today}
            real={real}
            onReal={onReal}
            first={ledgerNow
              ? <ThisMonth month={ledgerNow} since={!ledgerNow.anchored ? undefined : latestReading ? `Since SLC’s balance on ${formatDayMonth(latestReading.date)}` : `The rest of ${monthName(ledgerNow.date)}`} />
              : <p className="m-0 text-sm">Nothing moves this month.</p>}
          />
        )}
      </section>

      <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
        {notices.length > 0 && <Notices>{notices}</Notices>}
        <LoanRows label="More about the loan" rows={rows} open={open} onToggle={toggle} />
        <StudentBeatInterest loan={loan} mine={mine} guesses={guesses} />
        <Link ref={simulatorRef} to={{ search: '?view=simulator' }} className={cn(CARD, ROW, 'rounded-2xl px-4 sm:px-6')}>
          <span className="min-w-0 flex-1"><RowFace icon={SlidersHorizontal} name="Simulator" detail="Any loan, any pay" /></span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      </div>
    </div>
  );
}
