import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { BankAccount, BudgetCategory, RecurringBill, RecurringTemplate } from '@/features/finance/finance-types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { resolveBudgetItemLink } from '@/features/finance/save-safety';
import { billFace, withFace } from '@/lib/finance/bill-face';
import { toISODate } from '@/lib/finance/dates';
import { billNameFrom, detectionKeys, HOW_OFTEN, type BankName } from '@/lib/finance/recurring-detection';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../components/MerchantAvatar';
import { formatGBP } from '../utils/calculations';
import { BOX, Choices, FIELD, FormButtons, More, PickField } from '../next/form';

/** A bill being added (no id yet) or changed. */
export type BillDraft = Omit<RecurringBill, 'id' | 'amount'> & { id?: string; amount: number | '' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Adds a bill, or changes one. It asks only what nobody else can say: the name,
 * the price, how often and what it is for. A bill found in the bank arrives
 * with its day and account already filled in, under More.
 */
export function BillCard({ draft, names, sameShop, onEdit, templates, budgetCategories, budgetItems, bankAccounts, busy, onChange, onNames, onSave, onClose }: {
  draft: BillDraft;
  /** Every bank name found for it. Shown to tick when there is more than one. */
  names: readonly BankName[];
  /** Other bills from the same shop, each with a way to edit it. */
  sameShop: readonly RecurringBill[];
  onEdit: (bill: RecurringBill) => void;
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
  const adding = !draft.id;
  const found = !!draft.detectionKey;
  const ticked = detectionKeys(draft.detectionKey);
  const cards = bankAccounts.filter(account => account.type === 'credit' && !account.closedOn);
  const ready = draft.name.trim() !== '' && draft.amount !== '' && draft.amount > 0 && (draft.frequency === 'weekly' || (draft.dueDate >= 1 && draft.dueDate <= 31));
  const set = (change: Partial<BillDraft>) => onChange({ ...draft, ...change });

  // As typed, since the saved name is trimmed. Another bill in the same card starts from its own.
  const [typed, setTyped] = useState<{ id?: string; company: string; what: string }>();
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(draft.id);
  const pressed = useRef<string>();
  // Focus follows a change of card, never to a text field: that opens the phone keyboard.
  useEffect(() => {
    if (shown.current === draft.id) return;
    shown.current = draft.id;
    setTyped(undefined); // Typing that was cancelled must not come back with its bill.
    const edit = pressed.current && pressed.current !== draft.id ? document.getElementById(`same-shop-${pressed.current}`) : null;
    if (edit) pressed.current = undefined;
    (edit ?? title.current)?.focus();
  }, [draft.id]);

  const saved = billFace(draft);
  const face = typed && typed.id === draft.id ? typed : { company: draft.name && saved.company, what: saved.what ?? '' };
  const call = (company: string, what: string) => {
    setTyped({ id: draft.id, company, what });
    const named = withFace(draft, company, what);
    const template = adding && !found ? templates.find(known => known.name.toLowerCase() === named.name.toLowerCase()) : undefined;
    onChange(template ? {
      ...named,
      category: template.category,
      frequency: template.frequency,
      amount: draft.amount === '' ? template.defaultAmount || '' : draft.amount,
      linkedBudgetItemId: resolveBudgetItemLink(template.linkedBudgetItemId, budgetCategories) || '',
    } : named);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !busy) onSave();
  };

  // A weekly bill typed by hand has no other way to say which day it goes out.
  const due = draft.frequency === 'weekly' ? !found && (
    <label className={FIELD}>
      When did it last go out?
      <Input type="date" max={toISODate(new Date())} value={draft.lastPaidDate ?? ''} onChange={event => set({ lastPaidDate: event.target.value || undefined })} className={BOX} />
    </label>
  ) : (
    <div className="grid grid-cols-2 gap-4">
      <label className={FIELD}>
        Day of the month
        <Input
          type="number" inputMode="numeric" min="1" max="31" required
          value={draft.dueDate || ''}
          onChange={event => set({ dueDate: Number.parseInt(event.target.value, 10) || 0 })}
          className={cn(BOX, 'tabular-nums')}
        />
      </label>
      {draft.frequency !== 'monthly' && (
        <PickField label="Month" value={String(draft.dueMonth || 1)} options={MONTHS.map((month, index) => [String(index + 1), month])} onChange={month => set({ dueMonth: Number(month) })} />
      )}
    </div>
  );

  return (
    <Sheet open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <PillCardContent aria-describedby={undefined}>
        <SheetTitle ref={title} tabIndex={-1} className="text-base font-bold outline-none">{adding ? 'Add bill' : 'Edit bill'}</SheetTitle>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="flex items-end gap-3">
            <MerchantAvatar merchant={names[0]?.name ?? draft.name} className="size-11" />
            <label className={cn(FIELD, 'flex-1')}>
              Name
              <Input
                value={face.company} onChange={event => call(event.target.value, face.what)}
                maxLength={60} autoComplete="off" required className={BOX}
              />
            </label>
          </div>
          <label className={FIELD}>
            What it is, such as Music or iCloud
            <Input value={face.what} onChange={event => call(face.company, event.target.value)} maxLength={60} autoComplete="off" className={BOX} />
          </label>

          {names.length === 1 && names[0]!.name.toLowerCase() !== draft.name.trim().toLowerCase() && (
            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">The bank calls it {names[0]!.name}</p>
          )}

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

          {sameShop.length > 0 && (
            <section className="min-w-0">
              <h3 className="mb-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">Also from {billNameFrom(names[0]?.name ?? draft.name)}</h3>
              <ul className="rounded-xl bg-well px-3 py-1">
                {sameShop.map(other => (
                  <li key={other.id} className="flex min-h-11 min-w-0 items-center gap-3 py-1">
                    <MerchantAvatar merchant={other.name} />
                    <div className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                      {other.name}
                      <span className="block text-xs tabular-nums text-muted-foreground">{formatGBP(other.amount)} {HOW_OFTEN[other.frequency]}</span>
                    </div>
                    <Button
                      id={`same-shop-${other.id}`} type="button" variant="ghost" disabled={busy}
                      aria-label={`Edit ${other.name}`} className="min-h-11 shrink-0 px-3"
                      onClick={() => { pressed.current = other.id; onEdit(other); }}
                    >
                      Edit
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid grid-cols-2 gap-4">
            <label className={FIELD}>
              Amount (£)
              <Input
                type="number" inputMode="decimal" step="0.01" min="0.01" required
                value={draft.amount}
                onChange={event => set({ amount: event.target.value === '' ? '' : Number.parseFloat(event.target.value) || 0 })}
                className={cn(BOX, 'tabular-nums')}
              />
            </label>
            <PickField
              label="Category" value={draft.category} none={adding ? 'Pick for me' : 'None'}
              options={[...new Set([...budgetCategories.map(category => category.name), ...(draft.category ? [draft.category] : [])])].map(name => [name, name])}
              onChange={category => set({ category })}
            />
          </div>

          <Choices
            label="How often" value={draft.frequency} onChange={frequency => set({ frequency })}
            options={(Object.keys(HOW_OFTEN) as RecurringBill['frequency'][]).map(often => [often, HOW_OFTEN[often][0]!.toUpperCase() + HOW_OFTEN[often].slice(1)])}
          />

          {adding && (
            <Choices
              label="Status"
              value={draft.status === 'inactive' ? 'inactive' : 'active'}
              onChange={status => set({ status })}
              options={[['active', 'Still paying'], ['inactive', 'Stopped']]}
            />
          )}

          {!(adding && found) && due}

          <More>
            {adding && found && due}
            {!found && (
              <label className={FIELD}>
                Name on your bank statement, if different
                <Input value={draft.provider ?? ''} onChange={event => set({ provider: event.target.value })} maxLength={60} autoComplete="off" className={BOX} />
              </label>
            )}
            <PickField label="Paid from" value={draft.linkedAccountId} none="Not set" options={bankAccounts.map(account => [account.id, account.name])} onChange={linkedAccountId => set({ linkedAccountId })} />
            <PickField label="Budget line" value={draft.linkedBudgetItemId} none={adding && draft.status !== 'inactive' ? 'Make one for me' : 'None'} options={budgetItems.map(item => [item.id, item.label])} onChange={linkedBudgetItemId => set({ linkedBudgetItemId })} />
            {(cards.length > 0 || draft.paysAccountId) && (
              <PickField label="Pays off a card" value={cards.some(card => card.id === draft.paysAccountId) ? draft.paysAccountId : ''} none="No" options={cards.map(card => [card.id, card.name])} onChange={paysAccountId => set({ paysAccountId })} />
            )}
          </More>

          <FormButtons save={adding ? (draft.status === 'inactive' ? 'Add as stopped' : 'Add') : 'Save'} busy={busy} disabled={!ready} onCancel={onClose} />
        </form>
      </PillCardContent>
    </Sheet>
  );
}
