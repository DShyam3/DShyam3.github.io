import { describe, expect, it } from 'vitest';
import { costPerUse } from './cost-per-use';

describe('costPerUse', () => {
  it('divides the price by the uses, to the nearest penny', () => {
    expect([costPerUse(50, 12), costPerUse(50, 1), costPerUse(0.29, 2)]).toEqual([4.17, 50, 0.15]);
  });

  it('says nothing without a price or a use', () => {
    expect([costPerUse(50, 0), costPerUse(null, 3), costPerUse(0, 3)]).toEqual([null, null, null]);
  });
});
