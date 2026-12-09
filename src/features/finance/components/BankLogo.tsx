import { resolveMerchant } from '@/lib/finance';
import { useMerchantLogos } from '../useMerchantLogos';
import { MerchantAvatar } from './MerchantAvatar';

// The normaliser drops digits, so the issuer `Trading 212` arrives as `trading`.
// Mapped here, for issuers only: as a directory alias it would put the broker's
// mark on every merchant whose name starts with "Trading".
const ISSUER_SLUGS: Record<string, string> = { trading: 'trading212' };

/**
 * A bank's mark, from the same self-hosted cache as merchant logos, so the
 * browser never asks a bank's or TrueLayer's CDN for anything (SECURITY.md,
 * "Merchant logos"). Initials stand in until the cache holds the brand.
 */
export function BankLogo({ name, className }: { name: string; className?: string }) {
  const logos = useMerchantLogos();
  if (!name.trim()) return null;
  const { slug } = resolveMerchant(name);
  return (
    <MerchantAvatar
      merchant={name}
      isIncome={false}
      cachedLogo={logos.get(ISSUER_SLUGS[slug] ?? slug)}
      className={className}
    />
  );
}
