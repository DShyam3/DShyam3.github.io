import type { Membership } from './types';

export interface MembershipFee {
  membership: Membership;
  /** Pounds a month, to the penny. */
  monthly: number;
  /** Percent of all the fees. */
  share: number;
}

/** What memberships cost a year: dearest first, then the free ones by name. */
export const membershipFees = (memberships: readonly Membership[]): { total: number; free: number; rows: MembershipFee[] } => {
  const pence = (m: Membership) => Math.max(0, Math.round(m.annualFee * 100));
  const total = memberships.reduce((sum, m) => sum + pence(m), 0);
  return {
    total: total / 100,
    free: memberships.filter(m => pence(m) === 0).length,
    rows: [...memberships]
      .sort((a, b) => pence(b) - pence(a) || a.name.localeCompare(b.name))
      .map(m => ({ membership: m, monthly: Math.round(pence(m) / 12) / 100, share: total > 0 ? (pence(m) / total) * 100 : 0 })),
  };
};
