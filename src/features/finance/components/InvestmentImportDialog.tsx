/**
 * Review-only import for broker/exchange CSV exports.
 *
 * The selected file is read with File.text() and is discarded on close. It is
 * never uploaded; only the user-confirmed current holdings use the normal
 * authenticated save path.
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
import type { BankAccount } from '@/features/finance/finance-types';
import {
  investmentActivityId,
  parseInvestmentCsv,
  planInvestmentImport,
  tradedAsset,
  type HoldingChange,
  type ImportedInvestmentActivity,
  type InvestmentImportProvider,
  type InvestmentImportResult,
} from '@/lib/finance';

import { useFinanceData } from '../FinanceDataContext';
import { Choices } from '../next/form';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const CHOOSE_ACCOUNT = '__choose_investment_account__';

interface InvestmentImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Already chosen, and whose export it is. */
  file?: File;
  fileProvider?: InvestmentImportProvider;
  bankAccounts: BankAccount[];
  formatGBP: (value: number) => string;
  onImport: (
    changes: HoldingChange[],
    activities: ImportedInvestmentActivity[],
    accountId: string,
    provider: InvestmentImportProvider,
  ) => Promise<boolean> | boolean;
}

interface Planned { change: HoldingChange; shown: NonNullable<HoldingChange['after']>; key: string }

export function InvestmentImportDialog({
  open,
  onOpenChange,
  file,
  fileProvider = 'trading212',
  bankAccounts,
  formatGBP,
  onImport,
}: InvestmentImportDialogProps) {
  const [provider, setProvider] = useState<InvestmentImportProvider>(fileProvider);
  const [accountId, setAccountId] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [parsed, setParsed] = useState<InvestmentImportResult | null>(null);
  const { investmentHoldings, investmentActivities } = useFinanceData();
  /** Positions left out, by what they are. */
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  /** Whether the file already has what is held in it, where only the owner can say. */
  const [includes, setIncludes] = useState<'' | 'new' | 'all'>('');
  /** What was asked to be saved. Trying again saves the same figures, never the file's trades on top of a half-saved import. */
  const [sent, setSent] = useState<Planned[] | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);

  const investmentAccounts = useMemo(
    () => bankAccounts.filter(account => account.type === 'investment'),
    [bankAccounts],
  );

  const replan = () => { setUnticked(new Set()); setIncludes(''); setSent(null); };

  const reset = () => {
    setProvider('trading212');
    setAccountId('');
    setSourceText('');
    setParsed(null);
    replan();
    setIsReading(false);
    setIsImporting(false);
    setReadError(null);
  };

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && !isImporting) reset();
    onOpenChange(nextOpen);
  };

  const parseCurrentFile = (nextProvider: InvestmentImportProvider, text: string) => {
    setParsed(parseInvestmentCsv(nextProvider, text));
    replan();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReadError(null);
    setParsed(null);
    replan();
    if (file.size > MAX_FILE_BYTES) {
      setSourceText('');
      setReadError('Choose a CSV smaller than 5 MB.');
      return;
    }
    setIsReading(true);
    try {
      const text = await file.text();
      // This import accepts text CSV only. A binary spreadsheet is not parsed
      // as text and can never be mistaken for a position ledger.
      if (text.includes('\u0000')) throw new Error('not text');
      setSourceText(text);
      parseCurrentFile(provider, text);
    } catch {
      setSourceText('');
      setReadError('This CSV could not be read safely in the browser.');
    } finally {
      setIsReading(false);
    }
  };

  // Files handed over by the Add button, which mounts this afresh for each.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void handleFile(file); }, []);

  // Before an account is chosen there is nothing to add to, so this is the file alone.
  const planned = useMemo<Planned[]>(() => (parsed ? planInvestmentImport({
    holdings: investmentHoldings,
    saved: investmentActivities,
    imported: parsed.holdings,
    trades: parsed.activities,
    tradeId: trade => investmentActivityId(provider, accountId, trade),
    accountId,
    includesHeld: includes === 'all',
  }).map((change, index) => {
    const shown = change.after ?? change.before!;
    return { change, shown, key: `${shown.ticker ?? shown.name}:${shown.category}:${index}` };
  }) : []), [parsed, investmentHoldings, investmentActivities, provider, accountId, includes]);
  const changes = sent ?? planned;
  const asks = changes.some(({ change }) => change.unsure);
  // A trade with no readable day cannot be put in order or known again, so the quantities would be wrong.
  const unread = parsed?.mode === 'activity' ? parsed.processedRows - parsed.activities.length : 0;
  const chosen = changes.filter(({ key }) => !unticked.has(key)).map(({ change }) => change);
  // History is a separate, additive ledger. Keep completed positions too: a
  // closed asset has no current holding row to select, but its buys and sells
  // are still useful history and must not disappear from a full export.
  // A position left out leaves its trades out too, or the next file would apply them.
  const leftOut = new Set(changes.filter(({ key }) => unticked.has(key)).map(({ change }) => change.asset));
  const selectedActivities = (parsed?.activities ?? []).filter(trade => !leftOut.has(tradedAsset(trade)));
  const unresolvedPriceCount = chosen.filter(({ after }) => after && (after.currentPriceKnown === false || after.costBasisKnown === false)).length;
  const issuePreview = parsed?.issues.slice(0, 4) ?? [];
  const canImport = Boolean(accountId && (chosen.length > 0 || selectedActivities.length > 0) && unread === 0 && (!asks || includes) && !isImporting);

  const handleImport = async () => {
    if (!canImport) return;
    setIsImporting(true);
    setSent(changes);
    try {
      const saved = await onImport(chosen, selectedActivities, accountId, provider);
      if (saved) changeOpen(false);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!isImporting) changeOpen(next); }}>
      <PillCardContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-primary" /> Import investment CSV
          </DialogTitle>
          <DialogDescription>
            Parsed in this browser. Only confirmed rows are saved.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="investment-import-provider" className="text-xs">CSV provider</Label>
              <Select value={provider} onValueChange={(value: InvestmentImportProvider) => {
                setProvider(value);
                if (sourceText) parseCurrentFile(value, sourceText);
              }}>
                <SelectTrigger id="investment-import-provider" className="border-primary/20"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="trading212" className="text-xs">Trading 212 · activity or holdings</SelectItem>
                  <SelectItem value="kraken" className="text-xs">Kraken · Trades or Balances</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="investment-import-account" className="text-xs">Import into</Label>
              <Select value={accountId || CHOOSE_ACCOUNT} onValueChange={value => { setAccountId(value === CHOOSE_ACCOUNT ? '' : value); replan(); }}>
                <SelectTrigger id="investment-import-account" className="border-primary/20"><SelectValue placeholder="Choose broker or exchange" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={CHOOSE_ACCOUNT} className="text-xs">Choose an investment account</SelectItem>
                  {investmentAccounts.map(account => (
                    <SelectItem key={account.id} value={account.id} className="text-xs">
                      {account.name}{account.issuer ? ` · ${account.issuer}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {investmentAccounts.length === 0 && (
            <div className="flex gap-2 rounded-xl bg-chart-4/10 px-3 py-2 text-xs text-foreground">
              <span className="flex h-4 shrink-0 items-center"><AlertTriangle className="h-3.5 w-3.5 text-chart-4" /></span>
              <span>Add Trading 212 or Kraken as an <strong>Investment</strong> account in Accounts first, then import its positions here.</span>
            </div>
          )}

          {file ? (
            <p className="flex items-center gap-2 text-sm"><FileUp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate">{file.name}</span></p>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="investment-import-file" className="text-xs">Export file</Label>
              <Input
                id="investment-import-file"
                type="file"
                accept=".csv,text/csv,text/plain"
                disabled={isReading || isImporting}
                onChange={event => void handleFile(event.target.files?.[0])}
                className="border-primary/20 file:mr-2 file:text-xs"
              />
              <p className="text-xs text-muted-foreground">
                Trading 212 export or Kraken Trades/Balances CSV.
              </p>
            </div>
          )}

          {isReading && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading CSV locally…</p>}
          {readError && <p className="text-xs text-destructive">{readError}</p>}

          {parsed && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  {parsed.mode === 'activity' ? 'Activity export' : parsed.mode === 'snapshot' ? 'Holdings snapshot' : 'Unrecognised file'} · {changes.length} position{changes.length === 1 ? '' : 's'} to change
                </span>
                {changes.length > 0 && (
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setUnticked(new Set())} className="h-7 px-2 text-xs">Select all</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setUnticked(new Set(changes.map(({ key }) => key)))} className="h-7 px-2 text-xs">Clear</Button>
                  </div>
                )}
              </div>

              {parsed.mode === 'activity' && (
                <div className="flex gap-2 rounded-xl bg-well px-3 py-2 text-xs text-foreground">
                  <span className="flex h-4 shrink-0 items-center"><AlertTriangle className="h-3.5 w-3.5 text-primary" /></span>
                  <span>Import full history for a true cost basis. Prices stay unknown until reviewed.</span>
                </div>
              )}

              {issuePreview.length > 0 && (
                <div className="rounded-xl bg-chart-4/10 px-3 py-2 text-xs text-foreground">
                  <p className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle className="h-3.5 w-3.5 text-chart-4" /> Import notes</p>
                  <ul className="space-y-1 text-muted-foreground">
                    {issuePreview.map((issue, index) => <li key={`${issue.sourceRow ?? 'summary'}-${index}`}>{issue.sourceRow ? `Row ${issue.sourceRow}: ` : ''}{issue.message}</li>)}
                    {parsed.issues.length > issuePreview.length && <li>…and {parsed.issues.length - issuePreview.length} more note{parsed.issues.length - issuePreview.length === 1 ? '' : 's'}.</li>}
                  </ul>
                </div>
              )}

              {unread > 0 && (
                <p role="alert" className="text-xs text-destructive">{unread} trade{unread === 1 ? ' has' : 's have'} a date that cannot be read, so nothing is imported. Use the file as the broker made it, not one saved again from a spreadsheet.</p>
              )}

              {accountId && asks && unread === 0 && (
                <div className="space-y-2">
                  <p className="text-sm">Some of what you hold here did not come from a file. Which trades are in this one?</p>
                  <Choices<'' | 'new' | 'all'>
                    label="Which trades are in this file" value={includes}
                    options={[['new', 'Only ones made since'], ['all', 'All of them, ever']]}
                    onChange={value => { setIncludes(value); setSent(null); }}
                  />
                </div>
              )}

              {changes.length > 0 && (
                // overflow-y-hidden: a row checkbox's touch target can reach
                // past the last row, which would make this a vertical scroller.
                <div className="overflow-x-auto overflow-y-hidden">
                  <table className="w-full min-w-[650px] text-left text-xs">
                    <thead className="border-b border-border bg-muted/15 text-muted-foreground">
                      <tr>
                        <th className="w-10 px-3 py-2" aria-label="Include position" />
                        <th className="px-3 py-2 font-semibold">Position</th>
                        <th className="px-3 py-2 text-right font-semibold">Quantity</th>
                        <th className="px-3 py-2 text-right font-semibold">Cost / unit</th>
                        <th className="px-3 py-2 text-right font-semibold">Current / unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {changes.slice(0, 30).map(({ change: { before, after, short, unsure }, shown, key }) => {
                        const quantity = short ? 'Left as it is' : asks && !includes && unsure ? 'Answer above' : after ? after.shares : 'All sold';
                        return (
                          <tr key={key} className="hover:bg-muted/60">
                            <td className="px-3 py-2"><Checkbox aria-label={`Import ${shown.name}`} checked={!unticked.has(key)} onCheckedChange={checked => setUnticked(current => { const next = new Set(current); if (checked === true) next.delete(key); else next.add(key); return next; })} /></td>
                            <td className="px-3 py-2 text-foreground"><span className="font-semibold">{shown.name}</span>{shown.ticker && <span className="ml-2 text-muted-foreground">{shown.ticker}</span>}<span className="block tabular-nums sm:hidden">{before && `${before.shares} now, then `}{quantity}</span></td>
                            <td className="px-3 py-2 text-right tabular-nums text-foreground">{quantity}{before && <span className="block text-muted-foreground">{before.shares} now</span>}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{!after ? '–' : after.costBasisKnown !== false ? formatGBP(after.avgPrice) : <span className="text-chart-4">Review</span>}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{!after ? '–' : after.currentPriceKnown !== false ? formatGBP(after.currentPrice) : <span className="text-chart-4">No quote</span>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {changes.length > 30 && <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">Showing the first 30 positions; all {chosen.length} selected positions will be imported.</p>}
                </div>
              )}

              {unresolvedPriceCount > 0 && (
                <p className="text-xs text-muted-foreground">{unresolvedPriceCount} selected position{unresolvedPriceCount === 1 ? '' : 's'} has an unknown price, shown as “needs review”.</p>
              )}
              {selectedActivities.length > 0 && <p className="text-xs text-muted-foreground">All {selectedActivities.length} valid buy/sell row{selectedActivities.length === 1 ? '' : 's'} in this file are kept in activity history.</p>}
              {chosen.length > 0 && <p className="text-xs text-muted-foreground">{parsed.mode === 'activity' ? 'New trades are added to what the account already holds. Check each quantity before you import.' : 'Matching positions are updated.'} Others stay untouched.</p>}
            </div>
          )}
        </div>

        <DialogFooter className="pt-2">
          <Button type="button" variant="ghost" onClick={() => changeOpen(false)} disabled={isImporting} className="text-xs">Cancel</Button>
          <Button type="button" onClick={() => void handleImport()} disabled={!canImport}>
            {isImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {isImporting ? 'Saving…' : `Import ${chosen.length ? `${chosen.length} position${chosen.length === 1 ? '' : 's'}` : ''}${chosen.length && selectedActivities.length ? ' + ' : ''}${selectedActivities.length ? `${selectedActivities.length} activity row${selectedActivities.length === 1 ? '' : 's'}` : ''}`}
          </Button>
        </DialogFooter>
      </PillCardContent>
    </Dialog>
  );
}
