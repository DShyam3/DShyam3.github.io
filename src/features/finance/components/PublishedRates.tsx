import { InfoTip } from '@/components/ui/info-tip';
/**
 * The Student Loans Company's published interest parameters, as stored rows.
 *
 * SLC sets RPI each September and has changed the Plan 2 cap several times a
 * year when market rates moved; the Plan 2 thresholds move each April. Each
 * change is a row from the date it applies, like a tax rate set, so the yearly
 * update is adding a row here rather than changing code. The section says
 * when no row covers today, which is the prompt to add one.
 */

import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Plus, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../FinanceDataContext';
import { QUIET } from '../next/loan/bits';

const GOV_UK = 'https://www.gov.uk/repaying-your-student-loan/what-you-pay';

const optional = (s: string): number | null => {
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : null;
};

export function PublishedRates() {
  const id = useId();
  const { studentLoanRates, saveStudentLoanRate, deleteStudentLoanRate } = useFinanceData();
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const [from, setFrom] = useState('');
  const [rpi, setRpi] = useState('');
  const [cap, setCap] = useState('');
  const [lower, setLower] = useState('');
  const [upper, setUpper] = useState('');
  const [bank, setBank] = useState('');
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  // The form goes away under the finger; the button that opened it takes the focus back.
  const addRef = useRef<HTMLButtonElement>(null);
  const close = () => { flushSync(() => setAdding(false)); addRef.current?.focus(); };

  const rows = [...studentLoanRates].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rpiValue = optional(rpi);
    if (!from || rpiValue === null) return;
    setSaving(true);
    try {
      await saveStudentLoanRate({
        effectiveFrom: from,
        rpi: rpiValue,
        rateCap: optional(cap),
        plan2LowerThreshold: optional(lower),
        plan2UpperThreshold: optional(upper),
        bankRate: optional(bank),
        source: GOV_UK,
      });
      setFrom(''); setRpi(''); setCap(''); setLower(''); setUpper(''); setBank('');
      close();
    } finally {
      setSaving(false);
    }
  };

  const field = (key: string, label: string, value: string, set: (v: string) => void, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={`${id}-${key}`} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={`${id}-${key}`} inputMode="decimal" value={value} onChange={e => set(e.target.value)} className="tabular-nums" {...props} />
    </div>
  );

  return (
    <section aria-label="Published rates" className="space-y-4">
      <div className="flex min-w-0 items-center gap-2">
        <h4 className="text-sm font-semibold">Published rates</h4>
        <InfoTip title="Published rates">
          <p>One row per change, from the date it applies. Each lasts a year unless a later row replaces it.</p>
          <p>Figures are on <a href={GOV_UK} target="_blank" rel="noreferrer" className="underline underline-offset-4">gov.uk</a>.</p>
        </InfoTip>
      </div>

      {rows.length ? (
        <ul className="m-0 list-none divide-y divide-border p-0 text-sm">
          {rows.map(r => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <b className="block">From {formatDayMonth(r.effectiveFrom, { withYear: true })}</b>
                <span className="block text-xs text-muted-foreground">
                  RPI {r.rpi}% · {r.rateCap === null ? 'no cap' : `cap ${r.rateCap}%`}{r.bankRate === null ? '' : ` · Bank Rate ${r.bankRate}%`}
                </span>
                {(r.plan2LowerThreshold != null || r.plan2UpperThreshold !== null) && (
                  <span className="block text-xs text-muted-foreground">
                    Plan 2{r.plan2LowerThreshold == null ? '' : ` · paid over ${formatWholeGBP(r.plan2LowerThreshold)}`}{r.plan2UpperThreshold === null ? '' : ` · full rate from ${formatWholeGBP(r.plan2UpperThreshold)}`}
                  </span>
                )}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Delete the rates from ${formatDayMonth(r.effectiveFrom, { withYear: true })}`}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => askDelete({
                  title: 'Delete these rates?',
                  description: 'Months they covered fall back to what is under Assumed.',
                  confirmLabel: 'Delete',
                  onConfirm: () => deleteStudentLoanRate(r.id),
                })}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">None stored, so every month uses what is under Assumed.</p>
      )}

      {adding ? (
        <form onSubmit={submit} className="grid grid-cols-1 gap-4 rounded-xl bg-card p-4 [@container(min-width:20rem)]:grid-cols-2 [&>*]:min-w-0">
          {field('from', 'From', from, setFrom, { type: 'date', inputMode: undefined, required: true, autoFocus: true })}
          {field('rpi', 'RPI (%)', rpi, setRpi, { required: true })}
          {field('cap', 'Cap (%)', cap, setCap, { placeholder: 'None' })}
          {field('lower', 'Plan 2 threshold (£)', lower, setLower)}
          {field('upper', 'Plan 2 full rate from (£)', upper, setUpper)}
          {field('bank', 'Bank Rate (%)', bank, setBank)}
          <div className="col-span-full flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
            <Button type="submit" disabled={saving}>Add rates</Button>
          </div>
        </form>
      ) : (
        <button ref={addRef} type="button" onClick={() => setAdding(true)} className={cn(QUIET, 'gap-2')}>
          <Plus className="h-4 w-4" aria-hidden />Add rates
        </button>
      )}
      {deleteDialog}
    </section>
  );
}
