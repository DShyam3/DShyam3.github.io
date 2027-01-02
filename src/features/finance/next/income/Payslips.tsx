import { Fragment, useMemo, useState } from 'react';
import { useEducation } from '@/hooks/useResume';
import { formatDate } from '@/lib/format-date';
import { toISODate } from '@/lib/finance/dates';
import {
  compareToModel, studentLoanExpectedInTaxYear, studentLoanPaidInTaxYear, taxYearOf, type Payslip,
} from '@/lib/finance/payslip';
import { findPayslipTransactionCandidates, unambiguousPayslipMatches } from '@/lib/finance/payslip-reconciliation';
import { payslipMatchFingerprint } from '@/lib/finance/pay-received';
import { pensionTypeOn } from '@/lib/finance/student-loan';
import { cn } from '@/lib/utils';
import { CARD, FIGURE, STACK, Tile } from '../ui';
import { SegmentedControl } from '@/components/shared/SegmentedControl';
import { CareerGapRow, JobDialog, useCareer } from '../../components/EmploymentHistory';
import { PayslipImportDialog } from '../../components/PayslipImportDialog';
import { PayslipRescanDialog } from '../../components/PayslipRescanDialog';
import { benefitValueOf } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { usePaidRoles } from '../../usePaidRoles';
import { useStudentLoanRules } from '../../useStudentLoanRules';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { EmployerMark, useEmployerOrgs } from './EmployerMark';
import {
  groupPayslips, headlineScope, loanVerdict, projectHeadlineYear, studentLoanRepaid, takenOff, taxYearLabel, type Grouping, type PayslipGroup,
} from './payslips-model';
import { getPlanName } from '../../finance-defaults';

const monthYear = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' });

// Note, checks and taken-off drop out on a narrow card, so take-home never truncates.
const WIDE = 'hidden [@container(min-width:44rem)]:table-cell';

const GROUPINGS = [
  { key: 'tax', label: 'Tax year' },
  { key: 'calendar', label: 'Year' },
  { key: 'employer', label: 'Employer' },
] as const;

const ROW_LIMIT = 6;
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const tag = 'rounded-full px-2 py-1 text-xs';

export function Payslips({ onOpenPayslip, onNewPayslip }: { onOpenPayslip: (p: Payslip) => void; onNewPayslip: () => void }) {
  const {
    payslips, payslipReconciliations, settings,
    mockTransactions, savePayslipReconciliations, dismissedSuggestions,
    unloaded, retryUnloaded,
  } = useFinanceData();
  const { results } = useFinanceTotals();
  // Adding while the list is missing could land on a stored row nobody can see.
  const notLoaded = unloaded.includes('payslips');
  const { planRules, repaymentThreshold } = useStudentLoanRules();
  const orgs = useEmployerOrgs();

  const [grouping, setGrouping] = useState<Grouping>('tax');
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState<ReadonlySet<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [rescanOpen, setRescanOpen] = useState(false);

  const groups = useMemo(() => groupPayslips(payslips, grouping), [payslips, grouping]);
  // Grouped by employer, each group opens its job, and the gaps between jobs show.
  const experience = usePaidRoles();
  const { education } = useEducation();
  const career = useCareer(payslips, experience, education);
  const [jobKey, setJobKey] = useState<string | null>(null);
  const openJob = jobKey === null ? null : career.jobFor(jobKey);
  const scope = useMemo(() => headlineScope(groups, grouping), [groups, grouping]);
  const matchOf = useMemo(() => new Map(payslipReconciliations.map(r => [r.payslipId, r.transactionId])), [payslipReconciliations]);
  // Deposits of exactly each take-home near its pay date, from those not already matched to a payslip.
  const candidatesByPayslip = useMemo(() => {
    const taken = new Set(matchOf.values());
    const open = mockTransactions.filter(t => !taken.has(t.id));
    return new Map(payslips.map(p => [p.id, findPayslipTransactionCandidates(p, open)]));
  }, [payslips, mockTransactions, matchOf]);
  const clearMatches = useMemo(
    // A pair turned down on Today can still be matched by hand, never in bulk.
    () => (unloaded.includes('dismissed_suggestions') ? [] : unambiguousPayslipMatches(
      new Map([...candidatesByPayslip].map(([id, found]) => [id, found.filter(c => !dismissedSuggestions.has(payslipMatchFingerprint(c)))])),
      new Set(matchOf.keys()),
    )),
    [candidatesByPayslip, matchOf, dismissedSuggestions, unloaded],
  );
  const [confirming, setConfirming] = useState(false);
  const confirmClear = async () => {
    setConfirming(true);
    try { await savePayslipReconciliations(clearMatches); } finally { setConfirming(false); }
  };

  const todayIso = useMemo(() => toISODate(new Date()), []);
  const currentTaxYear = taxYearOf(todayIso);
  const expectedMonthly = useMemo(() => (settings.grossSalary > 0 ? {
    gross: settings.grossSalary / 12,
    net: results.netTakeHome / 12,
    taxAndNi: (results.incomeTax + results.nationalInsurance) / 12,
    pension: results.personalPensionRate / 12,
    studentLoan: results.studentLoan / 12,
  } : null), [settings.grossSalary, results.netTakeHome, results.incomeTax, results.nationalInsurance, results.personalPensionRate, results.studentLoan]);
  const projection = useMemo(
    () => projectHeadlineYear(groups, grouping, expectedMonthly, todayIso),
    [groups, grouping, expectedMonthly, todayIso],
  );
  // The Student loan card's verdict line always covers the current tax year.
  const taxProjection = useMemo(
    () => (grouping === 'tax' ? projection : projectHeadlineYear(groupPayslips(payslips, 'tax'), 'tax', expectedMonthly, todayIso)),
    [grouping, projection, payslips, expectedMonthly, todayIso],
  );
  const loan = useMemo(() => {
    const taken = studentLoanPaidInTaxYear(payslips, currentTaxYear);
    const plan = settings.studentLoanPlan;
    const owed = plan === 'none'
      ? null
      : studentLoanExpectedInTaxYear(payslips, currentTaxYear, {
          annualThreshold: repaymentThreshold(plan),
          ratePercent: planRules(plan).repaymentRate,
          pensionType: settings.pensionType,
          pensionTypeBefore: settings.pensionTypeBefore,
          pensionTypeSince: settings.pensionTypeSince,
        }) ?? null;
    return { taken, owed: compareToModel(taken, owed).modelled };
  }, [payslips, currentTaxYear, settings.studentLoanPlan, settings.pensionType, settings.pensionTypeBefore, settings.pensionTypeSince, planRules, repaymentThreshold]);

  const flip = (set: ReadonlySet<string>, update: (s: ReadonlySet<string>) => void, key: string) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    update(next);
  };
  // The newest group starts open; toggling flips whichever default it had.
  const isOpen = (g: PayslipGroup, i: number) => (i === 0) !== toggled.has(`${grouping}:${g.key}`);

  const verdict = loanVerdict(loan.taken, loan.owed, formatGBP);
  const repaid = useMemo(() => studentLoanRepaid(payslips), [payslips]);
  const { summary: s } = scope;
  const est = (n: number) => `est. ${formatWholeGBP(n)} a year`;
  const tiles = [
    { label: 'Take-home', ink: 'bg-positive', value: formatGBP(s.net), detail: `${s.count} payslip${s.count === 1 ? '' : 's'}${projection ? ` · ${est(projection.net)}` : ''}` },
    { label: 'Earned', ink: 'bg-chart-4', value: formatGBP(s.gross), detail: projection ? `gross · ${est(projection.gross)}` : 'gross, before anything comes off' },
    { label: 'Tax & NI', ink: 'bg-chart-5', value: formatGBP(s.taxAndNi), detail: `${s.gross > 0 ? `${((s.taxAndNi / s.gross) * 100).toFixed(1)}% of earned` : 'nothing earned yet'}${projection ? ` · ${est(projection.taxAndNi)}` : ''}` },
    { label: 'Pension', ink: 'bg-chart-2', value: formatGBP(s.pension), detail: `from your pay${projection && projection.pension > 0 ? ` · ${est(projection.pension)}` : ''}` },
  ];

  return (
    <div className={STACK}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-lg font-bold">Payslips</h2>
        {!notLoaded && <div className="flex flex-wrap items-center gap-2">
          {payslips.some(p => p.storagePath?.toLowerCase().endsWith('.pdf')) && (
            <button type="button" onClick={() => setRescanOpen(true)} className={cn('inline-flex min-h-11 items-center rounded-full px-4 text-sm text-muted-foreground hover:text-foreground', focus)}>
              Re-read PDFs
            </button>
          )}
          <button type="button" onClick={onNewPayslip} className={cn('inline-flex min-h-11 items-center rounded-full px-4 text-sm text-muted-foreground hover:text-foreground', focus)}>
            Type one in
          </button>
          <button type="button" onClick={() => setImportOpen(true)} className={cn('inline-flex min-h-11 items-center rounded-full bg-seal px-4 text-sm font-bold text-seal-foreground', focus)}>
            + Add payslip
          </button>
        </div>}
      </div>

      {notLoaded ? (
        <div role="alert" className={cn(CARD, 'flex flex-col items-start gap-4 p-4 sm:p-6')}>
          <b>Payslips did not load</b>
          <p className="max-w-prose text-sm text-muted-foreground">Adding one now could overwrite a payslip that is stored but not shown, so try again first.</p>
          <button type="button" onClick={retryUnloaded} className={cn('inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm', focus)}>
            Try again
          </button>
        </div>
      ) : payslips.length === 0 ? (
        <div className={cn(CARD, 'flex flex-col items-start gap-4 p-4 sm:p-6')}>
          <b>No payslips yet</b>
          <p className="max-w-prose text-sm text-muted-foreground">
            Add a payslip PDF and it is read on this device, then archived privately. Its figures fill in the totals, tax and student loan checks here.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setImportOpen(true)} className={cn('inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm', focus)}>
              Add your first payslip
            </button>
            <button type="button" onClick={onNewPayslip} className={cn('inline-flex min-h-11 items-center rounded-full px-4 text-sm text-muted-foreground hover:text-foreground', focus)}>
              or type one in
            </button>
          </div>
        </div>
      ) : (
        <>
          {clearMatches.length > 0 && (
            <div role="status" className={cn(CARD, 'flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 sm:px-6 py-2 text-sm')}>
              <span className="min-w-0">
                {clearMatches.length === 1
                  ? 'One payslip has exactly one deposit of its take-home on its pay date.'
                  : `${clearMatches.length} payslips each have exactly one deposit of their take-home on their pay date.`}
              </span>
              <button type="button" disabled={confirming} onClick={() => void confirmClear()} className={cn('inline-flex min-h-11 items-center rounded-full bg-seal px-4 text-sm font-bold text-seal-foreground disabled:opacity-50', focus)}>
                {clearMatches.length === 1 ? 'Match it' : `Match all ${clearMatches.length}`}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <SegmentedControl label="Group by" options={GROUPINGS} value={grouping} onChange={setGrouping} />
            <span className="text-xs text-muted-foreground">
              Figures below cover <b className="text-foreground">{scope.label}</b>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:gap-6 [@container(min-width:56rem)]:grid-cols-4">
            {tiles.map(t => <Tile key={t.label} {...t} />)}
          </div>

          {(repaid.count > 0 || verdict) && (
            <section aria-label="Student loan" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6 [container-type:inline-size]')}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-bold">Student loan</h2>
                <span className="text-xs text-muted-foreground">{getPlanName(settings.studentLoanPlan)}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className={cn(FIGURE, 'text-3xl')}>{formatGBP(repaid.total)}</span>
                <span className="text-xs text-muted-foreground">
                  paid back over {repaid.count} payslip{repaid.count === 1 ? '' : 's'}
                  {repaid.since ? `, since ${monthYear.format(new Date(`${repaid.since}T00:00:00`))}` : ''}
                </span>
              </div>
              {repaid.rows.length > 0 && (
                <table className="w-full table-fixed text-sm tabular-nums">
                  <thead>
                    <tr className="text-right text-xs text-muted-foreground">
                      <th scope="col" className="w-2/5 py-2 text-left font-normal">Employer</th>
                      <th scope="col" className={cn('py-2 pl-3 font-normal', WIDE)}>Payslips</th>
                      <th scope="col" className="py-2 pl-3 font-normal">Each</th>
                      <th scope="col" className="py-2 pl-3 font-normal">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {repaid.rows.map(r => (
                      <tr key={r.employer} className="border-t border-border text-right">
                        <th scope="row" className="py-3 text-left font-normal">
                          <span className="flex min-w-0 items-center gap-2">
                            <EmployerMark employer={r.employer} orgs={orgs} small />
                            <span className="truncate">{r.employer}</span>
                          </span>
                        </th>
                        <td className={cn('py-3 pl-3 text-muted-foreground', WIDE)}>{r.count}</td>
                        <td className="py-3 pl-3 text-muted-foreground">{formatGBP(r.perSlip)}</td>
                        <td className="py-3 pl-3 font-bold">{formatGBP(r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {verdict && (
                <p className="border-t border-border pt-4 text-sm text-muted-foreground">
                  {taxYearLabel(currentTaxYear)}: {formatGBP(loan.taken)} taken · {formatGBP(loan.owed ?? 0)} owed by your pay ·{' '}
                  <b className={verdict.endsWith('owed') ? 'text-chart-4' : 'text-foreground'}>{verdict}</b>
                  {taxProjection && taxProjection.studentLoan > 0 && ` · ${est(taxProjection.studentLoan)}`}
                </p>
              )}
            </section>
          )}

          <div className="flex flex-col gap-4 lg:gap-6">
            {groups.map((g, i) => {
              const gKey = `${grouping}:${g.key}`;
              const open = isOpen(g, i);
              const expanded = showAll.has(gKey);
              const rows = expanded ? g.slips : g.slips.slice(0, ROW_LIMIT);
              const count = `${g.summary.count} payslip${g.summary.count === 1 ? '' : 's'}`;
              const job = grouping === 'employer' ? career.jobFor(g.title) : null;
              // Gaps between this job's first payslip and the next older job's last.
              const firstMonth = g.slips[g.slips.length - 1].payDate.slice(0, 7);
              const olderLast = groups[i + 1]?.slips[0].payDate.slice(0, 7) ?? '';
              const gapsAfter = grouping === 'employer' ? career.gaps.filter(gap => gap.to < firstMonth && gap.from > olderLast) : [];
              return (
                <Fragment key={gKey}>
                <section className={cn(CARD, 'overflow-hidden')}>
                  <div className="flex items-center">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => flip(toggled, setToggled, gKey)}
                      className={cn('flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left', focus)}
                    >
                      {grouping === 'employer' && <EmployerMark employer={g.title} orgs={orgs} small />}
                      <b className="min-w-0 max-w-[50%] truncate text-sm" title={g.title}>{g.title}</b>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                        {open ? count : `${count} · earned ${formatGBP(g.summary.gross)} · took home ${formatGBP(g.summary.net)}`}
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground">{open ? '−' : '+'}</span>
                    </button>
                    {job && (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setJobKey(g.title)}
                        className={cn('mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-xs text-muted-foreground hover:bg-muted', focus)}
                      >
                        Job<span className="sr-only">: {g.title}</span>
                      </button>
                    )}
                  </div>
                  {open && (
                    <table className="w-full table-fixed text-xs min-[360px]:text-sm">
                      <thead>
                        <tr className="border-t border-border text-left text-xs text-muted-foreground">
                          <th scope="col" className="w-[35%] px-3 sm:px-4 py-2 font-normal [@container(min-width:44rem)]:w-[16%]">Paid</th>
                          <th scope="col" className={cn('w-[26%] py-2 font-normal', WIDE)}>Note</th>
                          <th scope="col" className={cn('w-[16%] py-2 font-normal', WIDE)}>Checks</th>
                          <th scope="col" className="w-[30%] py-2 text-right font-normal [@container(min-width:44rem)]:w-[14%]">Earned</th>
                          <th scope="col" className={cn('w-[14%] py-2 text-right font-normal', WIDE)}>Taken off</th>
                          <th scope="col" className="w-[35%] px-3 sm:px-4 py-2 text-right font-normal [@container(min-width:44rem)]:w-[14%]">Take-home</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(p => (
                          <tr key={p.id} className="border-t border-border">
                            <th scope="row" className="px-3 sm:px-4 py-1 text-left font-bold">
                              <button type="button" data-payslip-row={p.id} onClick={() => onOpenPayslip(p)} className={cn('min-h-11 max-w-full truncate rounded-md text-left', focus)}>
                                {formatDate(p.payDate)}
                              </button>
                            </th>
                            <td className={cn('truncate py-2 text-muted-foreground', WIDE)}>
                              {grouping === 'employer'
                                ? p.notes || ''
                                : (
                                  <span className="flex min-w-0 items-center gap-2">
                                    {p.employer && <EmployerMark employer={p.employer} orgs={orgs} small />}
                                    <span className="truncate">{[p.employer, p.notes].filter(Boolean).join(' · ')}</span>
                                  </span>
                                )}
                            </td>
                            <td className={cn('py-2', WIDE)}>
                              <span className="inline-flex flex-wrap gap-1">
                                {matchOf.has(p.id) && <span className={cn(tag, 'bg-positive/10 text-positive')}>In bank</span>}
                                {p.storagePath
                                  ? <span className={cn(tag, 'bg-muted text-muted-foreground')}>PDF</span>
                                  : <span className={cn(tag, 'bg-chart-4/10')}>No PDF</span>}
                              </span>
                            </td>
                            <td className="truncate py-2 text-right text-muted-foreground">{formatGBP(p.gross)}</td>
                            <td className={cn('truncate py-2 text-right text-muted-foreground', WIDE)}>{takenOff(p.gross - p.net, formatGBP)}</td>
                            <td className="truncate px-3 sm:px-4 py-2 text-right font-bold">{formatGBP(p.net)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border">
                          <th scope="row" className="px-3 sm:px-4 py-2 text-left font-normal text-muted-foreground">
                            {count}
                            {g.slips.length > ROW_LIMIT && (
                              <>
                                {' · '}
                                <button type="button" onClick={() => flip(showAll, setShowAll, gKey)} className={cn('min-h-11 rounded-md font-bold text-primary', focus)}>
                                  {expanded ? 'show fewer' : `show all ${g.slips.length}`}
                                </button>
                              </>
                            )}
                          </th>
                          <td className={WIDE} />
                          <td className={WIDE} />
                          <td className="truncate py-2 text-right">{formatGBP(g.summary.gross)}</td>
                          <td className={cn('truncate py-2 text-right', WIDE)}>{takenOff(g.summary.deductions, formatGBP)}</td>
                          <td className="truncate px-3 sm:px-4 py-2 text-right font-bold text-positive">{formatGBP(g.summary.net)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </section>
                {gapsAfter.map(gap => <CareerGapRow key={gap.from} gap={gap} />)}
                </Fragment>
              );
            })}
          </div>
        </>
      )}

      <PayslipImportDialog open={importOpen} onOpenChange={setImportOpen} orgs={orgs} />
      <PayslipRescanDialog open={rescanOpen} onOpenChange={setRescanOpen} />
      <JobDialog
        job={openJob}
        orgs={orgs}
        thisMonth={career.thisMonth}
        // The method on the job's latest payslip, which is where its pension figures come from.
        salarySacrifice={pensionTypeOn(settings, openJob?.record.lastPayDate ?? todayIso) === 'salary_sacrifice'}
        benefitsAnnual={(settings.packageBenefits ?? []).reduce((sum, b) => sum + benefitValueOf(b, settings.grossSalary), 0)}
        onOpenChange={o => { if (!o) setJobKey(null); }}
      />
    </div>
  );
}
