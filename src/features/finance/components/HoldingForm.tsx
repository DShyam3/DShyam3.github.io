import { useId, useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { BankAccount, InvestmentHolding } from '../finance-types';
import { BOX, Field, FormButtons, More, PickField } from '../next/form';
import { priceOf } from '../utils/calculations';

const HOLDING_CATEGORIES = ['Stock', 'ETF', 'Crypto', 'Mutual Fund', 'Real Estate', 'Cash', 'Other'] as const;

/** Adds something held, or changes it. A price left blank is kept as not known, never as nought. */
export function HoldingForm({ holding, accounts, onSave, onClose }: {
  holding: InvestmentHolding | null;
  /** The accounts it can be in. */
  accounts: readonly BankAccount[];
  onSave: (holding: Omit<InvestmentHolding, 'id'>) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(holding?.name ?? '');
  const [category, setCategory] = useState<InvestmentHolding['category']>(holding?.category ?? 'Stock');
  const [shares, setShares] = useState(holding ? String(holding.shares) : '');
  const [paid, setPaid] = useState(holding && (holding.costBasisKnown ?? true) ? String(holding.avgPrice) : '');
  const [price, setPrice] = useState(holding && (holding.currentPriceKnown ?? true) ? String(holding.currentPrice) : '');
  const [ticker, setTicker] = useState(holding?.ticker ?? '');
  // With one account there is nothing to ask.
  const [accountId, setAccountId] = useState(holding ? holding.accountId ?? '' : accounts.length === 1 ? accounts[0]!.id : '');
  const [held, cost, now] = [priceOf(shares), priceOf(paid), priceOf(price)];
  const message = useId();
  const wrong = held === undefined || cost === undefined || now === undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !held || cost === undefined || now === undefined) return;
    onSave({
      name: name.trim(),
      ticker: ticker.trim().toUpperCase() || undefined,
      accountId: accountId || undefined,
      category,
      shares: held,
      avgPrice: cost ?? 0,
      costBasisKnown: cost !== null,
      currentPrice: now ?? 0,
      currentPriceKnown: now !== null,
    });
  };
  const amount = (label: string, value: string, set: (text: string) => void, bad: boolean) => (
    <Field label={label}><Input inputMode="decimal" value={value} onChange={e => set(e.target.value)} aria-invalid={bad} aria-describedby={bad ? message : undefined} autoComplete="off" className={cn(BOX, 'tabular-nums')} /></Field>
  );

  return (
    <>
      <SheetTitle className="text-base font-bold">{holding ? 'Edit holding' : 'Add holding'}</SheetTitle>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Name"><Input value={name} onChange={e => setName(e.target.value)} required maxLength={120} autoComplete="off" className={BOX} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <PickField label="Kind" value={category} options={HOLDING_CATEGORIES.map(kind => [kind, kind])} onChange={kind => setCategory(kind as InvestmentHolding['category'])} />
          {amount('Shares', shares, setShares, held === undefined)}
          {amount('Paid per share (£)', paid, setPaid, cost === undefined)}
          {amount('Price now (£)', price, setPrice, now === undefined)}
        </div>
        {wrong ? <p id={message} role="alert" className="text-xs text-destructive">Type each amount as a number, such as 12.5.</p>
          : (cost === null || now === null) && <p className="text-xs text-muted-foreground">Leave a price blank if you do not know it.</p>}
        <More value={accounts.find(a => a.id === accountId)?.name}>
          <PickField label="Held in" value={accountId} none="No account" options={accounts.map(a => [a.id, a.name])} onChange={setAccountId} />
          <Field label="Ticker"><Input value={ticker} onChange={e => setTicker(e.target.value)} maxLength={20} autoComplete="off" autoCapitalize="characters" className={BOX} /></Field>
        </More>
        <FormButtons save={holding ? 'Save' : 'Add'} disabled={!name.trim() || !held || wrong} onCancel={onClose} />
      </form>
    </>
  );
}
