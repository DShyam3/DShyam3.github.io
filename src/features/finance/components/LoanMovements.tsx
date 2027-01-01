/**
 * Money that moved on a student loan outside payroll: refunds SLC paid back to
 * you, and payments you made yourself.
 *
 * A refund is easy to misread. It is money returned to you, so it goes back
 * onto the balance -- the loan is larger after one, not smaller. Recording it
 * lets the projection and the balance check account for it rather than
 * leaving an unexplained gap.
 *
 * Stored in the debt's `draws` list with a `kind`, so no schema change was
 * needed; `isBorrowing` keeps them out of borrowing totals and course dates.
 */

import { InfoTip } from '@/components/ui/info-tip';
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Plus, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import type { Debt, DebtDraw } from '@/features/finance/finance-types';
import { formatGBP, priceOf } from '@/features/finance/utils/calculations';
import { toISODate } from '@/lib/finance';
import { formatDayMonth } from '@/lib/format-date';
import { isBorrowing } from '@/lib/finance/student-loan';
import { cn } from '@/lib/utils';
import { QUIET } from '../next/loan/bits';
import { useDebtMutations } from '../useDebtMutations';

type Movement = 'refund' | 'payment';

const KIND_LABEL: Record<Movement, string> = {
  refund: 'Refund to you',
  payment: 'Payment you made',
};

export function LoanMovements({ loan }: { loan: Debt }) {
  const id = useId();
  const { toast } = useToast();
  const { saveDebt } = useDebtMutations();
  const today = toISODate(new Date());

  const [kind, setKind] = useState<Movement>('refund');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState(false);
  // The form goes away under the finger; the button that opened it takes the focus back.
  const addRef = useRef<HTMLButtonElement>(null);
  const close = () => { flushSync(() => setAdding(false)); addRef.current?.focus(); };

  const draws = loan.draws ?? [];
  const movements = draws.filter(d => !isBorrowing(d)).sort((a, b) => b.date.localeCompare(a.date));

  const save = (next: DebtDraw[]) => saveDebt({ ...loan, draws: next });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const value = priceOf(amount);
    if (!value || !date) {
      toast({ title: 'Needs an amount and a date', description: 'Type the amount as a number, such as 1,250.50.', variant: 'destructive' });
      return;
    }
    void save([...draws, { id: `dw_${Date.now()}`, date, amount: value, kind, label: KIND_LABEL[kind] }]);
    setAmount('');
    close();
  };

  return (
    <section aria-label="Refunds and payments" className="space-y-4">
      <div className="flex min-w-0 items-center gap-2">
        <h4 className="text-sm font-semibold">Refunds and payments</h4>
        <InfoTip title="Refunds and payments">
          <p>Payroll deductions come from your payslips; don’t add them here.</p>
        </InfoTip>
      </div>
      {movements.length ? (
        <ul className="divide-y divide-border text-sm">
          {movements.map(m => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block">{formatDayMonth(m.date, { withYear: true })}</span>
                <span className="block text-xs text-muted-foreground">
                  {m.kind === 'refund' ? 'Refund to you, back on the loan' : 'Payment you made'}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <span className="tabular-nums">{m.kind === 'refund' ? '+' : '−'}{formatGBP(m.amount)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove the ${formatGBP(m.amount)} ${m.kind} from ${formatDayMonth(m.date, { withYear: true })}`}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => void save(draws.filter(d => d.id !== m.id))}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">None recorded.</p>
      )}

      {adding ? (
        <form onSubmit={add} className="grid grid-cols-1 gap-4 rounded-xl bg-card p-4 [@container(min-width:20rem)]:grid-cols-2 [&>*]:min-w-0">
          <div className="col-span-full space-y-2">
            <Label htmlFor={`${id}-kind`} className="text-xs text-muted-foreground">What happened</Label>
            <Select value={kind} onValueChange={v => setKind(v as Movement)}>
              <SelectTrigger id={`${id}-kind`} autoFocus className="[@media(pointer:coarse)]:!min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(KIND_LABEL) as Movement[]).map(k => <SelectItem key={k} value={k}>{KIND_LABEL[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-amount`} className="text-xs text-muted-foreground">Amount (£)</Label>
            <Input id={`${id}-amount`} inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} className="tabular-nums" />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-date`} className="text-xs text-muted-foreground">Date</Label>
            <Input id={`${id}-date`} type="date" required max={today} value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="col-span-full flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
            <Button type="submit">Add</Button>
          </div>
        </form>
      ) : (
        <button ref={addRef} type="button" onClick={() => setAdding(true)} className={cn(QUIET, 'gap-2')}>
          <Plus className="h-4 w-4" aria-hidden />Add one
        </button>
      )}
    </section>
  );
}
