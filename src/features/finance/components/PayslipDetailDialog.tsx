/**
 * One payslip, as the payslip states it.
 *
 * The summary columns are what the app computes from; this shows the line
 * items behind them, which is the difference between "£167.93 of other
 * deductions" and "a gym membership and the arrears for it".
 *
 * Where a payslip was captured by hand there are no lines, so the columns are
 * shown instead — the same figures, less detail, rather than an empty panel.
 */

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatGBP } from '@/features/finance/utils/calculations';
import { formatDate } from '@/lib/format-date';
import {
  checkPayslip,
  formatPayslipLineLabel,
  groupPayslipLines,
  totalDeductions,
  type Payslip,
  type PayslipTransactionCandidate,
  type PayslipTransactionReconciliation,
  type ReconciliationTransaction,
} from '@/lib/finance';
import { cn } from '@/lib/utils';
import { AlertTriangle, CheckCircle2, Download, Link2, Pencil, Trash2, Unlink } from 'lucide-react';
import { useState } from 'react';

const Row = ({ label, value, tone }: { label: string; value: string; tone?: 'muted' | 'negative' }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
    <span className={cn('text-xs', tone === 'muted' ? 'text-muted-foreground' : 'text-foreground')}>{label}</span>
    <span className={cn('text-xs tabular-nums', tone === 'negative' ? 'text-destructive' : 'text-foreground')}>{value}</span>
  </div>
);

export function PayslipDetailDialog({
  payslip,
  logo,
  reconciliation,
  transaction,
  candidates = [],
  onOpenChange,
  onEdit,
  onDelete,
  onOpenPdf,
  onConfirmTransaction,
  onRemoveTransaction,
}: {
  payslip: Payslip | null;
  logo?: string | null;
  reconciliation?: PayslipTransactionReconciliation;
  transaction?: ReconciliationTransaction;
  candidates?: readonly PayslipTransactionCandidate[];
  onOpenChange: (open: boolean) => void;
  onEdit: (p: Payslip) => void;
  onDelete: (p: Payslip) => void;
  onOpenPdf: (path: string) => void;
  onConfirmTransaction: (transactionId: string) => Promise<boolean>;
  onRemoveTransaction: () => Promise<boolean>;
}) {
  const [isUpdatingMatch, setIsUpdatingMatch] = useState(false);
  if (!payslip) return null;
  const check = checkPayslip(payslip);
  const { payments, benefits, deductions, biks } = groupPayslipLines(payslip.lines);
  const hasLines = payments.length + benefits.length + deductions.length > 0;

  const confirmTransaction = async (transactionId: string) => {
    if (isUpdatingMatch) return;
    setIsUpdatingMatch(true);
    try {
      await onConfirmTransaction(transactionId);
    } finally {
      setIsUpdatingMatch(false);
    }
  };

  const removeTransaction = async () => {
    if (isUpdatingMatch) return;
    setIsUpdatingMatch(true);
    try {
      await onRemoveTransaction();
    } finally {
      setIsUpdatingMatch(false);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:rounded-lg border border-border/40 bg-card max-w-md p-6 font-mono">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-3">
            {logo && (
              <div className="h-11 w-11 shrink-0 flex items-center justify-center rounded-lg bg-white ring-1 ring-black/10 p-2">
                <img src={logo} alt="" className="w-full h-full object-contain" />
              </div>
            )}
            <div className="min-w-0 flex-1 basis-32">
              <DialogTitle className="text-sm font-semibold text-foreground">
                {payslip.employer || 'Payslip'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Paid {formatDate(payslip.payDate)}
              </DialogDescription>
            </div>
            <div className="ml-auto text-right shrink-0">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Take-home</div>
              <div className="text-base font-semibold text-foreground tabular-nums">{formatGBP(payslip.net)}</div>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {hasLines ? (
            <>
              {payments.length > 0 && (
                <section>
                  <h4 className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Payments</h4>
                  <div className="divide-y divide-border/30">
                    {payments.map(l => <Row key={l.label} label={formatPayslipLineLabel(l.label)} value={formatGBP(l.amount)} />)}
                  </div>
                </section>
              )}

              {benefits.length > 0 && (
                <section>
                  <h4 className="text-xs uppercase tracking-wider text-muted-foreground mb-1">
                    Benefits and sacrifices
                  </h4>
                  {/* Named separately because they are taken from pay rather
                      than listed as deductions -- they reduce what is taxed,
                      which is why the tax on this payslip is lower than the
                      headline salary would suggest. */}
                  <div className="divide-y divide-border/30">
                    {benefits.map(l => <Row key={l.label} label={formatPayslipLineLabel(l.label)} value={`−${formatGBP(l.amount)}`} tone="negative" />)}
                  </div>
                </section>
              )}

              {deductions.length > 0 && (
                <section>
                  <h4 className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Deductions</h4>
                  <div className="divide-y divide-border/30">
                    {deductions.map(l => <Row key={l.label} label={formatPayslipLineLabel(l.label)} value={`−${formatGBP(l.amount)}`} tone="negative" />)}
                  </div>
                </section>
              )}
            </>
          ) : (
            <section>
              <h4 className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Summary</h4>
              <div className="divide-y divide-border/30">
                <Row label="Gross" value={formatGBP(payslip.gross)} />
                {payslip.incomeTax !== 0 && <Row label="Income tax" value={`−${formatGBP(payslip.incomeTax)}`} tone="negative" />}
                {payslip.nationalInsurance !== 0 && <Row label="National Insurance" value={`−${formatGBP(payslip.nationalInsurance)}`} tone="negative" />}
                {payslip.pensionEmployee !== 0 && <Row label="Pension" value={`−${formatGBP(payslip.pensionEmployee)}`} tone="negative" />}
                {payslip.studentLoan !== 0 && <Row label="Student loan" value={`−${formatGBP(payslip.studentLoan)}`} tone="negative" />}
                {payslip.otherDeductions !== 0 && <Row label="Other" value={`−${formatGBP(payslip.otherDeductions)}`} tone="negative" />}
              </div>
            </section>
          )}

          <section className="rounded-lg border border-border/40 bg-card/40 px-3 py-2">
            <Row label="Gross" value={formatGBP(payslip.gross)} tone="muted" />
            <Row label="Taken off" value={`−${formatGBP(totalDeductions(payslip))}`} tone="muted" />
            <div className="border-t border-border/40 mt-1 pt-1">
              <Row label="Take-home" value={formatGBP(payslip.net)} />
            </div>
            {payslip.pensionEmployer > 0 && (
              <div className="border-t border-border/30 mt-1 pt-1">
                <Row label="Employer pension (not deducted)" value={`+${formatGBP(payslip.pensionEmployer)}`} tone="muted" />
              </div>
            )}
            {biks.length > 0 && (
              <div className="border-t border-border/30 mt-1 pt-1">
                {biks.map(l => (
                  <Row key={l.label} label={`${formatPayslipLineLabel(l.label)} (taxable benefit)`} value={`+${formatGBP(l.amount)}`} tone="muted" />
                ))}
              </div>
            )}
            {!check.reconciles && (
              <p className="flex items-start gap-2 text-xs text-destructive pt-1">
                <span className="flex h-4 shrink-0 items-center"><AlertTriangle className="h-3.5 w-3.5" /></span>
                Gross minus what came off is {formatGBP(check.expectedNet)}, but the payslip
                states {formatGBP(check.statedNet)}.
              </p>
            )}
          </section>

          {payslip.net > 0 && (
            <section className="rounded-lg border border-border/40 bg-card/40 px-3 py-3">
              <div className="flex items-center gap-2">
                <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <h4 className="text-xs uppercase tracking-wider text-muted-foreground">Bank payment</h4>
              </div>

              {reconciliation && transaction ? (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-32">
                    <p className="flex items-center gap-2 text-xs text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-positive" aria-hidden="true" />
                      Confirmed incoming payment
                    </p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {formatDate(transaction.date)} · {transaction.name} · {formatGBP(Math.abs(transaction.amount))}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    type="button"
                    size="sm"
                    disabled={isUpdatingMatch}
                    onClick={() => void removeTransaction()}
                    className="h-8 shrink-0 gap-2 px-2 text-xs text-muted-foreground hover:text-destructive"
                  >
                    <Unlink className="h-3.5 w-3.5" /> Unlink
                  </Button>
                </div>
              ) : candidates.length > 0 ? (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Exact take-home matches from the pay month. Confirm the one your bank received.
                  </p>
                  {candidates.map(candidate => (
                    <div key={candidate.transactionId} className="flex items-center justify-between gap-3 rounded-md border border-border/30 px-3 py-2">
                      <div className="min-w-0 flex-1 basis-32">
                        <p className="truncate text-xs text-foreground">{candidate.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(candidate.date)} · {formatGBP(Math.abs(candidate.amount))}
                          {candidate.daysApart > 0 && ` · ${candidate.daysApart}d from pay date`}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isUpdatingMatch}
                        onClick={() => void confirmTransaction(candidate.transactionId)}
                        className="h-8 shrink-0 px-2 text-xs"
                      >
                        Confirm
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  No exact incoming take-home payment was found in this pay date's month, or within five days of it.
                </p>
              )}
            </section>
          )}

          {payslip.notes && <p className="text-xs text-muted-foreground">{payslip.notes}</p>}
          {payslip.storagePath && (
            <p className="text-xs text-muted-foreground truncate" title={payslip.storagePath}>
              Archived file: {payslip.storagePath.split('/').pop()}
            </p>
          )}
        </div>

        <DialogFooter className="pt-3 gap-2">
          <Button variant="ghost" type="button" onClick={() => onDelete(payslip)}
            className="rounded-lg text-xs h-8 text-muted-foreground hover:text-destructive sm:mr-auto">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
          {payslip.storagePath && (
            <Button variant="outline" type="button" onClick={() => onOpenPdf(payslip.storagePath!)}
              className="rounded-lg text-xs h-8">
              <Download className="h-3.5 w-3.5" /> Open PDF
            </Button>
          )}
          <Button variant="outline" type="button" onClick={() => onEdit(payslip)} className="rounded-lg text-xs h-8">
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
