import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { PillCardContent } from '@/components/ui/pill-card';
import { Textarea } from '@/components/ui/textarea';
import { toISODate } from '@/lib/finance/dates';
import type { BankAccount, Goal, MockTransaction } from '../../finance-types';
import { Seg } from '../ui';
import type { CategoryOption } from './categories';
import { CategorySelect } from './CategorySelect';

const field = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';
const NONE = 'none';

const tagsOf = (text: string): string[] => text.split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean);

/** Adds a payment by hand. Mount it with a new `key` per opening so the form starts empty. */
export function AddPaymentSheet({ day, open, onOpenChange, onAdd, categories, bankAccounts, goals }: {
  /** The date it starts on. Today when there is none. */
  day?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (payment: MockTransaction) => void;
  categories: readonly CategoryOption[];
  bankAccounts: readonly BankAccount[];
  goals: readonly Goal[];
}) {
  const [moneyIn, setMoneyIn] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => day ?? toISODate(new Date()));
  const [category, setCategory] = useState('');
  const [account, setAccount] = useState(NONE);
  const [goal, setGoal] = useState(NONE);
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState('');
  const pounds = Math.round(Number(amount) * 100) / 100;
  const ready = name.trim() !== '' && pounds > 0 && date !== '';

  const add = () => {
    if (!ready) return;
    const tagList = tagsOf(tags);
    onAdd({
      id: `manual-${Date.now()}`,
      name: name.trim(),
      amount: moneyIn ? -pounds : pounds,
      category: category || (moneyIn ? 'Income' : 'Other'),
      date,
      isReviewed: true,
      bankAccountId: account === NONE ? undefined : account,
      goalId: goal === NONE ? undefined : goal,
      notes: notes.trim() || undefined,
      tags: tagList.length > 0 ? tagList : undefined,
      isRecurring: false,
    });
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <PillCardContent>
        <SheetHeader>
          <SheetTitle>Add payment</SheetTitle>
          <SheetDescription>For cash, or an account that does not sync.</SheetDescription>
        </SheetHeader>
        <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); add(); }}>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
            <Seg on={!moneyIn} onClick={() => setMoneyIn(false)}>Money out</Seg>
            <Seg on={moneyIn} onClick={() => setMoneyIn(true)}>Money in</Seg>
          </div>
          <label className={field}>
            {moneyIn ? 'From' : 'Shop or person'}
            <Input value={name} onChange={e => setName(e.target.value)} maxLength={200} className="min-h-11 text-foreground" />
          </label>
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            <label className={field}>
              Amount £
              <Input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[£,\s]/g, ''))} placeholder="0.00" className="min-h-11 text-foreground" />
            </label>
            <label className={field}>
              Date
              <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="min-h-11 text-foreground" />
            </label>
          </div>
          <div className={field}>
            <span>Category</span>
            <CategorySelect label="Category" value={category} onChange={setCategory} options={categories} like={{ text: name, moneyIn }} />
          </div>
          <PlainSelect label="Account" value={account} onChange={setAccount} none="No account" options={bankAccounts} />
          <PlainSelect label="Goal (optional)" value={goal} onChange={setGoal} none="No goal" options={goals} />
          <label className={field}>
            Note (optional)
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} className="min-h-16 text-sm text-foreground" />
          </label>
          <label className={field}>
            Tags, with commas between (optional)
            <Input value={tags} onChange={e => setTags(e.target.value)} className="min-h-11 text-foreground" />
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="h-11" disabled={!ready}>Add payment</Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </form>
      </PillCardContent>
    </Sheet>
  );
}

/** One of a short list, or none of it. */
export function PlainSelect({ label, value, onChange, none, options }: {
  label: string;
  value: string;
  onChange: (id: string) => void;
  none: string;
  options: readonly { id: string; name: string }[];
}) {
  return (
    <div className={field}>
      <span>{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="!min-h-11 rounded-lg text-sm text-foreground"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value={NONE} className="text-sm">{none}</SelectItem>
          {options.map(option => <SelectItem key={option.id} value={option.id} className="text-sm">{option.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
