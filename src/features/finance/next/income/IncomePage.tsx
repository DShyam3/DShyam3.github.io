import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formatDate } from '@/lib/format-date';
import type { Payslip } from '@/lib/finance/payslip';
import { findPayslipTransactionCandidates } from '@/lib/finance/payslip-reconciliation';
import { pensionTypeOn } from '@/lib/finance/student-loan';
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
import { incomeSubFromPath } from './paths';

/** The Income & tax pages. The finance shell draws their title and sub tabs. */
export default function IncomePage({ onMoreSettings }: { onMoreSettings: () => void }) {
  const { pathname } = useLocation();
  const sub = incomeSubFromPath(pathname);
  const {
    deletePayslip, removeUnusedDocument, payslipReconciliations, mockTransactions,
    savePayslipReconciliation, deletePayslipReconciliation, settings, payslips,
  } = useFinanceData();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { toast } = useToast();
  const orgs = useEmployerOrgs();
  const [setupOpen, setSetupOpen] = useState(false);
  const [detail, setDetail] = useState<Payslip | null>(null);
  const [sheet, setSheet] = useState<PayslipTarget | null>(null);
  // A link to one payslip opens it once the list is here, and is then done.
  const [params, setParams] = useSearchParams();
  const asked = params.get('slip');
  useEffect(() => {
    const slip = asked && payslips.find(p => p.id === asked);
    if (!slip) return;
    setDetail(slip);
    setParams({}, { replace: true });
  }, [asked, payslips, setParams]);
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
  // Money Hub moved to Thoughts; an old bookmark follows it.
  if (pathname.startsWith('/finance/income/money-hub')) return <Navigate to="/thoughts/money-hub" replace />;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {sub === '' && <Overview onEditSetup={onEditSetup} onOpenPayslip={setDetail} />}
      {sub === 'breakdown' && <PayBreakdown />}
      {sub === 'payslips' && <Payslips onOpenPayslip={setDetail} onNewPayslip={() => setSheet('new')} />}
      {sub === 'calculator' && <Calculator />}
      {sub === 'leave' && <Leave key={params.get('day') ?? ''} asked={params.get('day')} onEditSetup={onEditSetup} />}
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
