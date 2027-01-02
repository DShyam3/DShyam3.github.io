import { useMemo, useState } from 'react';
import { Plus, X } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { PillCardContent } from '@/components/ui/pill-card';
import { canonicalMerchantName } from '@/lib/finance';
import { MAX_SPLIT_PARTS, MIN_SPLIT_PARTS, splitEvenly, splitLeftOver, splitProblem, type SplitPart } from '@/lib/finance/tx-splits';
import { formatDate } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import type { MockTransaction } from '../../finance-types';
import { formatGBP } from '../../utils/calculations';
import type { CategoryOption } from './categories';
import { CategorySelect } from './CategorySelect';

interface DraftPart {
  key: number;
  category: string;
  amount: string;
}

const pounds = (text: string): number => (text.trim() === '' ? NaN : Number(text));
/** Income, cashback and transfers are not things a payment is spent on. */
const NOT_A_PART = /^(income|cashback|transfers?)$/i;

/** Splits one payment across categories. Mount it with a new `key` per payment so the form starts from `saved`. */
export function SplitSheet({ payment, saved, categories, open, onOpenChange, onSave }: {
  payment: MockTransaction;
  saved: readonly SplitPart[];
  categories: readonly CategoryOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** No parts removes the split. */
  onSave: (parts: SplitPart[]) => Promise<boolean>;
}) {
  const options = useMemo(() => categories.filter(option => !NOT_A_PART.test(option.name)), [categories]);
  const [parts, setParts] = useState<DraftPart[]>(() => (saved.length > 0
    ? saved.map((part, i) => ({ key: i, category: part.category, amount: part.amount.toFixed(2) }))
    : [
      { key: 0, category: options.some(option => option.name === payment.category) ? payment.category : '', amount: '' },
      { key: 1, category: '', amount: '' },
    ]));
  const [busy, setBusy] = useState(false);

  const total = payment.amount;
  const filled: SplitPart[] = parts.map(part => ({ category: part.category, amount: pounds(part.amount) }));
  const left = splitLeftOver(total, filled);
  const problem = splitProblem(total, filled);
  const patch = (key: number, change: Partial<DraftPart>) => setParts(list => list.map(part => (part.key === key ? { ...part, ...change } : part)));
  const fillRest = (key: number) => {
    const others = filled.filter((_, i) => parts[i]!.key !== key);
    patch(key, { amount: Math.max(0, splitLeftOver(total, others)).toFixed(2) });
  };

  const save = async (next: SplitPart[]) => {
    if (busy) return;
    setBusy(true);
    const ok = await onSave(next);
    setBusy(false);
    if (ok) onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={next => { if (!busy) onOpenChange(next); }}>
      <PillCardContent className="sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Split this payment</SheetTitle>
          <SheetDescription className="break-words">{canonicalMerchantName(payment.merchant || payment.name)} · {formatDate(payment.date)}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-muted p-4">
          <span className="text-sm">Paid</span>
          <b className="text-2xl tabular-nums">{formatGBP(total)}</b>
        </div>

        <ol className="flex flex-col">
          {parts.map((part, i) => (
            <li key={part.key} className="flex flex-wrap items-end gap-2 border-b border-border py-3 first:pt-0">
              <div className="flex min-w-0 grow basis-52 flex-col gap-1">
                <span className="text-xs text-muted-foreground">Part {i + 1} category</span>
                <CategorySelect label={`Part ${i + 1} category`} value={part.category} onChange={category => patch(part.key, { category })} options={options} like={{ text: payment.merchant || payment.name, moneyIn: payment.amount < 0 }} />
              </div>
              <label className="flex w-28 grow flex-col gap-1 text-xs text-muted-foreground sm:grow-0">
                Amount £
                <Input
                  inputMode="decimal"
                  value={part.amount}
                  onChange={e => patch(part.key, { amount: e.target.value.replace(/[£,\s]/g, '') })}
                  placeholder="0.00"
                  className="min-h-11 text-right font-bold tabular-nums text-foreground"
                />
              </label>
              <Button type="button" variant="outline" className="h-11" onClick={() => fillRest(part.key)} aria-label={`Use the rest for part ${i + 1}`}>Use the rest</Button>
              {parts.length > MIN_SPLIT_PARTS && (
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={() => setParts(list => list.filter(p => p.key !== part.key))} aria-label={`Remove part ${i + 1}`}>
                  <X aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ol>

        <div role="status" className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span>{left === 0 ? 'Adds up. Nothing left over' : left > 0 ? 'Left over' : 'Too much'}</span>
          <b className={cn('tabular-nums', left === 0 ? 'text-positive' : 'text-destructive')}>{formatGBP(Math.abs(left))}</b>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          The bank payment stays one line. Budget and Cash flow count each part under its own category. A part can’t be a transfer.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11" disabled={busy || problem !== null} onClick={() => void save(filled)}>{busy ? 'Saving' : 'Save split'}</Button>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              const even = splitEvenly(total, parts.length);
              setParts(list => list.map((part, i) => ({ ...part, amount: even[i]!.toFixed(2) })));
            }}
          >
            Split evenly
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={parts.length >= MAX_SPLIT_PARTS}
            onClick={() => setParts(list => [...list, { key: Math.max(...list.map(part => part.key)) + 1, category: '', amount: '' }])}
          >
            <Plus aria-hidden="true" /> Add a part
          </Button>
          {saved.length > 0 && <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => void save([])}>Remove split</Button>}
        </div>
        {/* Why Save is off, once the sum itself no longer says so. */}
        {problem && left === 0 && <p className="text-xs text-muted-foreground">{problem}</p>}
      </PillCardContent>
    </Sheet>
  );
}
