import { InfoTip } from '@/components/ui/info-tip';
/**
 * Import a folder of payslips at once.
 *
 * Every file is read in this tab: parsed by pdf.js, checked, and shown before
 * anything is written (docs/finance/HISTORY.md 7.P). Nothing is sent to a model, and
 * the PDFs are uploaded only as archives, only when you press import.
 *
 * The review step is the point. A parser that quietly wrote twenty rows would
 * be worse than typing them, because a wrong figure would arrive looking
 * exactly like a right one.
 */

import { useEffect, useRef, useState } from 'react';
import { useFinanceData } from '../FinanceDataContext';
import { extractPayslipFromPdf } from '../payslip-pdf';
import { uploadFinanceDocument } from '../finance-storage';
import { payslipEmployerName } from '../employer-logo';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatGBP } from '@/features/finance/utils/calculations';
import { checkPayslip, findDuplicatePayslip, findMissingPayslipMonths, parsePayslipFilename, parsedFieldCount, type Payslip } from '@/lib/finance';
import { mergeImportedPayslip, payslipInTheWay, payslipToReplace, samePay } from '@/lib/finance/payslip-save';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/format-date';
import { AlertTriangle, Ban, Check, FolderOpen, Upload } from '@/components/ui/icons';
import { ShowFiguresButton } from './ShowFiguresButton';

type OrgRef = { name: string; aliases?: readonly string[]; logoUrl?: string | null };

interface Row {
  file: File;
  slip: Payslip;
  /** Money fields the PDF yielded, out of seven. */
  found: number;
  /** The payslip fields the file itself gave; only these go over a saved payslip. */
  read: ReadonlySet<string>;
  /** True when the pay date came from the filename rather than the document. */
  dateFromName: boolean;
  /** The filename gave a month and no day, so the pay date is a stand-in for it: the 1st. */
  monthOnly: boolean;
  include: boolean;
  error?: string;
  retry?: string;
  stagedPath?: string;
}

/** Saving this file would overwrite a payslip it may not be. */
const ANOTHER_HAS_DATE = 'Another payslip has this date. Use Type one in to add this one';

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
    const slip: Payslip = {
      ...base,
      // The document outranks the filename wherever it produced something.
      payDate: parsed.payDate ?? base.payDate,
      employer: payslipEmployerName(parsed.employer ?? base.employer, orgs),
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
    const read = new Set(Object.entries(parsed).filter(([, value]) => value !== undefined).map(([key]) => key));
    // A filename is a label someone typed, so it names the employer only where it names a known one.
    if (orgs.some(org => [org.name, ...(org.aliases ?? [])].includes(slip.employer ?? ''))) read.add('employer');
    return {
      file,
      slip,
      found: parsedFieldCount(parsed),
      read,
      dateFromName: !parsed.payDate && !!fromName.payDate,
      monthOnly: !parsed.payDate && !!fromName.monthOnly,
      // Nothing readable is not worth importing as a row of zeroes.
      include: parsedFieldCount(parsed) > 0 && !!slip.payDate,
    };
  } catch (err) {
    return {
      file, slip: base, found: 0, read: new Set(), dateFromName: !!fromName.payDate, monthOnly: !!fromName.monthOnly, include: false,
      error: err instanceof Error ? err.message : 'Could not read this file',
    };
  }
};

/** A payslip that may be this one: the same employer or pay in the month the filename gave. */
const sameMonth = (payslips: readonly Payslip[], row: Row) =>
  row.dateFromName ? findDuplicatePayslip(payslips, { ...row.slip, monthFallback: true }) : undefined;

export function PayslipImportDialog({ open, onOpenChange, orgs = [], files }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgs?: readonly OrgRef[];
  files?: readonly File[];
}) {
  const { payslips, savePayslip, fetchPayslips, removeUnusedDocument, profileId } = useFinanceData();
  const [rows, setRows] = useState<Row[]>([]);
  const [isReading, setIsReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [revealFigures, setRevealFigures] = useState(false);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | readonly File[] | null) => {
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
      const existing = payslipToReplace(payslips, row.slip, row.monthOnly);
      // Backfill automatically if the existing row is missing its PDF or figures.
      const needsBackfill = Boolean(
        existing && (!existing.storagePath || ((existing.gross === 0 && existing.net === 0) && row.found > 0)),
      );
      parsed.push((existing || sameMonth(payslips, row)) && !needsBackfill ? { ...row, include: false } : row);
      setProgress({ done: parsed.length, total: pdfs.length });
    }
    setRows(parsed.sort((a, b) => a.slip.payDate.localeCompare(b.slip.payDate)));
    setIsReading(false);
    setProgress(null);
  };

  // Files handed over by the Add button, which mounts this afresh for each.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (files) void handleFiles(files); }, []);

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
    let savedSlips = [...payslips];
    const written = new Set<string>();
    // The surest match goes first, whatever the file order: the same date and pay, then the date, then only the month.
    const sureness = (row: Row) => {
      if (row.monthOnly) return 0;
      const saved = payslipToReplace(payslips, row.slip, false);
      return saved && samePay(saved, row.slip) ? 2 : 1;
    };
    const ordered = [...chosen].sort((a, b) => sureness(b) - sureness(a));
    try {
      for (const [index, row] of ordered.entries()) {
        // A file that gives only a month never replaces a payslip another file here has just written.
        const candidates = row.monthOnly ? savedSlips.filter(p => !written.has(p.id)) : savedSlips;
        const existing = payslipToReplace(candidates, row.slip, row.monthOnly);
        if (payslipInTheWay(savedSlips, mergeImportedPayslip(row.slip, row.read, existing))) {
          unresolved.push({ ...row, include: false, retry: `${ANOTHER_HAS_DATE}.` });
          setProgress({ done: index + 1, total: chosen.length });
          continue;
        }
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
        const slip = mergeImportedPayslip(row.slip, row.read, existing, path);
        // A retry goes to the same payslip.
        const again = { ...row, slip: { ...row.slip, id: slip.id } };
        const outcome = await savePayslip(slip, false).catch(() => 'unknown');
        if (outcome !== 'saved') {
          unresolved.push({ ...again, stagedPath: path, retry: outcome === 'unknown' ? 'Save unconfirmed. Check before retrying.' : 'Save failed. Retry this file.' });
        } else {
          // Without the copy it replaced, which another file here could still match.
          savedSlips = [slip, ...savedSlips.filter(p => p.id !== slip.id)];
          written.add(slip.id);
          if (!path) unresolved.push({ ...again, retry: 'Figures saved. Retry to attach the PDF.' });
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
    <Dialog open={open} onOpenChange={next => { if (isImporting) return; onOpenChange(next); if (!next) setRevealFigures(false); }}>
      <PillCardContent
        data-reveal-figures={revealFigures ? 'true' : undefined}
       className="sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-8">
            <DialogTitle>Import payslips</DialogTitle>
            <ShowFiguresButton shown={revealFigures} onToggle={() => setRevealFigures(v => !v)} className="text-xs" />
          </div>
          <DialogDescription>
            Files are read in this tab. Check them before importing.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {!files && (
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
                  className="flex-1 min-w-0 border-primary/20 file:text-xs file:mr-2"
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
                  className="shrink-0"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Choose folder
                </Button>
              </div>
            </div>
          )}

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
                    className="inline-flex items-center rounded-md border border-border px-2 leading-5 text-muted-foreground hover:text-foreground hover:border-border/80 transition-colors"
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
                const existing = payslipToReplace(payslips, row.slip, row.monthOnly);
                const added = [
                  'Already added',
                  existing && existing.payDate !== row.slip.payDate && `on ${formatDate(existing.payDate)}`,
                  existing?.employer && existing.employer !== row.slip.employer && `as ${existing.employer}`,
                ].filter(Boolean).join(' ');
                const blocked = !existing && !!payslipInTheWay(payslips, row.slip);
                const note = existing
                  ? `${added} (check to replace) · `
                  : sameMonth(payslips, row) ? 'One already added this month (check to add another) · ' : '';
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
                    key={`${row.file.webkitRelativePath || row.file.name}:${row.slip.id}`}
                    className={cn(
                      'flex items-center gap-3 rounded-lg border px-3 py-2',
                      usable ? 'border-border/40 bg-card' : 'border-destructive/30 bg-destructive/10',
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
                      <div className="text-xs text-muted-foreground break-words">
                        {row.error || blocked
                          ? row.error ?? (row.retry ? null : ANOTHER_HAS_DATE)
                          : !readAnything
                            ? existing
                              ? `${added} — check to attach this PDF`
                              : `${note}No text layer — archive it and type the figures in`
                            : `${note}${row.found}/7 read${row.dateFromName ? ', date from filename' : ''}${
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
                  <li>A payslip you already have is replaced, so importing twice is safe. Anything the file does not show stays as it was.</li>
                </ul>
              </InfoTip>
            </div>
          )}
        </div>

        <DialogFooter className="pt-3">
          <Button variant="outline" type="button" disabled={isImporting} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            type="button"
            disabled={chosen.length === 0 || isReading || isImporting}
            onClick={() => void handleImport()}
          >
            <Upload className="h-3.5 w-3.5" />
            {isImporting ? 'Importing…' : `Import ${chosen.length || ''}`.trim()}
          </Button>
        </DialogFooter>
      </PillCardContent>
    </Dialog>
  );
}
