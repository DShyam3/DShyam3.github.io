import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formatDate } from '@/lib/format-date';
import type { Payslip } from '@/lib/finance/payslip';
import { findPayslipTransactionCandidates } from '@/lib/finance/payslip-reconciliation';
import { pensionTypeOn } from '@/lib/finance/student-loan';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { PENSION_METHOD } from '../../finance-calcs';
import { signedDocumentUrl } from '../../finance-storage';
import { Calculator } from './Calculator';
import { useEmployerOrgs } from './EmployerMark';
import { Leave } from './Leave';
import { Overview } from './Overview';
import { PayBreakdown } from './PayBreakdown';
import { PayslipPanel } from './PayslipPanel';
import { Payslips } from './Payslips';
import { PayslipSheet, type PayslipTarget } from './PayslipSheet';
import { People } from './People';
import { SetupSheet } from './SetupSheet';
import { INCOME_SUBTABS, incomeSubFromPath, pathForIncome } from './paths';

const SUBTITLES: Record<ReturnType<typeof incomeSubFromPath>, string> = {
  '': 'What you earn, what comes off, and when it lands',
  breakdown: 'Your pay, per period',
  payslips: 'Every payslip, read on this device',
  calculator: 'Try any salary. Never changes your setup',
  leave: 'Your year of leave, booked and planned',
  people: 'Who paid you, and what for',
};

/** The redesigned Income & tax page: one header, five sub tabs. */
export default function IncomePage({ onMoreSettings }: { onMoreSettings: () => void }) {
  const { pathname } = useLocation();
  const sub = incomeSubFromPath(pathname);
  const {
    deletePayslip, removeUnusedDocument, payslipReconciliations, mockTransactions,
    savePayslipReconciliation, deletePayslipReconciliation, settings,
  } = useFinanceData();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { toast } = useToast();
  const orgs = useEmployerOrgs();
  const [setupOpen, setSetupOpen] = useState(false);
  const [detail, setDetail] = useState<Payslip | null>(null);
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

  const detailMatch = useMemo(
    () => (detail ? payslipReconciliations.find(r => r.payslipId === detail.id) : undefined),
    [detail, payslipReconciliations],
  );
  const detailCandidates = useMemo(() => {
    if (!detail || detailMatch) return [];
    const taken = new Set(payslipReconciliations.map(r => r.transactionId));
    return findPayslipTransactionCandidates(detail, mockTransactions.filter(t => !taken.has(t.id)));
  }, [detail, detailMatch, payslipReconciliations, mockTransactions]);

  const openPdf = async (path: string) => {
    const url = await signedDocumentUrl(path);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    else toast({ title: 'Could not open the document', variant: 'destructive' });
  };
  const removePayslip = (p: Payslip) => {
    setDetail(null);
    setSheet(null);
    askDelete({
      name: `payslip for ${formatDate(p.payDate)}`,
      onConfirm: async () => {
        if (await deletePayslip(p.id) && p.storagePath) await removeUnusedDocument(p.storagePath);
      },
    });
  };

  const onEditSetup = () => setSetupOpen(true);
  const navSub = sub === 'breakdown' ? '' : sub;
  // Money Hub moved to Thoughts; an old bookmark follows it.
  if (pathname.startsWith('/finance/income/money-hub')) return <Navigate to="/thoughts/money-hub" replace />;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">Income &amp; tax</h1>
          <p className="text-sm text-muted-foreground">{SUBTITLES[sub]}</p>
        </div>
      </header>
      <nav aria-label="Income and tax" className="-mx-1 flex gap-1 overflow-x-auto border-b border-border">
        {INCOME_SUBTABS.map(tab => {
          const active = tab.key === navSub;
          return (
            <Link
              key={tab.key || 'overview'}
              to={pathForIncome(tab.key)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-2 text-sm sm:px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active ? 'border-primary font-bold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {sub === '' && <Overview onEditSetup={onEditSetup} onOpenPayslip={setDetail} />}
      {sub === 'breakdown' && <PayBreakdown />}
      {sub === 'payslips' && <Payslips onOpenPayslip={setDetail} onNewPayslip={() => setSheet('new')} />}
      {sub === 'calculator' && <Calculator />}
      {sub === 'leave' && <Leave onEditSetup={onEditSetup} />}
      {sub === 'people' && <People />}
      <PayslipPanel
        orgs={orgs}
        payslip={detail}
        inBank={Boolean(detailMatch)}
        onClose={() => setDetail(null)}
        onOpenPdf={p => void openPdf(p)}
        onDelete={removePayslip}
        onEdit={p => { returnRow.current = p.id; setDetail(null); setSheet(p); }}
        deposit={detailMatch ? mockTransactions.find(t => t.id === detailMatch.transactionId) : undefined}
        candidates={detailCandidates}
        onMatch={transactionId => (detail ? savePayslipReconciliation(detail.id, transactionId) : Promise.resolve(false))}
        onUnmatch={() => (detail ? deletePayslipReconciliation(detail.id) : Promise.resolve(false))}
        taxRegion={settings.ukRegion === 'scotland' ? 'scotland' : 'rUK'}
        pensionMethod={PENSION_METHOD[pensionTypeOn(settings, detail?.payDate ?? '')]}
      />
      <PayslipSheet
        target={sheet}
        orgs={orgs}
        onOpenChange={open => { if (!open) setSheet(null); }}
        onSwitch={setSheet}
        onDelete={removePayslip}
        onOpenPdf={p => void openPdf(p)}
        onCloseAutoFocus={focusReturnRow}
      />
      <SetupSheet
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onMoreSettings={() => { setSetupOpen(false); onMoreSettings(); }}
      />
      {deleteDialog}
    </div>
  );
}
