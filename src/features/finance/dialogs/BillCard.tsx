import { useId, type FormEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { BankAccount, BudgetCategory, RecurringBill, RecurringTemplate } from '@/features/finance/finance-types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { resolveBudgetItemLink } from '@/features/finance/save-safety';
import { toISODate } from '@/lib/finance/dates';
import { detectionKeys, HOW_OFTEN, type BankName } from '@/lib/finance/recurring-detection';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../components/MerchantAvatar';
import { SEG_BOX, SEG_OFF, SEG_ON } from '../next/ui';

/** A bill being added (no id yet) or changed. */
export type BillDraft = Omit<RecurringBill, 'id' | 'amount'> & { id?: string; amount: number | '' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NONE = 'none';

const field = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';
const box = 'min-h-11 text-foreground';

function Pick({ label, value, none, options, onChange, children }: {
  label: string;
  value: string | undefined;
  /** What an empty choice reads as. */
  none?: string;
  options: readonly (readonly [value: string, label: string])[];
  onChange: (value: string) => void;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className={field}>
      <label htmlFor={id}>{label}</label>
      <Select value={value || NONE} onValueChange={next => onChange(next === NONE ? '' : next)}>
        <SelectTrigger id={id} className={box}><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          {none && <SelectItem value={NONE}>{none}</SelectItem>}
          {options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
      {children}
    </div>
  );
}

/**
 * Adds a bill, or changes one. It asks only what nobody else can say: the name,
 * the price, how often and what it is for. A bill found in the bank arrives
 * with its day, account and last payment already filled in, under More.
 */
export function BillCard({ draft, names, templates, budgetCategories, budgetItems, bankAccounts, busy, onChange, onNames, onSave, onClose }: {
  draft: BillDraft;
  /** Every bank name found for it. Shown to tick when there is more than one. */
  names: readonly BankName[];
  templates: readonly RecurringTemplate[];
  budgetCategories: BudgetCategory[];
  budgetItems: readonly { id: string; label: string }[];
  bankAccounts: readonly BankAccount[];
  busy: boolean;
  onChange: (draft: BillDraft) => void;
  onNames: (keys: string[]) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const adding = !draft.id;
  const found = !!draft.detectionKey;
  const ticked = detectionKeys(draft.detectionKey);
  const cards = bankAccounts.filter(account => account.type === 'credit' && !account.closedOn);
  const ready = draft.name.trim() !== '' && draft.amount !== '' && draft.amount > 0 && (draft.frequency === 'weekly' || (draft.dueDate >= 1 && draft.dueDate <= 31));
  const set = (change: Partial<BillDraft>) => onChange({ ...draft, ...change });

  const rename = (name: string) => {
    const template = adding && !found ? templates.find(known => known.name.toLowerCase() === name.trim().toLowerCase()) : undefined;
    set(template ? {
      name,
      category: template.category,
      frequency: template.frequency,
      amount: draft.amount === '' ? template.defaultAmount || '' : draft.amount,
      linkedBudgetItemId: resolveBudgetItemLink(template.linkedBudgetItemId, budgetCategories) || '',
    } : { name });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !busy) onSave();
  };

  // A weekly bill typed by hand has no other way to say which day it goes out.
  const due = draft.frequency === 'weekly' ? !found && (
    <label className={field}>
      When did it last go out?
      <Input type="date" max={toISODate(new Date())} value={draft.lastPaidDate ?? ''} onChange={event => set({ lastPaidDate: event.target.value || undefined })} className={box} />
    </label>
  ) : (
    <div className="grid grid-cols-2 gap-4">
      <label className={field}>
        Day of the month
        <Input
          type="number" inputMode="numeric" min="1" max="31" required
          value={draft.dueDate || ''}
          onChange={event => set({ dueDate: Number.parseInt(event.target.value, 10) || 0 })}
          className={cn(box, 'tabular-nums')}
        />
      </label>
      {draft.frequency !== 'monthly' && (
        <Pick label="Month" value={String(draft.dueMonth || 1)} options={MONTHS.map((month, index) => [String(index + 1), month])} onChange={month => set({ dueMonth: Number(month) })} />
      )}
    </div>
  );

  return (
    <Sheet open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <PillCardContent aria-describedby={undefined}>
        <SheetTitle className="text-base font-bold">{adding ? 'Add bill' : 'Edit bill'}</SheetTitle>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="flex items-end gap-3">
            <MerchantAvatar merchant={names[0]?.name ?? draft.name} className="size-11" />
            <label className={cn(field, 'flex-1')}>
              Name it anything
              <Input
                value={draft.name} onChange={event => rename(event.target.value)}
                maxLength={120} autoComplete="off" required className={box}
              />
            </label>
          </div>

          {names.length > 1 && (
            <fieldset className="min-w-0">
              <legend className="mb-1 text-xs text-muted-foreground">What the bank calls it</legend>
              <div className="flex flex-col rounded-xl bg-well px-3 py-1">
                {names.map(({ key, name, count }) => {
                  const on = ticked.includes(key);
                  return (
                    <label key={key} className="flex min-h-11 min-w-0 items-center gap-3 text-sm">
                      <Checkbox
                        checked={on}
                        // One name has to stay: it is how payments find the bill.
                        disabled={on && ticked.length === 1}
                        onCheckedChange={next => onNames(next ? [...ticked, key] : ticked.filter(other => other !== key))}
                      />
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
                      {count > 0 && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{count} {count === 1 ? 'payment' : 'payments'}</span>}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="grid grid-cols-2 gap-4">
            <label className={field}>
              Amount (£)
              <Input
                type="number" inputMode="decimal" step="0.01" min="0.01" required
                value={draft.amount}
                onChange={event => set({ amount: event.target.value === '' ? '' : Number.parseFloat(event.target.value) || 0 })}
                className={cn(box, 'tabular-nums')}
              />
            </label>
            <Pick
              label="Category" value={draft.category} none={adding ? 'Pick for me' : 'None'}
              options={[...new Set([...budgetCategories.map(category => category.name), ...(draft.category ? [draft.category] : [])])].map(name => [name, name])}
              onChange={category => set({ category })}
            />
          </div>

          <div role="group" aria-label="How often" className={SEG_BOX}>
            {(Object.keys(HOW_OFTEN) as RecurringBill['frequency'][]).map(often => (
              <button
                key={often} type="button" aria-pressed={draft.frequency === often} onClick={() => set({ frequency: often })}
                className={cn('min-h-11 flex-auto rounded-full px-1 text-xs font-medium capitalize transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm', draft.frequency === often ? SEG_ON : SEG_OFF)}
              >
                {HOW_OFTEN[often]}
              </button>
            ))}
          </div>

          {!(adding && found) && due}

          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              More
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <div className="flex flex-col gap-4 pt-2">
              {adding && found && due}
              {!found && (
                <label className={field}>
                  Name on your bank statement, if different
                  <Input value={draft.provider ?? ''} onChange={event => set({ provider: event.target.value })} maxLength={60} autoComplete="off" className={box} />
                </label>
              )}
              <Pick label="Paid from" value={draft.linkedAccountId} none="Not set" options={bankAccounts.map(account => [account.id, account.name])} onChange={linkedAccountId => set({ linkedAccountId })} />
              <Pick label="Budget line" value={draft.linkedBudgetItemId} none={adding ? 'Make one for me' : 'None'} options={budgetItems.map(item => [item.id, item.label])} onChange={linkedBudgetItemId => set({ linkedBudgetItemId })} />
              {(cards.length > 0 || draft.paysAccountId) && (
                <Pick label="Pays off a card" value={cards.some(card => card.id === draft.paysAccountId) ? draft.paysAccountId : ''} none="No" options={cards.map(card => [card.id, card.name])} onChange={paysAccountId => set({ paysAccountId })} />
              )}
            </div>
          </details>

          <div className="flex gap-2">
            <Button type="submit" disabled={!ready || busy} className="flex-1">{busy ? 'Saving' : adding ? 'Add' : 'Save'}</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          </div>
        </form>
      </PillCardContent>
    </Sheet>
  );
}
