import { InfoTip } from '@/components/ui/info-tip';
/**
 * Import a folder of payslips at once.
 *
 * Every file is read in this tab: parsed by pdf.js, checked, and shown before
 * anything is written (REHAUL_PLAN.md 7.P). Nothing is sent to a model, and
 * the PDFs are uploaded only as archives, only when you press import.
 *
 * The review step is the point. A parser that quietly wrote twenty rows would
 * be worse than typing them, because a wrong figure would arrive looking
 * exactly like a right one.
 */

import { useRef, useState } from 'react';
import { useFinanceData } from '../FinanceDataContext';
import { extractPayslipFromPdf } from '../payslip-pdf';
import { uploadFinanceDocument } from '../finance-storage';
import { matchEmployerOrg } from '../employer-logo';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatGBP } from '@/features/finance/utils/calculations';
import { checkPayslip, findDuplicatePayslip, findMissingPayslipMonths, parsePayslipFilename, parsedFieldCount, type Payslip } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/format-date';
import { AlertTriangle, Ban, Check, Eye, EyeOff, FolderOpen, Upload } from 'lucide-react';
import { useGlobalFiguresHidden } from '../useHiddenFigures';

type OrgRef = { name: string; aliases?: readonly string[]; logoUrl?: string | null };

interface Row {
  file: File;
  slip: Payslip;
  /** Money fields the PDF yielded, out of seven. */
  found: number;
  /** True when the pay date came from the filename rather than the document. */
  dateFromName: boolean;
  include: boolean;
  error?: string;
  retry?: string;
  stagedPath?: string;
}

const rowFrom = async (file: File, orgs: readonly OrgRef[]): Promise<Row> => {
  const fromName = parsePayslipFilename(file.name);
  const base: Payslip = {
    id: `payslip_import_${crypto.randomUUID()}`,
    payDate: fromName.payDate ?? '',
    employer: fromName.employer,
    gross: 0, incomeTax: 0, nationalInsurance: 0, pensionEmployee: 0,
    pensionEmployer: 0, studentLoan: 0, otherDeductions: 0, net: 0,
  };

  try {
    const parsed = await extractPayslipFromPdf(file);
    const rawEmployer = parsed.employer ?? base.employer;
    const matchedEmployer = matchEmployerOrg(rawEmployer, orgs)?.name ?? rawEmployer;
    const slip: Payslip = {
      ...base,
      // The document outranks the filename wherever it produced something.
      payDate: parsed.payDate ?? base.payDate,
      employer: matchedEmployer,
      gross: parsed.gross ?? 0,
      incomeTax: parsed.incomeTax ?? 0,
      nationalInsurance: parsed.nationalInsurance ?? 0,
      pensionEmployee: parsed.pensionEmployee ?? 0,
      pensionEmployer: parsed.pensionEmployer ?? 0,
      studentLoan: parsed.studentLoan ?? 0,
      otherDeductions: parsed.otherDeductions ?? 0,
      net: parsed.net ?? 0,
      lines: parsed.lines,
    };
    return {
      file,
      slip,
      found: parsedFieldCount(parsed),
      dateFromName: !parsed.payDate && !!fromName.payDate,
      // Nothing readable is not worth importing as a row of zeroes.
      include: parsedFieldCount(parsed) > 0 && !!slip.payDate,
    };
  } catch (err) {
    return {
      file, slip: base, found: 0, dateFromName: !!fromName.payDate, include: false,
      error: err instanceof Error ? err.message : 'Could not read this file',
    };
  }
};

export function PayslipImportDialog({ open, onOpenChange, orgs = [] }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgs?: readonly OrgRef[];
}) {
  const { payslips, savePayslip, fetchPayslips, removeUnusedDocument, profileId } = useFinanceData();
  const [rows, setRows] = useState<Row[]>([]);
  const [isReading, setIsReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [revealFigures, setRevealFigures] = useState(false);
  const globalFiguresHidden = useGlobalFiguresHidden();
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const pdfs = Array.from(files).filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (pdfs.length === 0) return;
    setIsReading(true);
    setRows([]);
    setProgress({ done: 0, total: pdfs.length });
    const parsed: Row[] = [];
    // Sequential, not Promise.all: pdf.js spins up a worker per document and
    // twenty at once makes the tab unresponsive on the machine doing the work.
    for (const file of pdfs) {
      const row = await rowFrom(file, orgs);
      const duplicate = findDuplicatePayslip(payslips, {
        payDate: row.slip.payDate,
        employer: row.slip.employer,
        gross: row.slip.gross,
        net: row.slip.net,
        monthFallback: row.dateFromName,
      });
      // Backfill automatically if the existing row is missing its PDF or figures.
      const needsBackfill = Boolean(
        duplicate && (!duplicate.storagePath || ((duplicate.gross === 0 && duplicate.net === 0) && row.found > 0)),
      );
      parsed.push(duplicate && !needsBackfill ? { ...row, include: false } : row);
      setProgress({ done: parsed.length, total: pdfs.length });
    }
    setRows(parsed.sort((a, b) => a.slip.payDate.localeCompare(b.slip.payDate)));
    setIsReading(false);
    setProgress(null);
  };

  const chosen = rows.filter(r => r.include);
  const unreadable = rows.filter(r => r.found === 0).length;
  const mismatched = rows.filter(r => r.found > 0 && !checkPayslip(r.slip).reconciles).length;
  const missingMonths = rows.length > 0
    ? findMissingPayslipMonths([...payslips.map(p => p.payDate), ...rows.map(r => r.slip.payDate)])
    : [];

  const handleImport = async () => {
    if (!profileId || chosen.length === 0) return;
    setIsImporting(true);
    setProgress({ done: 0, total: chosen.length });
    const unresolved: Row[] = [];
    // A second file in the batch can refer to the first file's pay date.
    const savedSlips = [...payslips];
    try {
      for (const [index, row] of chosen.entries()) {
        const existing = savedSlips.find(p => p.payDate === row.slip.payDate && (p.employer ?? '') === (row.slip.employer ?? ''));
        const figures = row.found === 0 && existing ? existing : row.slip;
        let path = row.stagedPath?.startsWith(`${profileId}/`) ? row.stagedPath : undefined;
        try {
          path ??= (await uploadFinanceDocument(row.file, profileId)).path;
        } catch {
          // Keep the figures if possible, but never replace an existing PDF with null.
          if (!row.found) {
            unresolved.push({ ...row, retry: 'PDF upload failed. Retry to archive.' });
            setProgress({ done: index + 1, total: chosen.length });
            continue;
          }
        }
        const slip = { ...figures, id: existing?.id ?? row.slip.id, payDate: row.slip.payDate, employer: row.slip.employer, storagePath: path ?? existing?.storagePath };
        const outcome = await savePayslip(slip, false).catch(() => 'unknown');
        if (outcome !== 'saved') {
          unresolved.push({ ...row, stagedPath: path, retry: outcome === 'unknown' ? 'Save unconfirmed. Check before retrying.' : 'Save failed. Retry this file.' });
        } else {
          savedSlips.unshift(slip);
          if (!path) unresolved.push({ ...row, retry: 'Figures saved. Retry to attach the PDF.' });
          if (path && existing?.storagePath && existing.storagePath !== path) {
            await removeUnusedDocument(existing.storagePath);
          }
        }
        setProgress({ done: index + 1, total: chosen.length });
      }
      await fetchPayslips(profileId);
      setRows(unresolved);
      if (!unresolved.length) onOpenChange(false);
    } finally {
      setIsImporting(false);
      setProgress(null);
    }
  };

  const toggle = (index: number) =>
    setRows(rs => rs.map((r, i) => (i === index ? { ...r, include: !r.include } : r)));

  return (
    <Dialog open={open} onOpenChange={next => { onOpenChange(next); if (!next) setRevealFigures(false); }}>
      <DialogContent
        data-reveal-figures={revealFigures ? 'true' : undefined}
        className="sm:rounded-lg border border-border/40 bg-card max-w-2xl p-6 font-mono"
      >
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-8">
            <DialogTitle className="text-sm uppercase tracking-wider font-semibold text-foreground">Import payslips</DialogTitle>
            {globalFiguresHidden && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRevealFigures(v => !v)}
                className="h-7 px-2 text-xs gap-2 text-muted-foreground hover:text-foreground shrink-0"
              >
                {revealFigures ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                {revealFigures ? 'Hide figures' : 'Show figures'}
              </Button>
            )}
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Files are read in this tab. Check them before importing.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="space-y-1">
            <Label htmlFor="payslip-import-files" className="text-xs">Choose PDFs or a folder</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="payslip-import-files"
                type="file"
                accept="application/pdf"
                multiple
                disabled={isReading || isImporting}
                onChange={e => void handleFiles(e.target.files)}
                className="flex-1 min-w-0 rounded-lg h-9 border-primary/20 bg-background/50 text-xs file:text-xs file:mr-2"
              />
              <input
                ref={folderInputRef}
                type="file"
                className="hidden"
                multiple
                {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                onChange={e => void handleFiles(e.target.files)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isReading || isImporting}
                onClick={() => folderInputRef.current?.click()}
                className="h-9 rounded-lg text-xs gap-2 border-border/40 shrink-0"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Choose folder
              </Button>
            </div>
          </div>

          {progress && (
            <p className="text-xs text-muted-foreground">
              {isImporting ? 'Importing' : 'Reading'} {progress.done} of {progress.total}…
            </p>
          )}

          {rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">Select</span>
                {([
                  ['All', () => setRows(rs => rs.map(r => ({ ...r, include: !r.error && !!r.slip.payDate })))],
                  ['Only with figures', () => setRows(rs => rs.map(r => ({ ...r, include: r.found > 0 && !!r.slip.payDate })))],
                  ['None', () => setRows(rs => rs.map(r => ({ ...r, include: false })))],
                ] as const).map(([label, apply]) => (
                  <button
                    key={label}
                    type="button"
                    disabled={isImporting}
                    onClick={apply}
                    className="inline-flex items-center rounded-md border border-border/40 px-2 leading-5 text-muted-foreground hover:text-foreground hover:border-border/80 transition-colors"
                  >
                    {label}
                  </button>
                ))}
              </div>
              {missingMonths.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Missing months in timeline: {missingMonths.join(', ')}
                </p>
              )}
            </div>
          )}

          {rows.length > 0 && (
            <div className="space-y-1 max-h-[45dvh] overflow-y-auto pr-1">
              {rows.map((row, i) => {
                const check = checkPayslip(row.slip);
                const duplicate = findDuplicatePayslip(payslips, {
                  payDate: row.slip.payDate,
                  employer: row.slip.employer,
                  gross: row.slip.gross,
                  net: row.slip.net,
                  monthFallback: row.dateFromName,
                });
                // A file that yielded nothing is not a file that balances.
                // Zero minus zero reconciles arithmetically and means nothing,
                // and a tick against £0.00 is a pass claimed from no data.
                const readAnything = row.found > 0;
                // A scan with no text layer still deserves storing. Its
                // figures get typed in later; losing the document because a
                // parser could not read it would be the worse outcome.
                const usable = !row.error && !!row.slip.payDate;
                return (
                  <div
                    key={row.slip.id}
                    className={cn(
                      'flex items-center gap-3 rounded-lg border px-3 py-2',
                      usable ? 'border-border/40 bg-card/40' : 'border-destructive/30 bg-destructive/10',
                    )}
                  >
                    <Checkbox
                      checked={row.include}
                      disabled={isImporting || !usable}
                      onCheckedChange={() => toggle(i)}
                      className="h-3.5 w-3.5 rounded border-primary/30 shrink-0"
                      aria-label={`Import ${row.file.name}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-foreground truncate">
                        {formatDate(row.slip.payDate) || 'No date found'}
                        {row.slip.employer ? ` · ${row.slip.employer}` : ''}
                      </div>
                      {row.retry && <p className="text-xs text-destructive break-words" role="status">{row.file.name} · {row.retry}</p>}
                      <div className="text-xs text-muted-foreground truncate">
                        {row.error
                          ? row.error
                          : !readAnything
                            ? duplicate
                              ? 'Already added — check to attach this PDF'
                              : 'No text layer — archive it and type the figures in'
                            : `${duplicate ? 'Already added (check to replace) · ' : ''}${row.found}/7 read${row.dateFromName ? ', date from filename' : ''}${
                                check.reconciles ? '' : ` · off by ${formatGBP(check.difference)}`}`}
                      </div>
                    </div>
                    <div className="text-xs text-foreground tabular-nums shrink-0">
                      {readAnything ? formatGBP(row.slip.net) : '—'}
                    </div>
                    {readAnything
                      ? (check.reconciles
                          ? <Check className="h-3.5 w-3.5 shrink-0 text-positive" aria-label="Reconciles" />
                          : <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-chart-4" aria-label="Does not reconcile" />)
                      : <Ban className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Nothing read" />}
                  </div>
                );
              })}
            </div>
          )}

          {rows.length > 0 && (
            <div className="flex items-center gap-2">
              <p className="text-xs text-muted-foreground">
                {chosen.length} of {rows.length} selected
                {unreadable > 0 && `, ${unreadable} with no figures`}
                {mismatched > 0 && `, ${mismatched} not balancing`}
              </p>
              <InfoTip title="Importing payslips">
                <ul className="list-disc space-y-1 pl-4">
                  <li>Unreadable files are unticked. Import them as an archive and type the figures in later.</li>
                  <li>A payslip already held for the same date is replaced, so importing twice is safe.</li>
                </ul>
              </InfoTip>
            </div>
          )}
        </div>

        <DialogFooter className="pt-3 gap-2 sm:gap-0">
          <Button variant="outline" type="button" onClick={() => onOpenChange(false)} className="rounded-lg text-xs h-8">Cancel</Button>
          <Button
            type="button"
            disabled={chosen.length === 0 || isReading || isImporting}
            onClick={() => void handleImport()}
            className="rounded-lg bg-primary text-primary-foreground text-xs h-8"
          >
            <Upload className="h-3.5 w-3.5" />
            {isImporting ? 'Importing…' : `Import ${chosen.length || ''}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
