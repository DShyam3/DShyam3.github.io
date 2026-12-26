import { describe, expect, it } from 'vitest';
import { applyPortfolio, type Trading212Portfolio } from './trading212-portfolio';
import type { InvestmentHolding } from './types';

const holding = (over: Partial<InvestmentHolding>): InvestmentHolding => ({
  id: 'h', accountId: 'isa', name: 'Example', ticker: 'EXMP', shares: 1, avgPrice: 1, currentPrice: 1, category: 'ETF', ...over,
});
const position = (over: Partial<Trading212Portfolio['positions'][number]>): Trading212Portfolio['positions'][number] => ({
  name: 'Example Fund', ticker: 'EXMP', shares: 4, avgPrice: 20, currentPrice: 25, kind: 'ETF', ...over,
});

describe('applyPortfolio', () => {
  it('updates, adds and removes in one account and leaves the others as they are', () => {
    const elsewhere = holding({ id: 'other', accountId: 'pension', ticker: 'EXMP' });
    const noAccount = holding({ id: 'loose', accountId: undefined, ticker: 'LOOSE' });
    const change = applyPortfolio(
      [elsewhere, noAccount, holding({ id: 'kept', ticker: 'exmp ' }), holding({ id: 'sold', ticker: 'GONE' })],
      'isa',
      { cash: 1, positions: [position({ ticker: 'NEWX', shares: 100, kind: 'Stock' }), position({})] },
    );
    expect(change.holdings[0]).toBe(elsewhere);
    expect(change.holdings[1]).toBe(noAccount);
    expect(change.held.map(({ holding: h, isNew }) => [h.ticker, h.shares, h.category, isNew])).toEqual([['NEWX', 100, 'Stock', true], ['EXMP', 4, 'ETF', false]]);
    expect(change.held[1]!.holding).toMatchObject({ id: 'kept', avgPrice: 20, currentPrice: 25, costBasisKnown: true, currentPriceKnown: true });
    expect(change.gone.map(h => h.id)).toEqual(['sold']);
    expect(change.holdings).toHaveLength(4);
  });

  it('takes over a holding of the same ticker that has no account, unless the account has its own', () => {
    const loose = holding({ id: 'loose', accountId: undefined });
    const portfolio = { cash: 0, positions: [position({})] };
    expect(applyPortfolio([loose], 'isa', portfolio).holdings).toMatchObject([{ id: 'loose', accountId: 'isa', shares: 4 }]);
    expect(applyPortfolio([loose, holding({ id: 'own' })], 'isa', portfolio).holdings).toMatchObject([{ id: 'loose', accountId: undefined }, { id: 'own' }]);
  });

  it('keeps the last price and the kind when neither came', () => {
    const { held } = applyPortfolio([holding({ currentPrice: 9 })], 'isa', { cash: 0, positions: [position({ currentPrice: null, kind: null })] });
    expect(held[0]!.holding).toMatchObject({ currentPrice: 9, currentPriceKnown: true, category: 'ETF' });
  });

  it('calls a new holding with no price unknown, not worth nothing', () => {
    const { held } = applyPortfolio([], 'isa', { cash: 0, positions: [position({ currentPrice: null, kind: null })] });
    expect(held[0]!.holding).toMatchObject({ currentPriceKnown: false, category: 'Other' });
  });

  it('replaces a second row of the same ticker, and one with no ticker', () => {
    const change = applyPortfolio([holding({ id: 'a' }), holding({ id: 'b' }), holding({ id: 'c', ticker: undefined })], 'isa', { cash: 0, positions: [position({})] });
    expect(change.holdings.map(h => h.id)).toEqual(['a']);
    expect(change.gone.map(h => h.id)).toEqual(['b', 'c']);
  });

  it('empties the account when nothing is held', () => {
    expect(applyPortfolio([holding({})], 'isa', { cash: 5, positions: [] })).toMatchObject({ holdings: [], held: [], gone: [{ id: 'h' }] });
  });
});
