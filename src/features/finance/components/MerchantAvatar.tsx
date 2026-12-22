import { useState } from 'react';
import { ArrowLeftRight, Banknote, CreditCard, Percent, PiggyBank } from 'lucide-react';
import { bankMark, payeeMark } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { bundledMerchantLogo } from '../merchant-logo-assets';
import { useMerchantLogos } from '../useMerchantLogos';

/** The one shape every Finance mark is cut to. Brand icons are full squares, and a circle clips their corners. */
export const MARK_SHAPE = 'rounded-[28%]';

const SIGN = { transfer: ArrowLeftRight, savings: PiggyBank, interest: Percent, cash: Banknote, card: CreditCard };

/**
 * The mark beside a payment: a brand's logo, the bank's for money that went to
 * no shop, or quiet initials. Only logos carry colour, so they are what the
 * eye picks out of a list (`payeeMark` decides which one a row gets).
 */
export function MerchantAvatar({ merchant, fallbackName, ownMoney = false, bank, className }: {
  merchant?: string | null;
  /** The row's own label, for when the bank named no merchant. */
  fallbackName?: string | null;
  /** A confirmed move between the owner's own accounts. */
  ownMoney?: boolean;
  /** The bank to show when the money went to no shop (`usePaymentBank`). On its own, that bank's mark. */
  bank?: string;
  className?: string;
}) {
  const logos = useMerchantLogos();
  // The logo that failed, not a flag: a list reuses this element for another shop.
  const [failed, setFailed] = useState<string>();
  const name = merchant?.trim() || fallbackName?.trim() || '';
  const payee = payeeMark(name, ownMoney);
  const wearsBank = !name || payee.kind === 'transfer' || payee.kind === 'savings' || payee.kind === 'interest' || payee.kind === 'card';
  const mark = bank && wearsBank ? bankMark(bank) : payee;
  const base = cn('grid size-9 shrink-0 place-items-center overflow-hidden', MARK_SHAPE, className);

  if (mark.kind === 'brand') {
    const logo = bundledMerchantLogo(mark.slug) ?? logos.get(mark.slug);
    if (logo && logo !== failed) {
      // Drawn slightly past the tile's edge, since some icon files carry a thin white frame.
      return (
        <span aria-hidden="true" title={mark.label} className={cn(base, 'bg-white ring-1 ring-black/10 dark:ring-white/15')}>
          <img src={logo} alt="" className="no-outline size-full scale-105 object-contain" loading="lazy" decoding="async" onError={() => setFailed(logo)} />
        </span>
      );
    }
  }

  const Sign = mark.kind === 'brand' || mark.kind === 'initials' ? null : SIGN[mark.kind];
  return (
    <span aria-hidden="true" title={'label' in mark ? mark.label : undefined} className={cn(base, 'bg-muted text-xs font-bold text-muted-foreground')}>
      {Sign ? <Sign className="size-1/2" /> : 'initials' in mark && mark.initials}
    </span>
  );
}
