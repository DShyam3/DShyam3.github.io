import { useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { asBillPlan } from '@/lib/finance/bill-plan';
import { planById, storageSize, SUBSCRIPTION_PLANS } from '@/lib/finance/subscription-plans';
import type { Subscription } from '@/lib/finance/subscriptions';
import type { RecurringBill } from '@/lib/finance/types';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { poundsOf } from '../../utils/calculations';
import { BOX, Field, FormButtons, More, PickField } from '../form';
import { LINK } from '../ui';
import { dayText, sizeText, sizeTyped } from './subscription-words';

/** Tickets as they are being typed. */
type Batch = { left: string; of: number; until: string };

const DATES = { min: '2000-01-01', max: '2099-12-31' };

/** What only the owner can say about a subscription: its plan, its next price, how full it is and what else it gives. */
export function SubscriptionSheet({ sub, today, busy, onSave, onEditBill, onClose }: {
  sub: Subscription;
  today: string;
  busy: boolean;
  onSave: (bill: RecurringBill) => void;
  /** Its name, price and day are the bill's own. */
  onEditBill: () => void;
  onClose: () => void;
}) {
  const saved = sub.bill.plan ?? {};
  const [id, setId] = useState(sub.plan?.id ?? '');
  const [pick, setPick] = useState(saved.pick ?? '');
  const [typedBatches, setBatches] = useState<Batch[] | null>(saved.tickets?.filter(batch => batch.until >= today).map(({ left, of, until }) => ({ left: String(left), of, until })) ?? null);
  const [price, setPrice] = useState(saved.next ? saved.next.amount.toFixed(2) : '');
  const [from, setFrom] = useState(saved.next?.from ?? '');
  const [used, setUsed] = useState('');
  const [size, setSize] = useState(saved.sizeGb ? sizeText(saved.sizeGb) : '');
  const [extra, setExtra] = useState((saved.extra ?? []).join('\n'));

  const plan = planById(id);
  const count = plan?.choose?.find(one => one.id === pick)?.count;
  // A first batch is there to fill in; leaving its day empty leaves it out.
  const batches = count ? typedBatches ?? [{ left: String(count), of: count, until: '' }] : [];
  const change = (index: number, part: Partial<Batch>) => setBatches(batches.map((batch, at) => (at === index ? { ...batch, ...part } : batch)));
  const last = saved.readings?.[saved.readings.length - 1];
  const known = storageSize({ ...sub.bill, plan: undefined }, plan);
  const amount = poundsOf(price);
  const [usedGb, sizeGb] = [sizeTyped(used), sizeTyped(size)];
  const wrong = (price.trim() !== '' || from !== '') && (!amount || !from) ? 'A new price needs an amount and the day it starts.'
    : batches.some(batch => batch.until && !/^\d{1,2}$/.test(batch.left.trim())) ? 'Type how many tickets are left, such as 6.'
    : usedGb === null || sizeGb === null || sizeGb === 0 ? 'Type a size such as 812 GB or 1.2 TB.' : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (wrong || busy) return;
    const next = asBillPlan({
      ...saved,
      // Said to be none of them, so its name or price is not read as one again.
      id: id || 'none',
      pick: plan?.choose?.some(one => one.id === pick) ? pick : undefined,
      tickets: batches.filter(batch => batch.until).map(batch => ({ left: Number(batch.left), of: batch.of, until: batch.until })),
      next: amount && from ? { amount, from } : undefined,
      // A price can be all that says the size, and it is about to change.
      sizeGb: plan?.storage ? sizeGb ?? (amount && from ? known : undefined) : undefined,
      readings: [...(saved.readings ?? []), ...(plan?.storage && usedGb !== undefined ? [{ on: today, gb: usedGb }] : [])],
      extra: extra.split('\n'),
    });
    onSave({ ...sub.bill, plan: next });
  };

  return (
    <Sheet open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <PillCardContent aria-describedby={undefined}>
        <SheetTitle className="flex items-center gap-3 text-base font-bold">
          <MerchantAvatar merchant={sub.name} className="size-11" /><span className="min-w-0 [overflow-wrap:anywhere]">{sub.name}</span>
        </SheetTitle>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <PickField label="Which plan is it?" value={id} none="None of these" options={SUBSCRIPTION_PLANS.map(one => [one.id, one.name])} onChange={setId} />

          {plan?.choose && <PickField label="This year’s benefit" value={pick} none="Not chosen" options={plan.choose.map(one => [one.id, one.count ? `${one.count} ${one.name}` : one.name])} onChange={setPick} />}

          {count !== undefined && (
            <fieldset data-reveal-figures="true" className="flex min-w-0 flex-col gap-2">
              <legend className="sr-only">Tickets</legend>
              {batches.map((batch, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4">
                  <Field label="Left"><Input inputMode="numeric" value={batch.left} onChange={e => change(index, { left: e.target.value })} maxLength={2} autoComplete="off" className={BOX} /></Field>
                  <Field label="Use by"><Input type="date" {...DATES} value={batch.until} onChange={e => change(index, { until: e.target.value })} className={BOX} /></Field>
                </div>
              ))}
              {batches.length < 4 && batches.every(batch => batch.until) && (
                <button type="button" onClick={() => setBatches([...batches, { left: String(count), of: count, until: '' }])} className={cn(LINK, 'my-0 self-start text-foreground underline')}>New tickets came</button>
              )}
            </fieldset>
          )}

          {plan?.storage && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="Used now">
                <Input value={used} onChange={e => setUsed(e.target.value)} placeholder={last ? sizeText(last.gb) : '812 GB'} maxLength={12} autoComplete="off" aria-invalid={usedGb === null} className={BOX} />
              </Field>
              <Field label="Out of">
                <Input value={size} onChange={e => setSize(e.target.value)} placeholder={known ? sizeText(known) : '2 TB'} maxLength={12} autoComplete="off" aria-invalid={sizeGb === null} className={BOX} />
              </Field>
              {last && <p className="col-span-2 -mt-2 text-xs text-muted-foreground">{sizeText(last.gb)} on {dayText(last.on, today)}. Leave it empty to keep that.</p>}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Field label="New price (£)"><Input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} autoComplete="off" aria-invalid={price.trim() !== '' && !amount} className={BOX} /></Field>
            <Field label="From"><Input type="date" {...DATES} value={from} onChange={e => setFrom(e.target.value)} className={BOX} /></Field>
          </div>

          <More title="Also gives you" value={saved.extra?.length || undefined}>
            <Field label="One on each line"><Textarea rows={3} value={extra} onChange={e => setExtra(e.target.value)} maxLength={1200} className="text-foreground" /></Field>
          </More>

          {wrong && <p role="alert" className="text-xs text-destructive">{wrong}</p>}
          <button type="button" onClick={onEditBill} className={cn(LINK, 'self-start text-foreground underline')}>Change its name, price or day</button>
          <FormButtons save="Save" busy={busy} disabled={!!wrong} onCancel={onClose} />
        </form>
      </PillCardContent>
    </Sheet>
  );
}
