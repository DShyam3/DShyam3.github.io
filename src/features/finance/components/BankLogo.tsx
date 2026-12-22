import { MerchantAvatar } from './MerchantAvatar';

/**
 * A bank's mark, from the same self-hosted cache as merchant logos, so the
 * browser never asks a bank's or TrueLayer's CDN for anything (SECURITY.md,
 * "Merchant logos"). Initials stand in until the cache holds the brand.
 */
export function BankLogo({ name, className }: { name: string; className?: string }) {
  return name.trim() ? <MerchantAvatar bank={name} className={className} /> : null;
}
