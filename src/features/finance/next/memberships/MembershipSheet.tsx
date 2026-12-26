import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { toISODate } from '@/lib/finance/dates';
import { membershipDate } from '@/lib/finance/membership-date';
import type { Membership } from '@/lib/finance/types';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { ShowFiguresButton } from '../../components/ShowFiguresButton';
import { poundsOf } from '../../utils/calculations';
import { SEG_BOX, SEG_OFF, SEG_ON } from '@/components/shared/segments';

export const KINDS: Record<Membership['type'], string> = { points: 'Points', miles: 'Miles', cashback: 'Cashback', perks: 'Perks' };

const field = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';
const box = 'min-h-11 text-foreground';

/** Adds a membership, or changes one. Mount it with a new `key` per opening so it starts from what is stored. */
export function MembershipSheet({ membership, open, onOpenChange, onSave, saving }: {
  membership?: Membership;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (membership: Omit<Membership, 'id'>) => void;
  saving: boolean;
}) {
  const [name, setName] = useState(membership?.name ?? '');
  const [type, setType] = useState<Membership['type']>(membership?.type ?? 'points');
  const [status, setStatus] = useState(membership?.status ?? '');
  const [fee, setFee] = useState(membership?.annualFee ? String(membership.annualFee) : '');
  const [useCase, setUseCase] = useState(membership?.useCase ?? '');
  const [renewsOn, setRenewsOn] = useState(membership?.renewsOn ?? '');
  const [reveal, setReveal] = useState(false);
  const annualFee = fee.trim() === '' ? 0 : poundsOf(fee);
  const ready = name.trim() !== '' && annualFee !== null;
  // A paid one made free ends on the day its row showed, not on a day typed years ago.
  const madeFree = annualFee === 0 && !!membership?.annualFee && renewsOn === membership.renewsOn;
  const date = madeFree ? membershipDate(renewsOn, true, toISODate(new Date()))?.on : renewsOn;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <PillCardContent aria-describedby={undefined}>
        <SheetTitle className="text-base font-bold">{membership ? 'Edit membership' : 'Add membership'}</SheetTitle>
        <ShowFiguresButton shown={reveal} onToggle={() => setReveal(!reveal)} className="-ml-3 min-h-11 self-start" />
        <form
          data-reveal-figures={reveal ? 'true' : undefined}
          className="flex flex-col gap-4"
          onSubmit={e => {
            e.preventDefault();
            if (ready && !saving) onSave({ name: name.trim(), type, status: status.trim(), annualFee, useCase: useCase.trim() || undefined, renewsOn: date || undefined });
          }}
        >
          <div className="flex items-end gap-3">
            <MerchantAvatar merchant={name} className="size-11" />
            <label className={cn(field, 'flex-1')}>
              Name
              <Input value={name} onChange={e => setName(e.target.value)} maxLength={120} autoComplete="off" className={box} />
            </label>
          </div>
          <div role="group" aria-label="Type" className={SEG_BOX}>
            {(Object.keys(KINDS) as Membership['type'][]).map(kind => (
              <button
                key={kind}
                type="button"
                aria-pressed={type === kind}
                onClick={() => setType(kind)}
                className={cn('min-h-11 flex-auto rounded-full px-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm', type === kind ? SEG_ON : SEG_OFF)}
              >
                {KINDS[kind]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[3fr_2fr] gap-3">
            <label className={field}>
              Tier or points
              <Input value={status} onChange={e => setStatus(e.target.value)} maxLength={120} autoComplete="off" className={box} />
            </label>
            <label className={field}>
              £ a year
              <Input inputMode="decimal" value={fee} onChange={e => setFee(e.target.value)} placeholder="0" autoComplete="off" aria-invalid={annualFee === null} className={cn(box, 'tabular-nums aria-[invalid=true]:border-destructive')} />
            </label>
          </div>
          <label className={field}>
            Used for
            <Input value={useCase} onChange={e => setUseCase(e.target.value)} maxLength={200} autoComplete="off" className={box} />
          </label>
          <label className={field}>
            Renews or runs out
            {/* The browser itself refuses a half-typed date or a year outside these. */}
            <Input type="date" min="2000-01-01" max="2099-12-31" value={renewsOn} onChange={e => setRenewsOn(e.target.value)} className={box} />
          </label>
          {annualFee === null && <p role="alert" className="text-xs text-destructive">Type the fee as an amount, such as 35 or 7.99.</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={!ready || saving} className="flex-1">{saving ? 'Saving' : 'Save'}</Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </form>
      </PillCardContent>
    </Sheet>
  );
}
