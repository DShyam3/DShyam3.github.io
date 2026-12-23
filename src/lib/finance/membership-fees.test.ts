import { describe, expect, it } from 'vitest';
import { membershipFees } from './membership-fees';
import type { Membership } from './types';

const held = (name: string, annualFee: number): Membership => ({ id: name, name, type: 'perks', status: '', annualFee });

describe('membershipFees', () => {
  it('lists the dearest first, then the free ones by name', () => {
    const { rows, total, free } = membershipFees([held('Zed', 0), held('Lounge', 75.5), held('Able', 0), held('Rail', 24.5)]);
    expect(rows.map(r => r.membership.name)).toEqual(['Lounge', 'Rail', 'Able', 'Zed']);
    expect(rows.map(r => r.share)).toEqual([75.5, 24.5, 0, 0]);
    expect([total, free]).toEqual([100, 2]);
  });

  it('adds up in pence', () => {
    expect(membershipFees([held('a', 0.1), held('b', 0.2)]).total).toBe(0.3);
  });

  it('gives a month to the penny', () => {
    expect(membershipFees([held('a', 35)]).rows[0].monthly).toBe(2.92);
  });

  it('shares nothing out when every one is free, or none is held', () => {
    expect(membershipFees([held('a', 0)])).toMatchObject({ total: 0, free: 1, rows: [{ share: 0, monthly: 0 }] });
    expect(membershipFees([])).toEqual({ total: 0, free: 0, rows: [] });
  });

  it('counts a fee below nothing as free', () => {
    expect(membershipFees([held('a', -10), held('b', 20)])).toMatchObject({ total: 20, free: 1 });
  });
});
