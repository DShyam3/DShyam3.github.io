import { useContext, useState } from 'react';
import { ArrowLeftRight, Banknote, CreditCard, Percent, PiggyBank } from '@/components/ui/icons';
import { bankMark, logoKey, payeeMark } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { EmployerOrgsContext, payerLogo } from '../employer-logo';
import { bundledMerchantLogo } from '../merchant-logo-assets';
import { useMerchantLogos } from '../useMerchantLogos';

/** The one shape every Finance mark is cut to. Brand icons are full squares, and a circle clips their corners. */
export const MARK_SHAPE = 'rounded-[28%]';

const SIGN = { transfer: ArrowLeftRight, savings: PiggyBank, interest: Percent, cash: Banknote, card: CreditCard };

/**
 * The mark beside a payment: a brand's logo, the bank's for money that went to
 * no shop, an employer's from the About page, one the owner added, or quiet initials. Only logos carry colour, so they are what the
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
  const orgs = useContext(EmployerOrgsContext);
  // The logos that failed, not a flag: a list reuses this element for another shop.
  const [failed, setFailed] = useState<string[]>([]);
  const name = merchant?.trim() || fallbackName?.trim() || '';
  const payee = payeeMark(name, ownMoney);
  const wearsBank = !name || payee.kind === 'transfer' || payee.kind === 'savings' || payee.kind === 'interest' || payee.kind === 'card';
  const mark = bank && wearsBank ? bankMark(bank) : payee;
  const base = cn('grid size-9 shrink-0 place-items-center overflow-hidden', MARK_SHAPE, className);

  if (mark.kind === 'brand' || mark.kind === 'initials') {
    const logo = (mark.kind === 'brand' ? bundledMerchantLogo(mark.slug) : undefined) ?? logos.get(logoKey(mark));
    if (logo && !failed.includes(logo)) {
      // Drawn slightly past the tile's edge, since some icon files carry a thin white frame.
      return (
        <span aria-hidden="true" title={mark.label} className={cn(base, 'bg-white ring-1 ring-black/10 dark:ring-white/15')}>
          <img src={logo} alt="" className="no-outline size-full scale-105 object-contain" loading="lazy" decoding="async" onError={() => setFailed(list => [...list, logo])} />
        </span>
      );
    }
  }

  const employer = mark.kind === 'initials' ? payerLogo(mark.label, orgs) : null;
  if (employer && !failed.includes(employer)) {
    return (
      <span aria-hidden="true" className={cn(base, 'bg-white p-1 ring-1 ring-black/10 dark:ring-white/15')}>
        <img src={employer} alt="" className="no-outline size-full object-contain" loading="lazy" decoding="async" onError={() => setFailed(list => [...list, employer])} />
      </span>
    );
  }

  const Sign = mark.kind === 'brand' || mark.kind === 'initials' ? null : SIGN[mark.kind];
  return (
    <span aria-hidden="true" title={'label' in mark ? mark.label : undefined} className={cn(base, 'bg-muted text-xs font-bold text-muted-foreground [.bg-well_&]:bg-card')}>
      {Sign ? <Sign className="size-1/2" /> : 'initials' in mark && mark.initials}
    </span>
  );
}
