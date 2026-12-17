import { Fragment, useState } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { formatDate } from '@/lib/format-date';
import { estimatePayslipBikTax, formatPayslipLineLabel, groupPayslipLines, type Payslip } from '@/lib/finance/payslip';
import type { UkPensionMethod, UkTaxRegion } from '@/lib/finance/uk-tax-core';
import type { PayslipTransactionCandidate, ReconciliationTransaction } from '@/lib/finance/payslip-reconciliation';
import { formatGBP } from '../../utils/calculations';
import { sharePercent } from './overview-model';
import { shareOf, takenOff } from './payslips-model';
import { EmployerMark, type EmployerOrg } from './EmployerMark';

const chip = 'rounded-full px-2 py-1 text-xs';
const action = 'inline-flex min-h-11 items-center rounded-lg px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

interface Props {
  payslip: Payslip | null;
  orgs: readonly EmployerOrg[];
  inBank: boolean;
  onClose: () => void;
  onOpenPdf: (path: string) => void;
  onDelete: (p: Payslip) => void;
  onEdit: (p: Payslip) => void;
  /** The deposit this payslip is matched to, if the transaction is loaded. */
  deposit?: ReconciliationTransaction;
  /** Deposits of exactly this take-home near the pay date, when not yet matched. */
  candidates: readonly PayslipTransactionCandidate[];
  onMatch: (transactionId: string) => Promise<boolean>;
  onUnmatch: () => Promise<boolean>;
  taxRegion?: UkTaxRegion;
  pensionMethod?: UkPensionMethod;
}

const LINE_GROUPS = [
  ['payments', 'Payments', ''],
  ['benefits', 'Sacrificed from pay', '−'],
  ['deductions', 'Deductions', '−'],
] as const;

/** The payslip's own line items, read from its PDF: what each total above is made of. */
function Lines({ payslip }: { payslip: Payslip }) {
  const groups = groupPayslipLines(payslip.lines);
  const nonEmpty = LINE_GROUPS.filter(([key]) => groups[key].length > 0);
  if (nonEmpty.length === 0) return null;
  return (
    <details className="border-t border-border pt-4">
      <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        As the payslip lists it
      </summary>
      <div className="flex flex-col gap-3">
        {nonEmpty.map(([key, title, sign]) => (
          <table key={key} className="w-full table-fixed text-sm">
            <caption className="py-1 text-left text-xs text-muted-foreground">{title}</caption>
            <tbody>
              {groups[key].map((l, i) => (
                <tr key={`${l.label}-${i}`} className="border-t border-border">
                  <th scope="row" className="break-words py-2 pr-4 text-left font-normal">{formatPayslipLineLabel(l.label)}</th>
                  <td className="w-1/3 py-2 text-right tabular-nums">{sign}{formatGBP(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </details>
  );
}

export function PayslipPanel({ payslip: p, orgs, inBank, onClose, onOpenPdf, onDelete, onEdit, deposit, candidates, onMatch, onUnmatch, taxRegion, pensionMethod }: Props) {
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    try { await task(); } finally { setBusy(false); }
  };
  const { biks, bikTotal } = p ? groupPayslipLines(p.lines) : { biks: [], bikTotal: 0 };
  const bikTax = p ? estimatePayslipBikTax(p, { region: taxRegion, pensionMethod }) : null;
  const rows = p
    ? [
        { label: 'Pension', amount: p.pensionEmployee, bar: 'bg-chart-2' },
        {
          label: 'Income tax',
          amount: p.incomeTax,
          bar: 'bg-chart-5',
          note: !bikTax && bikTotal > 0 ? `Includes tax on ${formatGBP(bikTotal)} of benefits` : undefined,
        },
        { label: 'National Insurance', amount: p.nationalInsurance, bar: 'bg-chart-4' },
        { label: 'Student loan', amount: p.studentLoan, bar: 'bg-muted-foreground' },
        { label: 'Other deductions', amount: p.otherDeductions, bar: 'bg-border' },
      ].filter(r => r.amount !== 0)
    : [];

  return (
    <Sheet open={p !== null} onOpenChange={open => { if (!open) onClose(); }}>
      <SheetContent side="right" className="flex w-full max-w-xl flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {p && (
          <>
            <div className="flex min-w-0 flex-col gap-1 border-b border-border p-5 pr-14">
              <SheetTitle className="text-lg">{formatDate(p.payDate)}</SheetTitle>
              <SheetDescription className="flex min-w-0 items-center gap-2">
                {p.employer?.trim() && <EmployerMark employer={p.employer} orgs={orgs} small />}
                <span className="truncate">{p.employer?.trim() || 'No employer'}</span>
              </SheetDescription>
            </div>

            <div className="flex flex-col gap-5 p-5 text-sm">
              <div className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-3">
                  <DotMatrixText text="TAKE-HOME" size="xs" />
                  <span className="min-w-0 break-all text-3xl font-bold text-positive">{formatGBP(p.net)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {inBank && <span className={`${chip} bg-positive/10 font-bold text-positive`}>In bank</span>}
                  {p.storagePath
                    ? <span className={`${chip} bg-muted text-muted-foreground`}>PDF archived</span>
                    : <span className={`${chip} bg-chart-4/10 text-foreground`}>No PDF</span>}
                  {inBank && <span className="text-xs text-muted-foreground">Matched to one deposit, to the penny</span>}
                </div>
              </div>

              <table className="w-full table-fixed text-sm" aria-label="From pay to take-home">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th scope="col" className="w-2/5 py-2 font-normal">From pay to take-home</th>
                    <th scope="col" className="py-2 font-normal">Share of pay</th>
                    <th scope="col" className="w-1/4 py-2 pl-4 text-right font-normal">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border">
                    <th scope="row" className="py-3 pr-4 text-left font-normal">Salary</th>
                    <td className="py-3"><Bar pct={p.gross > 0 ? 100 : 0} label={p.gross > 0 ? '100%' : undefined} className="bg-border" /></td>
                    <td className="py-3 pl-4 text-right tabular-nums">{formatGBP(p.gross)}</td>
                  </tr>
                  {rows.map(r => {
                    const pct = shareOf(r.amount, p.gross);
                    const hasBikSubRow = r.label === 'Income tax' && bikTax !== null;
                    const rowPad = hasBikSubRow ? 'pt-3 pb-1.5' : 'py-3';
                    return (
                      <Fragment key={r.label}>
                        <tr className="border-t border-border">
                          <th scope="row" className={`${rowPad} pr-4 text-left font-normal`}>
                            <span>{r.label}</span>
                            {r.note && <span className="block text-xs text-muted-foreground">{r.note}</span>}
                          </th>
                          <td className={rowPad}><Bar pct={pct} label={p.gross > 0 && r.amount > 0 ? sharePercent(pct) : undefined} className={r.bar} /></td>
                          <td className={`${rowPad} pl-4 text-right tabular-nums`}>{takenOff(r.amount, formatGBP)}</td>
                        </tr>
                        {hasBikSubRow && (
                          <tr className="text-xs text-muted-foreground">
                            <th scope="row" className="pb-3 pl-3 pr-4 pt-0 text-left font-normal">
                              ↳ On benefits (est. {Math.round(bikTax.rate * 100)}%)
                            </th>
                            <td className="pb-3 pt-0">
                              <Bar
                                pct={shareOf(bikTax.tax, p.gross)}
                                label={p.gross > 0 ? sharePercent(shareOf(bikTax.tax, p.gross)) : undefined}
                                className="bg-chart-5/50"
                              />
                            </td>
                            <td className="pb-3 pl-4 pt-0 text-right tabular-nums">~{takenOff(bikTax.tax, formatGBP)}</td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-foreground/20 font-bold">
                    <th scope="row" className="py-3 pr-4 text-left">Take-home</th>
                    <td className="py-3"><Bar pct={shareOf(p.net, p.gross)} label={p.gross > 0 ? sharePercent(shareOf(p.net, p.gross)) : undefined} className="bg-positive" /></td>
                    <td className="py-3 pl-4 text-right tabular-nums text-positive">{formatGBP(p.net)}</td>
                  </tr>
                </tfoot>
              </table>

              {biks.length > 0 && (
                <section aria-label="Benefits taxed through pay" className="flex flex-col gap-2 border-t border-border pt-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-bold">Benefits taxed through pay</h3>
                    <span className="text-xs font-bold tabular-nums text-muted-foreground">
                      {formatGBP(bikTotal)}{bikTax ? ` · ~${formatGBP(bikTax.tax)} tax` : ''}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Added to taxable pay (raises income tax) and excluded from take-home.
                  </p>
                  <ul className="flex flex-col">
                    {biks.map((l, i) => (
                      <li key={`${l.label}-${i}`} className="flex items-baseline justify-between gap-4 border-t border-border py-2 first:border-t-0">
                        <span className="min-w-0 break-words">{formatPayslipLineLabel(l.label)}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {formatGBP(l.amount)}
                          {bikTax && l.amount > 0 ? ` · ~${formatGBP(Math.round(l.amount * bikTax.rate * 100) / 100)} tax` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {!p.lines?.length && p.storagePath?.toLowerCase().endsWith('.pdf') && (
                <p className="text-xs text-muted-foreground">
                  Line items and taxed benefits have not been read from this PDF yet. Run <b className="text-foreground">Re-read PDFs</b> on the Payslips tab to pull them in.
                </p>
              )}

              {p.lines && p.lines.length > 0 && <Lines payslip={p} />}

              <section aria-label="In your bank" className="flex flex-col gap-2 border-t border-border pt-4">
                <h3 className="text-sm font-bold">In your bank</h3>
                {inBank ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 text-muted-foreground">
                      {deposit ? `${formatDate(deposit.date)} · ${deposit.name} · ${formatGBP(Math.abs(deposit.amount))}` : 'Matched to a deposit that is not loaded here.'}
                    </span>
                    <button type="button" disabled={busy} onClick={() => void run(onUnmatch)} className={`${action} px-2 text-muted-foreground hover:bg-muted`}>
                      Unmatch
                    </button>
                  </div>
                ) : candidates.length > 0 ? (
                  <>
                    <p className="text-muted-foreground">
                      {candidates.length === 1 ? 'One deposit of exactly this take-home. Is it this payslip?' : 'These deposits are exactly this take-home. Which one is this payslip?'}
                    </p>
                    <ul className="flex flex-col">
                      {candidates.map(c => (
                        <li key={c.transactionId} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-1 first:border-t-0">
                          <span className="min-w-0">
                            {formatDate(c.date)} · {c.name}
                            <span className="text-muted-foreground">{c.daysApart > 0 ? ` · ${c.daysApart} day${c.daysApart === 1 ? '' : 's'} from pay day` : ' · on pay day'}</span>
                          </span>
                          <button type="button" disabled={busy} onClick={() => void run(() => onMatch(c.transactionId))} className={`${action} px-2 font-bold text-primary hover:bg-muted`}>
                            That's it
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-muted-foreground">No deposit of exactly {formatGBP(p.net)} near the pay date.</p>
                )}
              </section>
            </div>

            <div className="mt-auto flex flex-wrap gap-2 border-t border-border p-5">
              {p.storagePath && (
                <button type="button" onClick={() => onOpenPdf(p.storagePath!)} className={`${action} bg-primary font-bold text-primary-foreground`}>
                  Open PDF
                </button>
              )}
              <button type="button" onClick={() => onEdit(p)} className={`${action} border border-border`}>
                Edit
              </button>
              <button type="button" onClick={() => onDelete(p)} className={`${action} ml-auto text-chart-5 hover:bg-muted`}>
                Delete
              </button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Bar({ pct, label, className }: { pct: number; label?: string; className: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className={`h-full rounded-full ${className}`} style={{ width: `${pct}%` }} />
      </div>
      {label && <span className="w-10 shrink-0 text-right text-xs font-normal tabular-nums text-muted-foreground">{label}</span>}
    </div>
  );
}
