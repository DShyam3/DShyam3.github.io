import { useId, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { HOW_OFTEN } from '@/lib/finance/recurring-detection';
import type { SubscriptionPriceRise } from '@/lib/finance/subscription-audit';
import type { SubscriptionLifecycle } from '@/lib/finance/subscription-lifecycle';
import { formatDate, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { LINK } from '../ui';
import { cancelKey, keepKey, subscriptionCheck } from './subscription-check';

/** A held Enter presses again and again, and would answer the next one unseen. */
const once = (event: KeyboardEvent) => { if (event.repeat) event.preventDefault(); };

interface SubscriptionCheckProps {
  subscriptions: readonly SubscriptionLifecycle[];
  rises: ReadonlyMap<string, SubscriptionPriceRise>;
  today: string;
  formatGBP: (num: number) => string;
  /** Takes focus when the control that had it is about to go. */
  headingId: string;
}

export function SubscriptionCheck({ subscriptions, rises, today, formatGBP, headingId }: SubscriptionCheckProps) {
  const { dismissedSuggestions, hiddenSuggestionsFailed, dismissSuggestion, restoreSuggestion } = useFinanceData();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const panel = useId();

  if (hiddenSuggestionsFailed) return null;
  const { due, cancelling } = subscriptionCheck(subscriptions, dismissedSuggestions, today);
  const current = due[0];
  const rise = current && rises.get(current.id);
  const toHeading = () => document.getElementById(headingId)?.focus({ preventScroll: true });

  const save = async (write: () => Promise<unknown>, controlGoes: boolean) => {
    if (saving) return;
    setSaving(true);
    if (controlGoes) toHeading();
    await write();
    setSaving(false);
  };
  const keep = async ({ id, canonicalName }: SubscriptionLifecycle) => {
    const key = keepKey(today, id);
    if (await dismissSuggestion(key)) {
      toast({ title: `${canonicalName} kept`, action: { label: 'Undo', onClick: () => void restoreSuggestion(key, 'Keep undone') } });
    }
  };
  const money = (amount: number) => <span className="whitespace-nowrap tabular-nums">{formatGBP(amount)}</span>;

  return (
    <>
      {current && (
        <div className="flex min-w-0 flex-col gap-2">
          <button type="button" aria-expanded={open} aria-controls={open ? panel : undefined} onClick={() => setOpen(v => !v)} className={cn(LINK, 'my-0 gap-1 self-start rounded-lg text-left')}>
            Check your subscriptions · {due.length} left
            <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180')} />
          </button>
          {open && (
            <div id={panel} className="flex min-w-0 flex-col gap-4 rounded-xl bg-well p-4">
              <div aria-live="polite" className="flex min-w-0 items-start gap-3">
                <MerchantAvatar merchant={current.canonicalName} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-base font-bold [overflow-wrap:anywhere]">{current.canonicalName}</span>
                  <span className="text-sm">{money(current.currentAmount)} {HOW_OFTEN[current.frequency]}</span>
                  <span className="text-xs text-muted-foreground">{money(current.lifetimeSpend)} so far, since {formatMonthYear(current.firstPaidDate)}</span>
                  {rise && <span className="text-xs text-muted-foreground"><b className="whitespace-nowrap tabular-nums text-destructive">+{formatGBP(rise.delta)}</b> in {formatMonthYear(rise.lastChangedOn)}</span>}
                </div>
              </div>
              <div className="flex gap-2" onKeyDown={once}>
                <Button type="button" variant="outline" className="h-11 flex-1 bg-card aria-disabled:opacity-50 sm:flex-none" aria-disabled={saving} aria-label={`Keep ${current.canonicalName}`}
                  onClick={() => void save(() => keep(current), due.length === 1)}>Keep</Button>
                <Button type="button" variant="outline" className="h-11 flex-1 bg-card aria-disabled:opacity-50 sm:flex-none" aria-disabled={saving} aria-label={`Cancel ${current.canonicalName}`}
                  onClick={() => void save(() => dismissSuggestion(cancelKey(today, current.id)), due.length === 1)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}
      {cancelling.length > 0 && (
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-sm font-bold">Cancelling</h3>
          <p className="text-xs text-muted-foreground">Cancel it with them too. If they charge again, it shows here.</p>
          <ul aria-label="Cancelling" className="text-sm" onKeyDown={once}>
            {cancelling.map(({ sub, keys, markedOn, chargedOn }) => (
              <li key={sub.id} className="flex items-center gap-3 border-t border-border py-2">
                <MerchantAvatar merchant={sub.canonicalName} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold [overflow-wrap:anywhere]">{sub.canonicalName}</span>
                  {chargedOn
                    ? <span className="text-xs font-bold text-destructive">Still charging: {money(sub.currentAmount)} on {formatDate(chargedOn)}</span>
                    : <span className="text-xs text-muted-foreground">{money(sub.currentAmount)} {HOW_OFTEN[sub.frequency]}, marked {formatDate(markedOn)}</span>}
                </span>
                <Button type="button" variant="outline" className="h-11 shrink-0 px-3 aria-disabled:opacity-50" aria-disabled={saving} aria-label={`Take back cancelling ${sub.canonicalName}`}
                  onClick={() => void save(async () => {
                    for (const key of keys) if (!await restoreSuggestion(key, 'Cancel taken back')) return;
                  }, true)}>Take back</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
