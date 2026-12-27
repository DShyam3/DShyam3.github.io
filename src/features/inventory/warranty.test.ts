import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { InventoryRow } from './types';
import { daysLeft, daysUntil, endingWarranties } from './warranty';

const item = (name: string, warranty_ends_on: string | null, is_wishlist = false) =>
  ({ id: name, name, warranty_ends_on, is_wishlist }) as InventoryRow;

describe('warranties', () => {
  beforeAll(() => void vi.stubEnv('TZ', 'Europe/London'));
  afterAll(() => void vi.unstubAllEnvs());

  it('lists owned items ending today to 60 days ahead, soonest first', () => {
    const found = endingWarranties(
      [
        item('sixty', '2027-03-02'),
        item('sixty-one', '2027-03-03'),
        item('yesterday', '2026-12-31'),
        item('undated', null),
        item('wished', '2027-01-05', true),
        item('today', '2027-01-01'),
      ],
      new Date(2027, 0, 1, 23, 30),
    );
    expect(found.map(({ item: { name }, days }) => [name, days])).toEqual([['today', 0], ['sixty', 60]]);
  });

  it('counts whole days across a clock change', () => {
    expect(daysUntil('2026-10-26', new Date(2026, 9, 24, 0, 30))).toBe(2);
    expect(daysUntil('2026-10-25', new Date(2026, 9, 25, 23, 59))).toBe(0);
  });

  it('words what is left', () => {
    expect([0, 1, 12].map(daysLeft)).toEqual(['today', '1 day left', '12 days left']);
  });
});
