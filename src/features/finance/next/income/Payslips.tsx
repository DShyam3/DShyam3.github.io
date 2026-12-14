import { Fragment, useMemo, useRef, useState } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useEducation, useExperience } from '@/hooks/useResume';
import { formatDate } from '@/lib/format-date';
import { toISODate } from '@/lib/finance/dates';
import {
  compareToModel, studentLoanExpectedInTaxYear, studentLoanPaidInTaxYear, taxYearOf, type Payslip,
} from '@/lib/finance/payslip';
import { findPayslipTransactionCandidates, unambiguousPayslipMatches } from '@/lib/finance/payslip-reconciliation';
import { cn } from '@/lib/utils';
import { SegmentedControl } from '@/features/watchlist/components/SegmentedControl';
import { CareerGapRow, JobDialog, useCareer } from '../../components/EmploymentHistory';
import { PayslipImportDialog } from '../../components/PayslipImportDialog';
import { PayslipRescanDialog } from '../../components/PayslipRescanDialog';
import { benefitValueOf } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { signedDocumentUrl } from '../../finance-storage';
import { formatGBPNoPence } from '../../surfaces/tax-income-helpers';
import { useStudentLoanRules } from '../../useStudentLoanRules';
import { formatGBP } from '../../utils/calculations';
import { PayslipPanel } from './PayslipPanel';
import { PayslipSheet, type PayslipTarget } from './PayslipSheet';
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
  { key: 'calendar', label: 'Calendar year' },
  { key: 'employer', label: 'Employer' },
] as const;

const ROW_LIMIT = 6;
const card = 'rounded-2xl border border-border bg-card shadow-sm';
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const tag = 'rounded-full px-2 py-1 text-xs';

export function Payslips() {
  const {
    payslips, deletePayslip, removeUnusedDocument, payslipReconciliations, settings,
    mockTransactions, savePayslipReconciliation, savePayslipReconciliations, deletePayslipReconciliation,
    unloaded, retryUnloaded,
  } = useFinanceData();
  const { results } = useFinanceTotals();
  // Adding while the list is missing could land on a stored row nobody can see.
  const notLoaded = unloaded.includes('payslips');
  const { planRules, repaymentThreshold } = useStudentLoanRules();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { toast } = useToast();
  const orgs = useEmployerOrgs();

  const [grouping, setGrouping] = useState<Grouping>('tax');
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState<Payslip | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [rescanOpen, setRescanOpen] = useState(false);
  const [sheet, setSheet] = useState<PayslipTarget | null>(null);
  // The row whose detail panel opened the edit sheet: the panel's Edit button is gone by the time the sheet closes.
  const returnRow = useRef<string | null>(null);
  const focusReturnRow = (event: Event) => {
    const row = returnRow.current && document.querySelector<HTMLElement>(`[data-payslip-row="${CSS.escape(returnRow.current)}"]`);
    returnRow.current = null;
    if (!row) return;
    event.preventDefault();
    row.focus();
  };

  const groups = useMemo(() => groupPayslips(payslips, grouping), [payslips, grouping]);
  // Grouped by employer, each group opens its job, and the gaps between jobs show.
  const { experience } = useExperience();
  const { education } = useEducation();
  const career = useCareer(payslips, experience, education);
  const [jobKey, setJobKey] = useState<string | null>(null);
  const scope = useMemo(() => headlineScope(groups, grouping), [groups, grouping]);
  const matchOf = useMemo(() => new Map(payslipReconciliations.map(r => [r.payslipId, r.transactionId])), [payslipReconciliations]);
  // Deposits of exactly each take-home near its pay date, from those not already matched to a payslip.
  const candidatesByPayslip = useMemo(() => {
    const taken = new Set(matchOf.values());
    const open = mockTransactions.filter(t => !taken.has(t.id));
    return new Map(payslips.map(p => [p.id, findPayslipTransactionCandidates(p, open)]));
  }, [payslips, mockTransactions, matchOf]);
  const clearMatches = useMemo(
    () => unambiguousPayslipMatches(candidatesByPayslip, new Set(matchOf.keys())),
    [candidatesByPayslip, matchOf],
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
        }) ?? null;
    return { taken, owed: compareToModel(taken, owed).modelled };
  }, [payslips, currentTaxYear, settings.studentLoanPlan, settings.pensionType, planRules, repaymentThreshold]);

  const flip = (set: ReadonlySet<string>, update: (s: ReadonlySet<string>) => void, key: string) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    update(next);
  };
  // The newest group starts open; toggling flips whichever default it had.
  const isOpen = (g: PayslipGroup, i: number) => (i === 0) !== toggled.has(`${grouping}:${g.key}`);

  const openPdf = async (path: string) => {
    const url = await signedDocumentUrl(path);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    else toast({ title: 'Could not open the document', variant: 'destructive' });
  };
  const remove = (p: Payslip) => {
    setDetail(null);
    setSheet(null);
    askDelete({
      name: `payslip for ${formatDate(p.payDate)}`,
      onConfirm: async () => {
        if (await deletePayslip(p.id) && p.storagePath) await removeUnusedDocument(p.storagePath);
      },
    });
  };

  const verdict = loanVerdict(loan.taken, loan.owed, formatGBP);
  const repaid = useMemo(() => studentLoanRepaid(payslips), [payslips]);
  const { summary: s } = scope;
  const est = (n: number) => `est. ${formatGBPNoPence(n)} full year`;
  const tiles = [
    { label: 'TAKE-HOME', value: formatGBP(s.net), note: `${s.count} payslip${s.count === 1 ? '' : 's'}${projection ? ` · ${est(projection.net)}` : ''}`, tone: 'text-positive' },
    { label: 'EARNED', value: formatGBP(s.gross), note: projection ? `gross · ${est(projection.gross)}` : 'gross, before anything comes off', tone: '' },
    { label: 'TAX & NI', value: formatGBP(s.taxAndNi), note: `${s.gross > 0 ? `${((s.taxAndNi / s.gross) * 100).toFixed(1)}% of earned` : 'nothing earned yet'}${projection ? ` · ${est(projection.taxAndNi)}` : ''}`, tone: '' },
    { label: 'PENSION', value: formatGBP(s.pension), note: `from your pay${projection && projection.pension > 0 ? ` · ${est(projection.pension)}` : ''}`, tone: '' },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6 [container-type:inline-size]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Payslips</h2>
        {!notLoaded && <div className="flex flex-wrap items-center gap-2">
          {payslips.some(p => p.storagePath?.toLowerCase().endsWith('.pdf')) && (
            <button type="button" onClick={() => setRescanOpen(true)} className={cn('inline-flex min-h-11 items-center rounded-lg px-4 text-sm text-muted-foreground hover:text-foreground', focus)}>
              Re-read PDFs
            </button>
          )}
          <button type="button" onClick={() => setSheet('new')} className={cn('inline-flex min-h-11 items-center rounded-lg px-4 text-sm text-muted-foreground hover:text-foreground', focus)}>
            Type one in
          </button>
          <button type="button" onClick={() => setImportOpen(true)} className={cn('inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground', focus)}>
            + Add payslip
          </button>
        </div>}
      </div>

      {notLoaded ? (
        <div role="alert" className={cn(card, 'flex flex-col items-start gap-3 p-6')}>
          <b>Payslips did not load</b>
          <p className="max-w-prose text-sm text-muted-foreground">Adding one now could overwrite a payslip that is stored but not shown, so try again first.</p>
          <button type="button" onClick={retryUnloaded} className={cn('inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm', focus)}>
            Try again
          </button>
        </div>
      ) : payslips.length === 0 ? (
        <div className={cn(card, 'flex flex-col items-start gap-3 p-6')}>
          <b>No payslips yet</b>
          <p className="max-w-prose text-sm text-muted-foreground">
            Add a payslip PDF and it is read on this device, then archived privately. Its figures fill in the totals, tax and student loan checks here.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setImportOpen(true)} className={cn('inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm', focus)}>
              Add your first payslip
            </button>
            <button type="button" onClick={() => setSheet('new')} className={cn('inline-flex min-h-11 items-center rounded-lg px-4 text-sm text-muted-foreground hover:text-foreground', focus)}>
              or type one in
            </button>
          </div>
        </div>
      ) : (
        <>
          {clearMatches.length > 0 && (
            <div role="status" className={cn(card, 'flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm')}>
              <span className="min-w-0">
                {clearMatches.length === 1
                  ? 'One payslip has exactly one deposit of its take-home on its pay date.'
                  : `${clearMatches.length} payslips each have exactly one deposit of their take-home on their pay date.`}
              </span>
              <button type="button" disabled={confirming} onClick={() => void confirmClear()} className={cn('inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50', focus)}>
                {clearMatches.length === 1 ? 'Match it' : `Match all ${clearMatches.length}`}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl label="Group by" options={GROUPINGS} value={grouping} onChange={setGrouping} />
            <span className="text-xs text-muted-foreground">
              Figures below cover <b className="text-foreground">{scope.label}</b>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 [@container(min-width:56rem)]:grid-cols-4">
            {tiles.map(t => (
              <div key={t.label} className={cn(card, 'flex min-w-0 flex-col gap-2 p-5')}>
                <DotMatrixText text={t.label} size="xs" />
                <span className={cn('break-all text-3xl font-bold', t.tone)}>{t.value}</span>
                <span className="text-xs text-muted-foreground">{t.note}</span>
              </div>
            ))}
          </div>

          {(repaid.count > 0 || verdict) && (
            <section aria-label="Student loan" className={cn(card, 'flex min-w-0 flex-col gap-4 p-6 [container-type:inline-size]')}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-bold">Student loan</h2>
                <span className="text-xs text-muted-foreground">{getPlanName(settings.studentLoanPlan)}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="break-all text-3xl font-bold">{formatGBP(repaid.total)}</span>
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

          <div className="flex flex-col gap-3">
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
                <section className={cn(card, 'overflow-hidden')}>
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
                        className={cn('mr-2 inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted', focus)}
                      >
                        Job<span className="sr-only">: {g.title}</span>
                      </button>
                    )}
                  </div>
                  {open && (
                    <table className="w-full table-fixed text-sm">
                      <thead>
                        <tr className="border-t border-border text-left text-xs text-muted-foreground">
                          <th scope="col" className="w-[34%] px-4 py-2 font-normal [@container(min-width:44rem)]:w-[16%]">Paid</th>
                          <th scope="col" className={cn('w-[26%] py-2 font-normal', WIDE)}>Note</th>
                          <th scope="col" className={cn('w-[16%] py-2 font-normal', WIDE)}>Checks</th>
                          <th scope="col" className="w-[33%] py-2 text-right font-normal [@container(min-width:44rem)]:w-[14%]">Earned</th>
                          <th scope="col" className={cn('w-[14%] py-2 text-right font-normal', WIDE)}>Taken off</th>
                          <th scope="col" className="w-[33%] px-4 py-2 text-right font-normal [@container(min-width:44rem)]:w-[14%]">Take-home</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(p => (
                          <tr key={p.id} className="border-t border-border">
                            <th scope="row" className="px-4 py-1 text-left font-bold">
                              <button type="button" data-payslip-row={p.id} onClick={() => setDetail(p)} className={cn('min-h-11 max-w-full truncate rounded-md text-left', focus)}>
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
                            <td className="truncate px-4 py-2 text-right font-bold">{formatGBP(p.net)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border">
                          <th scope="row" className="px-4 py-2 text-left font-normal text-muted-foreground">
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
                          <td className="truncate px-4 py-2 text-right font-bold text-positive">{formatGBP(g.summary.net)}</td>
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

      <PayslipPanel orgs={orgs} payslip={detail} inBank={detail ? matchOf.has(detail.id) : false} onClose={() => setDetail(null)} onOpenPdf={p => void openPdf(p)} onDelete={remove} onEdit={p => { returnRow.current = p.id; setDetail(null); setSheet(p); }}
        deposit={detail ? mockTransactions.find(t => t.id === matchOf.get(detail.id)) : undefined}
        candidates={detail ? candidatesByPayslip.get(detail.id) ?? [] : []}
        onMatch={transactionId => (detail ? savePayslipReconciliation(detail.id, transactionId) : Promise.resolve(false))}
        onUnmatch={() => (detail ? deletePayslipReconciliation(detail.id) : Promise.resolve(false))}
      />
      <PayslipSheet target={sheet} onOpenChange={open => { if (!open) setSheet(null); }} onSwitch={setSheet} onDelete={remove} onOpenPdf={p => void openPdf(p)} onCloseAutoFocus={focusReturnRow} />
      <PayslipImportDialog open={importOpen} onOpenChange={setImportOpen} orgs={orgs} />
      <PayslipRescanDialog open={rescanOpen} onOpenChange={setRescanOpen} />
      <JobDialog
        job={jobKey === null ? null : career.jobFor(jobKey)}
        orgs={orgs}
        thisMonth={career.thisMonth}
        salarySacrifice={settings.pensionType === 'salary_sacrifice'}
        benefitsAnnual={(settings.packageBenefits ?? []).reduce((sum, b) => sum + benefitValueOf(b, settings.grossSalary), 0)}
        onOpenChange={o => { if (!o) setJobKey(null); }}
      />
      {deleteDialog}
    </div>
  );
}
