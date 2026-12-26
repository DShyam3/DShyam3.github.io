import { describe, expect, it } from 'vitest';
import { mergeImportedHoldingsAndActivities } from './finance-lazy-surfaces';
import type { InvestmentHolding } from './finance-types';

const held: InvestmentHolding = { id: 'h', accountId: 'isa', name: 'Example Fund', ticker: 'EXMP', shares: 1, avgPrice: 1, currentPrice: 1, category: 'ETF' };
const row = { name: 'Example Fund', shares: 3, avgPrice: 2, currentPrice: 0, costBasisKnown: true, currentPriceKnown: false, category: 'Stock' as const, sourceRows: [1] };
const merge = (ticker?: string) => mergeImportedHoldingsAndActivities([{ ...held, ticker }], [], [{ ...row, ticker }], [], 'isa', 'trading212').updated;

describe('importing a holding that is already there', () => {
  it('updates it by ticker, whatever category the name suggests, and keeps its category', () => {
    expect(merge('EXMP')).toMatchObject([{ id: 'h', shares: 3, category: 'ETF' }]);
  });
  it('still tells two apart by category when there is no ticker', () => {
    expect(merge()).toHaveLength(2);
  });
});
