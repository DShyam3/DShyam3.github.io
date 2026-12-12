import { useMemo, useState } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formatDate } from '@/lib/format-date';
import {
  compareToModel, studentLoanExpectedInTaxYear, studentLoanPaidInTaxYear, taxYearOf, type Payslip,
} from '@/lib/finance/payslip';
import { cn } from '@/lib/utils';
import { SegmentedControl } from '@/features/watchlist/components/SegmentedControl';
import { PayslipImportDialog } from '../../components/PayslipImportDialog';
import { useFinanceData } from '../../FinanceDataContext';
import { signedDocumentUrl } from '../../finance-storage';
import { useStudentLoanRules } from '../../useStudentLoanRules';
import { formatGBP } from '../../utils/calculations';
import { PayslipPanel } from './PayslipPanel';
import { PayslipSheet, type PayslipTarget } from './PayslipSheet';
import { EmployerMark, useEmployerOrgs } from './EmployerMark';
import {
  groupPayslips, headlineScope, loanVerdict, studentLoanRepaid, taxYearLabel, type Grouping, type PayslipGroup,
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
  const { payslips, deletePayslip, removeUnusedDocument, payslipReconciliations, settings } = useFinanceData();
  const { planRules, repaymentThreshold } = useStudentLoanRules();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { toast } = useToast();
  const orgs = useEmployerOrgs();

  const [grouping, setGrouping] = useState<Grouping>('tax');
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState<Payslip | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [sheet, setSheet] = useState<PayslipTarget | null>(null);

  const groups = useMemo(() => groupPayslips(payslips, grouping), [payslips, grouping]);
  const scope = useMemo(() => headlineScope(groups, grouping), [groups, grouping]);
  const inBank = useMemo(() => new Set(payslipReconciliations.map(r => r.payslipId)), [payslipReconciliations]);

  const currentTaxYear = taxYearOf(new Date().toLocaleDateString('en-CA'));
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
  const tiles = [
    { label: 'TAKE-HOME', value: formatGBP(s.net), note: `${s.count} payslip${s.count === 1 ? '' : 's'}`, tone: 'text-positive' },
    { label: 'EARNED', value: formatGBP(s.gross), note: 'gross, before anything comes off', tone: '' },
    { label: 'TAX & NI', value: formatGBP(s.taxAndNi), note: s.gross > 0 ? `${((s.taxAndNi / s.gross) * 100).toFixed(1)}% of earned` : 'nothing earned yet', tone: '' },
    { label: 'PENSION', value: formatGBP(s.pension), note: 'from your pay', tone: '' },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6 [container-type:inline-size]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Payslips</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setSheet('new')} className={cn('inline-flex min-h-11 items-center rounded-lg px-4 text-sm text-muted-foreground hover:text-foreground', focus)}>
            Type one in
          </button>
          <button type="button" onClick={() => setImportOpen(true)} className={cn('inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground', focus)}>
            + Add payslip
          </button>
        </div>
      </div>

      {payslips.length === 0 ? (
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
              return (
                <section key={gKey} className={cn(card, 'overflow-hidden')}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => flip(toggled, setToggled, gKey)}
                    className={cn('flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left', focus)}
                  >
                    {grouping === 'employer' && <EmployerMark employer={g.title} orgs={orgs} small />}
                    <b className="min-w-0 max-w-[50%] truncate text-sm" title={g.title}>{g.title}</b>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {open ? count : `${count} · earned ${formatGBP(g.summary.gross)} · took home ${formatGBP(g.summary.net)}`}
                    </span>
                    <span aria-hidden="true" className="text-muted-foreground">{open ? '−' : '+'}</span>
                  </button>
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
                              <button type="button" onClick={() => setDetail(p)} className={cn('min-h-11 max-w-full truncate rounded-md text-left', focus)}>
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
                                {inBank.has(p.id) && <span className={cn(tag, 'bg-positive/10 text-positive')}>In bank</span>}
                                {p.storagePath
                                  ? <span className={cn(tag, 'bg-muted text-muted-foreground')}>PDF</span>
                                  : <span className={cn(tag, 'bg-chart-4/10')}>No PDF</span>}
                              </span>
                            </td>
                            <td className="truncate py-2 text-right text-muted-foreground">{formatGBP(p.gross)}</td>
                            <td className={cn('truncate py-2 text-right text-muted-foreground', WIDE)}>−{formatGBP(p.gross - p.net)}</td>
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
                          <td className={cn('truncate py-2 text-right', WIDE)}>−{formatGBP(g.summary.deductions)}</td>
                          <td className="truncate px-4 py-2 text-right font-bold text-positive">{formatGBP(g.summary.net)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}

      <PayslipPanel orgs={orgs} payslip={detail} inBank={detail ? inBank.has(detail.id) : false} onClose={() => setDetail(null)} onOpenPdf={p => void openPdf(p)} onDelete={remove} onEdit={p => { setDetail(null); setSheet(p); }} />
      <PayslipSheet target={sheet} onOpenChange={open => { if (!open) setSheet(null); }} onSwitch={setSheet} onDelete={remove} />
      <PayslipImportDialog open={importOpen} onOpenChange={setImportOpen} orgs={orgs} />
      {deleteDialog}
    </div>
  );
}
