import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { formatDate } from '@/lib/format-date';
import type { Payslip } from '@/lib/finance/payslip';
import { formatGBP } from '../../utils/calculations';
import { shareOf } from './payslips-model';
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
}

export function PayslipPanel({ payslip: p, orgs, inBank, onClose, onOpenPdf, onDelete, onEdit }: Props) {
  const rows = p
    ? [
        { label: 'Pension', amount: p.pensionEmployee, bar: 'bg-chart-2' },
        { label: 'Income tax', amount: p.incomeTax, bar: 'bg-chart-5' },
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
                    <td className="py-3"><Bar pct={100} className="bg-border" /></td>
                    <td className="py-3 pl-4 text-right tabular-nums">{formatGBP(p.gross)}</td>
                  </tr>
                  {rows.map(r => (
                    <tr key={r.label} className="border-t border-border">
                      <th scope="row" className="py-3 pr-4 text-left font-normal">{r.label}</th>
                      <td className="py-3"><Bar pct={shareOf(r.amount, p.gross)} className={r.bar} /></td>
                      <td className="py-3 pl-4 text-right tabular-nums">−{formatGBP(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-foreground/20 font-bold">
                    <th scope="row" className="py-3 pr-4 text-left">Take-home</th>
                    <td className="py-3"><Bar pct={shareOf(p.net, p.gross)} className="bg-positive" /></td>
                    <td className="py-3 pl-4 text-right tabular-nums text-positive">{formatGBP(p.net)}</td>
                  </tr>
                </tfoot>
              </table>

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

function Bar({ pct, className }: { pct: number; className: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div className={`h-full rounded-full ${className}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
