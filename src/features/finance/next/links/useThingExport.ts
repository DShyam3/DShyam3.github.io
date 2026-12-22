import { useMemo } from 'react';
import { useToast } from '@/hooks/use-toast';
import { csvOf, tsvOf } from '@/lib/csv';
import { saveFile } from '@/lib/download';
import { toISODate } from '@/lib/finance/dates';
import { useFinanceData } from '../../FinanceDataContext';
import { paymentRows } from '../spending/activity-model';
import { billRows, contributionRows, payslipRows, type Rows } from './export-model';
import { useThings } from './context';
import { splitKey, type ThingKey, type ThingView } from './things';

/** Saves rows as a file, or copies them ready to paste into a sheet. */
export function useSaveRows() {
  const { toast } = useToast();
  return {
    save: (rows: Rows, name: string) => saveFile(
      // The mark at the front is what makes Excel read a £ or an é correctly.
      new Blob(['\ufeff', csvOf(rows)], { type: 'text/csv;charset=utf-8' }),
      `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'finance'}-${toISODate(new Date())}.csv`,
    ),
    copy: async (rows: Rows) => {
      try {
        await navigator.clipboard.writeText(tsvOf(rows));
        const count = rows.length - 1;
        toast({ title: 'Copied', description: `${count.toLocaleString('en-GB')} ${count === 1 ? 'row' : 'rows'}, ready to paste into a sheet.` });
      } catch {
        toast({ title: 'Not copied', description: 'The browser did not allow it. Save it as a file instead.', variant: 'destructive' });
      }
    },
  };
}

/** The rows behind one card: its payments, or what a payslip, a goal or the bill list is made of. Null when there is nothing to take. */
export function useThingExport(thing: ThingKey, view: ThingView) {
  const { paymentSplits, bankAccounts, goals, payslips, recurrings } = useFinanceData();
  const { links } = useThings();
  const { save, copy } = useSaveRows();
  const { kind, id } = splitKey(thing)!;
  const rows = useMemo((): Rows | null => {
    if (kind === 'payment') return null;
    if (kind === 'payslip') return payslipRows(payslips.filter(p => p.id === id));
    if (kind === 'bills') return billRows(recurrings, bankAccounts);
    if (kind === 'goal') {
      const goal = goals.find(g => g.id === id);
      return goal?.contributions.length ? contributionRows(goal) : null;
    }
    // Each at what it counts for here, so the rows add up to the figure on the card.
    const payments = view.payments.flatMap(key => {
      const payment = links().payment(key);
      return payment ? [{ ...payment, amount: view.counted?.get(key) ?? payment.amount }] : [];
    });
    return payments.length ? paymentRows(payments, paymentSplits, bankAccounts, goals) : null;
  }, [kind, id, view, links, payslips, recurrings, bankAccounts, goals, paymentSplits]);
  return { rows, save: () => { if (rows) save(rows, view.name); }, copy: async () => { if (rows) await copy(rows); } };
}
