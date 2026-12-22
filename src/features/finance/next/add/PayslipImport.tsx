import { PayslipImportDialog } from '../../components/PayslipImportDialog';
import { useEmployerOrgs } from '../income/EmployerMark';

/** The payslip import with files already chosen. Apart, so the PDF reader loads only for a payslip. */
export default function PayslipImport({ files, onOpenChange }: { files: readonly File[]; onOpenChange: (open: boolean) => void }) {
  return <PayslipImportDialog open onOpenChange={onOpenChange} orgs={useEmployerOrgs()} files={files} />;
}
