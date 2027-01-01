import { useMemo, useState } from 'react';
import { Copy, Download } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { toISODate } from '@/lib/finance/dates';
import { useFinanceData } from '../../FinanceDataContext';
import { EXPORTS, exportPeriods, exportRows, type ExportKey } from '../links/export-model';
import { useSaveRows } from '../links/useThingExport';
import { Seg } from '../ui';

/** Any list in Finance, for any stretch of time, as a file or ready to paste. */
export function ExportCard({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <PillCardContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Export</SheetTitle>
          <SheetDescription className="sr-only">Pick a list and a period, then save it as a spreadsheet file or copy it.</SheetDescription>
        </SheetHeader>
        <ExportBody />
      </PillCardContent>
    </Sheet>
  );
}

function ExportBody() {
  const { mockTransactions, paymentSplits, bankAccounts, goals, recurrings, debts, payslips, netWorthHistory } = useFinanceData();
  const { save, copy } = useSaveRows();
  const periods = useMemo(() => exportPeriods(toISODate(new Date())), []);
  const [what, setWhat] = useState<ExportKey>('payments');
  const [when, setWhen] = useState('month');
  const chosen = EXPORTS.find(e => e.key === what)!;
  const period = periods.find(p => p.key === when)!;
  const rows = useMemo(
    () => exportRows(what, chosen.dated ? period : { from: null, to: null }, {
      payments: mockTransactions, splits: paymentSplits, accounts: bankAccounts, goals, bills: recurrings, debts, payslips, worth: netWorthHistory,
    }),
    [what, chosen, period, mockTransactions, paymentSplits, bankAccounts, goals, recurrings, debts, payslips, netWorthHistory],
  );
  const count = rows.length - 1;

  return (
    <>
      <div role="group" aria-label="What" className="-mx-1 flex flex-wrap gap-1">
        {EXPORTS.map(e => <Seg key={e.key} on={e.key === what} onClick={() => setWhat(e.key)}>{e.label}</Seg>)}
      </div>
      {chosen.dated && (
        <div role="group" aria-label="When" className="-mx-1 flex flex-wrap gap-1 border-t border-border pt-4">
          {periods.map(p => <Seg key={p.key} on={p.key === when} onClick={() => setWhen(p.key)}>{p.label}</Seg>)}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl bg-well p-4">
        <p aria-live="polite" className="text-sm">
          <b className="block text-xl font-medium tabular-nums">{count.toLocaleString('en-GB')} {count === 1 ? 'row' : 'rows'}</b>
        </p>
        <span className="flex gap-2">
          <Button variant="outline" disabled={count === 0} onClick={() => { void copy(rows); }}><Copy aria-hidden="true" />Copy</Button>
          <Button disabled={count === 0} onClick={() => save(rows, chosen.dated ? `${chosen.label} ${period.label}` : chosen.label)}><Download aria-hidden="true" />Save</Button>
        </span>
      </div>
    </>
  );
}
