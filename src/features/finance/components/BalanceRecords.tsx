/**
 * Verified balances for a debt, and the form that adds one, in place.
 *
 * This used to be a separate reconcile dialog with two dates, a drift panel
 * and its own history list. Recording a balance is one figure and the date it
 * was true on, so it sits inline under the balances it adds to.
 *
 * `expectedOn` lets the caller say what the model thought the balance would
 * be on a date, so a new figure can be read against it before it is saved.
 * The comparison is the caller's arithmetic; this only shows it.
 */

import { useId, useState } from 'react';
import { Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import type { Debt, DebtObservation } from '@/features/finance/finance-types';
import { formatGBP, priceOf } from '@/features/finance/utils/calculations';
import { toISODate } from '@/lib/finance';
import { formatDayMonth } from '@/lib/format-date';
import { useFinanceData } from '../FinanceDataContext';

const SOURCE_LABEL: Record<DebtObservation['source'], string> = {
  provider: 'Online',
  statement: 'Statement',
  manual: 'Other',
};

export function BalanceRecords({
  debt,
  expectedOn,
  explain,
  hint,
}: {
  debt: Debt;
  /** What the model expected on a date, if it can say. */
  expectedOn?: (date: string) => number | undefined;
  /** A line of reading for a figure typed but not yet saved, e.g. the rate it implies. */
  explain?: (date: string, balance: number) => string | undefined;
  /** One line under the form, e.g. where to find the figure. */
  hint?: string;
}) {
  const id = useId();
  const { addDebtObservation, deleteDebtObservation } = useFinanceData();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const today = toISODate(new Date());

  const [balance, setBalance] = useState('');
  const [asOf, setAsOf] = useState(today);
  const [source, setSource] = useState<DebtObservation['source']>('provider');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const records = [...(debt.observations ?? [])].sort((a, b) =>
    (b.statementDate || b.observedOn).localeCompare(a.statementDate || a.observedOn));

  const typed = priceOf(balance);
  const entered = typed ?? undefined;
  const wrong = typed === undefined;
  const expected = entered !== undefined && asOf ? expectedOn?.(asOf) : undefined;
  const gap = entered !== undefined && expected !== undefined ? entered - expected : undefined;
  const explained = entered !== undefined && asOf ? explain?.(asOf, entered) : undefined;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (entered === undefined || !asOf) return;
    setSaving(true);
    try {
      const saved = await addDebtObservation({
        debtId: debt.id,
        balance: entered,
        // Checked today, true as of the date the lender shows.
        observedOn: today,
        statementDate: asOf,
        source,
        note: note.trim() || undefined,
      });
      if (!saved) return;
      setBalance('');
      setNote('');
      setAsOf(today);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="Verified balances" className="space-y-4">
      <h4 className="text-sm font-semibold">Verified balances</h4>

      {records.length ? (
        <ul className="divide-y divide-border text-sm">
          {records.map(r => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block">{formatDayMonth(r.statementDate || r.observedOn, { withYear: true })}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {SOURCE_LABEL[r.source]}{r.note ? ` · ${r.note}` : ''}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <span className="tabular-nums">{formatGBP(r.balance)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete the ${formatGBP(r.balance)} balance from ${formatDayMonth(r.statementDate || r.observedOn, { withYear: true })}`}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => askDelete({
                    title: 'Delete this balance?',
                    description: 'Projections will start from the next most recent balance instead.',
                    confirmLabel: 'Delete',
                    onConfirm: () => deleteDebtObservation(r.id, debt.id),
                  })}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">None yet. Add the balance your lender shows.</p>
      )}

      {/* Two boxes a row by the room it has: this form also stands in half a page. */}
      <div className="[container-type:inline-size]">
        <form onSubmit={submit} className="grid grid-cols-1 gap-4 rounded-2xl bg-muted/40 p-4 [@container(min-width:20rem)]:grid-cols-2 [&>*]:min-w-0">
          <div className="space-y-2">
            <Label htmlFor={`${id}-balance`} className="text-xs text-muted-foreground">Balance (£)</Label>
            <Input id={`${id}-balance`} inputMode="decimal" required value={balance} onChange={e => setBalance(e.target.value)} aria-invalid={wrong} aria-describedby={wrong ? `${id}-wrong` : undefined} className="tabular-nums" />
            {wrong && <p id={`${id}-wrong`} role="alert" className="text-xs text-destructive">Type the balance as a number, such as 12,500.50.</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-asof`} className="text-xs text-muted-foreground">As of</Label>
            <Input id={`${id}-asof`} type="date" required max={today} value={asOf} onChange={e => setAsOf(e.target.value)}  />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-source`} className="text-xs text-muted-foreground">From</Label>
            <Select value={source} onValueChange={v => setSource(v as DebtObservation['source'])}>
              <SelectTrigger id={`${id}-source`} className="[@media(pointer:coarse)]:min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(SOURCE_LABEL) as DebtObservation['source'][]).map(s => (
                  <SelectItem key={s} value={s}>{SOURCE_LABEL[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-note`} className="text-xs text-muted-foreground">Note</Label>
            <Input id={`${id}-note`} value={note} onChange={e => setNote(e.target.value)}  />
          </div>
          {gap !== undefined && expected !== undefined && (
            <p className="col-span-full text-xs text-muted-foreground" aria-live="polite">
              Expected about <span className="tabular-nums text-foreground">{formatGBP(expected)}</span> on that date
              {Math.abs(gap) < 1
                ? ', so this matches.'
                : <>, so this is <span className="tabular-nums text-foreground">{formatGBP(Math.abs(gap))}</span> {gap > 0 ? 'higher' : 'lower'}.</>}
            </p>
          )}
          {explained && (
            <p className="col-span-full text-xs text-muted-foreground" aria-live="polite">{explained}</p>
          )}
          <div className="col-span-full flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="text-xs text-muted-foreground">{hint}</p>
            <Button type="submit" disabled={saving}>Record balance</Button>
          </div>
        </form>
      </div>
      {deleteDialog}
    </section>
  );
}
