import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';
import { beginSave } from '@/lib/load-metrics';
import { useFinanceData } from '../FinanceDataContext';
import { BOX, Field } from '../next/form';
import { TEXT_LINK } from '../next/plan/bits';
import { asTyped } from '../next/spending/budgets-model';
import { poundsOf } from '../utils/calculations';

/** Puts the ISA figure right by hand. `since` is the day of the figure in use, or null while it is counted. */
export function IsaPaidIn({ used, since }: { used: number; since: string | null }) {
  const { settings, setSettings, saveDataToSupabase } = useFinanceData();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [refused, setRefused] = useState(false);
  const [saving, setSaving] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  const save = async (amount: number | null) => {
    if (saving) return;
    const confirmed = beginSave('Finance');
    const updated = { ...settings, isaPaidIn: amount, isaPaidInOn: amount === null ? null : toISODate(new Date()) };
    setSaving(true);
    // Resolves false on failure, after the data layer's own error toast; it never rejects.
    const ok = await saveDataToSupabase('settings', updated);
    setSaving(false);
    if (!ok) return;
    confirmed();
    setSettings(current => ({ ...current, isaPaidIn: updated.isaPaidIn, isaPaidInOn: updated.isaPaidInOn }));
    toast({ title: amount === null ? 'ISA counted from payments' : 'ISA figure saved' });
    setOpen(false);
    opener.current?.focus();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = poundsOf(text);
    if (amount === null) setRefused(true);
    else void save(amount);
  };

  return (
    <div className="text-xs text-muted-foreground">
      <button
        ref={opener} type="button" aria-expanded={open} className={TEXT_LINK}
        onClick={() => { setText(asTyped(used)); setRefused(false); setOpen(!open); }}
      >
        {since ? `ISA from your figure on ${formatDayMonth(since)}` : 'ISA figure not right?'}
      </button>
      {open && (
        <form onSubmit={submit} className="flex flex-col gap-2 pb-2">
          <Field label="Paid into all your ISAs since 6 April">
            <Input
              autoFocus inputMode="decimal" autoComplete="off" value={text} aria-invalid={refused} aria-describedby="isa-paid-in-note"
              onFocus={e => e.target.select()} onChange={e => { setText(e.target.value); setRefused(false); }} className={BOX}
            />
          </Field>
          <p id="isa-paid-in-note" role={refused ? 'alert' : undefined} className={refused ? 'text-destructive' : undefined}>
            {refused ? 'Type an amount, such as 4,000.' : 'Payments after today are added to it.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11" aria-disabled={saving}>Save</Button>
            {since && <Button type="button" variant="outline" className="h-11" aria-disabled={saving} onClick={() => void save(null)}>Count it from payments</Button>}
          </div>
        </form>
      )}
    </div>
  );
}
