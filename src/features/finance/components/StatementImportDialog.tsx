/**
 * Review-and-import UI for bank statement CSV/OFX files.
 *
 * The statement never leaves this browser as a file. `parseStatement` turns
 * it into rows here; only the rows the person selects travel through the
 * normal, authenticated finance save path.
 */

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, FileUp, Loader2, Upload } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatDate } from '@/lib/format-date';
import {
  cleanPayeeName,
  pairWithSaved,
  parseStatement,
  statementTransactionId,
  statementTransactionKey,
  type AmountConvention,
  type NumericDateOrder,
  type ParsedStatementTransaction,
  type StatementParseResult,
} from '@/lib/finance';
import type { BankAccount, MockTransaction } from '@/features/finance/finance-types';
import { cn } from '@/lib/utils';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

interface PreviewRow {
  transaction: ParsedStatementTransaction;
  id: string;
  key: string;
  duplicate: 'existing' | 'file' | undefined;
}

interface StatementImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Chosen or dropped before this opens. */
  file: File;
  transactions: MockTransaction[];
  bankAccounts: BankAccount[];
  formatGBP: (value: number) => string;
  onImport: (transactions: MockTransaction[], imported: number) => void;
}

export function StatementImportDialog({
  open,
  onOpenChange,
  file,
  transactions,
  bankAccounts,
  formatGBP,
  onImport,
}: StatementImportDialogProps) {
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [numericDateOrder, setNumericDateOrder] = useState<NumericDateOrder>('day-first');
  const [amountConvention, setAmountConvention] = useState<AmountConvention>('bank-signed');
  const [activeFile, setActiveFile] = useState<File | null>(null);
  const [sourceText, setSourceText] = useState('');
  const [parsed, setParsed] = useState<StatementParseResult | null>(null);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [isReading, setIsReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);

  const reset = () => {
    setSelectedAccountId('');
    setNumericDateOrder('day-first');
    setAmountConvention('bank-signed');
    setActiveFile(null);
    setSourceText('');
    setParsed(null);
    setOverrides({});
    setReadError(null);
  };

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  };

  const parseActiveFile = (
    nextDateOrder = numericDateOrder,
    nextAmountConvention = amountConvention,
  ) => {
    if (!activeFile) return;
    setParsed(parseStatement(activeFile.name, sourceText, {
      numericDateOrder: nextDateOrder,
      amountConvention: nextAmountConvention,
    }));
    setOverrides({});
  };

  const handleFile = async (file: File) => {
    setReadError(null);
    setParsed(null);
    setOverrides({});
    if (file.size > MAX_FILE_BYTES) {
      setActiveFile(null);
      setSourceText('');
      setReadError('Choose a statement smaller than 10 MB.');
      return;
    }
    setIsReading(true);
    try {
      const text = await file.text();
      setActiveFile(file);
      setSourceText(text);
      setParsed(parseStatement(file.name, text, { numericDateOrder, amountConvention }));
    } catch {
      setActiveFile(null);
      setSourceText('');
      setReadError('This statement could not be read in the browser.');
    } finally {
      setIsReading(false);
    }
  };

  // Files handed over by the Add button, which mounts this afresh for each.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void handleFile(file); }, []);

  const previewRows = useMemo<PreviewRow[]>(() => {
    if (!parsed || !selectedAccountId) return [];
    const existingIds = new Set(transactions.map(transaction => transaction.id));
    const seen = new Set<string>();
    const occurrenceCounts = new Map<string, number>();

    const withIds = parsed.transactions.map(transaction => {
      const fallbackKey = statementTransactionKey(selectedAccountId, { ...transaction, sourceId: undefined });
      const occurrence = transaction.sourceId ? 0 : (occurrenceCounts.get(fallbackKey) ?? 0);
      if (!transaction.sourceId) {
        occurrenceCounts.set(fallbackKey, occurrence + 1);
      }
      const id = statementTransactionId(selectedAccountId, transaction, occurrence);
      const repeated = occurrence > 0 || seen.has(id);
      seen.add(id);
      return { transaction, id, repeated };
    });
    // A row this file already added answers for itself; the rest are paired
    // with what the account holds from its bank, by hand or from another file.
    // The account it came from counts too, where the owner has since moved it.
    const importedBefore = new Set(withIds.filter(row => existingIds.has(row.id)).map(row => row.id));
    const others = withIds.filter(row => !importedBefore.has(row.id));
    const pairs = pairWithSaved(
      others.map(({ transaction }) => ({ ...transaction, name: transaction.description })),
      transactions.filter(tx => !importedBefore.has(tx.id)
        && (tx.accountId === selectedAccountId || tx.bankAccountId === selectedAccountId))
        .map(tx => ({ ...tx, name: tx.merchant || tx.name })),
    );
    const held = new Set(others.filter((_, index) => pairs.has(index)));
    return withIds.map(row => ({
      transaction: row.transaction,
      id: row.id,
      key: `${row.id}:${row.transaction.sourceRow}`,
      duplicate: importedBefore.has(row.id) || held.has(row) ? 'existing' : row.repeated ? 'file' : undefined,
    }));
  }, [parsed, selectedAccountId, transactions]);

  const selectedRows = previewRows.filter(row => overrides[row.key] ?? !row.duplicate);
  const skippedDuplicates = previewRows.filter(row => row.duplicate && !(overrides[row.key] ?? !row.duplicate)).length;

  const toggleRow = (row: PreviewRow) => {
    const currentlyIncluded = overrides[row.key] ?? !row.duplicate;
    setOverrides(current => ({ ...current, [row.key]: !currentlyIncluded }));
  };

  const choose = (include: boolean) => {
    setOverrides(Object.fromEntries(previewRows.map(row => [row.key, include])));
  };

  const handleImport = () => {
    if (!selectedAccountId || selectedRows.length === 0) return;
    const existingIds = new Set(transactions.map(transaction => transaction.id));
    const added: MockTransaction[] = [];
    for (const row of selectedRows) {
      // A stable ID makes a literal re-import a no-op. More importantly, do
      // not overwrite the category, note, or reviewed decision already made
      // for that row — import is acquisition, not a destructive refresh.
      if (existingIds.has(row.id)) continue;
      existingIds.add(row.id);
      added.push({
        id: row.id,
        name: cleanPayeeName(row.transaction.description),
        merchant: row.transaction.description,
        category: 'Uncategorised',
        amount: row.transaction.amount,
        date: row.transaction.date,
        isReviewed: true,
        accountId: selectedAccountId,
        bankAccountId: selectedAccountId,
        tags: ['statement-import'],
        isRecurring: false,
      });
    }
    onImport([...added, ...transactions], added.length);
    changeOpen(false);
  };

  const parsedRows = parsed?.transactions.length ?? 0;
  const issuePreview = parsed?.issues.slice(0, 3) ?? [];

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <PillCardContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-primary" /> Import bank statement
          </DialogTitle>
          <DialogDescription>
            Parsed in this browser. Only checked rows are saved.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.3fr_1fr]">
            <div className="min-w-0 space-y-1">
              <span className="text-xs font-medium">Statement</span>
              <p className="flex min-h-11 items-center gap-2 text-sm"><FileUp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate">{file.name}</span></p>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Import into</Label>
              <Select value={selectedAccountId || '__choose_account'} onValueChange={value => {
                setSelectedAccountId(value === '__choose_account' ? '' : value);
                setOverrides({});
              }}>
                <SelectTrigger className="border-primary/20">
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__choose_account" className="text-xs">Choose an account</SelectItem>
                  {bankAccounts.map(account => (
                    <SelectItem key={account.id} value={account.id} className="text-xs">
                      {account.name} · {account.issuer}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {parsed?.format === 'csv' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-xl bg-well p-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Numeric dates</Label>
                <Select value={numericDateOrder} onValueChange={(value: NumericDateOrder) => {
                  setNumericDateOrder(value);
                  parseActiveFile(value, amountConvention);
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day-first" className="text-xs">Day first · 31/12/2026</SelectItem>
                    <SelectItem value="month-first" className="text-xs">Month first · 12/31/2026</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Signed Amount / Value column</Label>
                <Select value={amountConvention} onValueChange={(value: AmountConvention) => {
                  setAmountConvention(value);
                  parseActiveFile(numericDateOrder, value);
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bank-signed" className="text-xs">Positive = money in</SelectItem>
                    <SelectItem value="outflow-positive" className="text-xs">Positive = money out</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="sm:col-span-2 text-xs text-muted-foreground">
                Debit/Credit columns override this.
              </p>
            </div>
          )}

          {isReading && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading statement…</p>
          )}
          {readError && <p className="text-xs text-destructive">{readError}</p>}

          {parsed && (
            <div className="space-y-4">
              {parsed.ambiguousDateCount > 0 && (
                <div className="flex gap-2 rounded-xl bg-chart-4/10 px-3 py-2 text-xs text-foreground">
                  <span className="flex h-4 shrink-0 items-center"><AlertTriangle className="h-3.5 w-3.5 text-chart-4" /></span>
                  <span>{parsed.ambiguousDateCount} numeric date{parsed.ambiguousDateCount === 1 ? '' : 's'} can mean two days. Confirm the date order above before importing.</span>
                </div>
              )}

              {issuePreview.length > 0 && (
                <div className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-foreground space-y-1">
                  {issuePreview.map((issue, index) => <p key={`${issue.sourceRow ?? 'file'}-${index}`}>{issue.sourceRow ? `Row ${issue.sourceRow}: ` : ''}{issue.message}</p>)}
                  {(parsed.issues.length > issuePreview.length) && <p>…and {parsed.issues.length - issuePreview.length} more skipped row{parsed.issues.length - issuePreview.length === 1 ? '' : 's'}.</p>}
                </div>
              )}

              {parsedRows > 0 && !selectedAccountId && (
                <p className="text-xs text-muted-foreground">Choose the account this statement belongs to to review duplicates and enable import.</p>
              )}

              {previewRows.length > 0 && (
                <>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Select</span>
                    <button type="button" onClick={() => choose(true)} className="inline-flex items-center rounded-md border border-border px-2 leading-5 text-muted-foreground hover:text-foreground hover:border-border/80">All</button>
                    <button type="button" onClick={() => choose(false)} className="inline-flex items-center rounded-md border border-border px-2 leading-5 text-muted-foreground hover:text-foreground hover:border-border/80">None</button>
                    {skippedDuplicates > 0 && <span className="ml-auto text-muted-foreground">{skippedDuplicates} duplicate{skippedDuplicates === 1 ? '' : 's'} unticked</span>}
                  </div>
                  <div className="max-h-[36dvh] overflow-y-auto space-y-1 pr-1">
                    {previewRows.map(row => {
                      const included = overrides[row.key] ?? !row.duplicate;
                      const isIncome = row.transaction.amount < 0;
                      return (
                        <div key={row.key} className={cn(
                          'flex items-center gap-3 rounded-lg border px-3 py-2',
                          row.duplicate ? 'border-chart-4/30 bg-chart-4/5' : 'border-border/30 bg-background/30',
                        )}>
                          <Checkbox checked={included} onCheckedChange={() => toggleRow(row)} className="h-3.5 w-3.5 rounded border-primary/30 shrink-0" aria-label={`Import ${row.transaction.description}`} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-foreground">{row.transaction.description}</p>
                            <p className="text-xs text-muted-foreground">{formatDate(row.transaction.date)}{row.duplicate ? ` · ${row.duplicate === 'existing' ? 'already in ledger' : 'repeated in this file'}` : ''}</p>
                          </div>
                          <span className={cn('text-xs font-semibold tabular-nums shrink-0', isIncome ? 'text-positive' : 'text-destructive')}>
                            {isIncome ? '+' : '-'}{formatGBP(Math.abs(row.transaction.amount))}
                          </span>
                          {!row.duplicate && <Check className="h-3.5 w-3.5 shrink-0 text-positive" aria-label="Ready to import" />}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              <p className="text-xs text-muted-foreground">
                {parsedRows} row{parsedRows === 1 ? '' : 's'} parsed{selectedAccountId ? ` · ${selectedRows.length} selected` : ''}. Re-importing keeps existing rows and decisions.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="pt-3">
          <Button variant="outline" type="button" onClick={() => changeOpen(false)}>Cancel</Button>
          <Button type="button" disabled={!selectedAccountId || selectedRows.length === 0 || isReading} onClick={handleImport}>
            <Upload className="h-3.5 w-3.5" /> Import {selectedRows.length || ''} row{selectedRows.length === 1 ? '' : 's'}
          </Button>
        </DialogFooter>
      </PillCardContent>
    </Dialog>
  );
}
