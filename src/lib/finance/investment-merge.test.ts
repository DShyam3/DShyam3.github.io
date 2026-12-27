import { describe, expect, it } from 'vitest';
import type { ImportedInvestmentActivity, ImportedInvestmentHolding } from './investment-import';
import { applyHoldingChanges, planInvestmentImport } from './investment-merge';
import type { InvestmentActivity, InvestmentHolding } from './types';

const held = (o: Partial<InvestmentHolding> = {}): InvestmentHolding =>
  ({ id: 'h', accountId: 'isa', name: 'Example Fund', ticker: 'EXMP', shares: 10, avgPrice: 100, currentPrice: 130, category: 'ETF', ...o });
const trade = (id: string, activityType: 'buy' | 'sell', quantity: number, occurredOn = '2026-05-01', unitPriceGbp: number | undefined = 100): ImportedInvestmentActivity =>
  ({ provider: 'trading212', activityType, occurredOn, name: 'Example Fund', ticker: 'EXMP', quantity, unitPriceGbp, sourceReference: id, sourceRow: 2 });
const saved = (t: ImportedInvestmentActivity): InvestmentActivity => ({ ...t, id: t.sourceReference, accountId: 'isa' });
const row = (o: Partial<ImportedInvestmentHolding> = {}): ImportedInvestmentHolding =>
  ({ name: 'Example Fund', ticker: 'EXMP', shares: 3, avgPrice: 2, currentPrice: 0, costBasisKnown: true, currentPriceKnown: false, category: 'Stock', sourceRows: [1], ...o });

const after = (holdings: InvestmentHolding[], before: ImportedInvestmentActivity[], trades: ImportedInvestmentActivity[], imported: ImportedInvestmentHolding[] = [], includesHeld = false) =>
  applyHoldingChanges(holdings, planInvestmentImport({ holdings, saved: before.map(saved), imported, trades, tradeId: t => t.sourceReference, accountId: 'isa', includesHeld }));

describe('a file of trades', () => {
  it('adds to a holding typed by hand, and keeps its price', () => {
    expect(after([held()], [], [trade('b', 'buy', 2, '2026-05-01', 160)])).toMatchObject([{ id: 'h', shares: 12, avgPrice: 110, currentPrice: 130, currentPriceKnown: true, category: 'ETF' }]);
  });
  it('adds to the trades saved from an earlier file', () => {
    expect(after([held()], [trade('a', 'buy', 10)], [trade('b', 'buy', 2, '2026-06-01', 160)])).toMatchObject([{ shares: 12, avgPrice: 110 }]);
  });
  it('changes nothing when the same trades come again', () => {
    const holdings = [held()];
    expect(after(holdings, [trade('a', 'buy', 10)], [trade('a', 'buy', 10)])).toEqual(holdings);
  });
  it('learns a cost the first import could not read, once and only then', () => {
    const blank = { ...trade('a', 'buy', 10), unitPriceGbp: undefined };
    const unknown = [held({ avgPrice: 0, costBasisKnown: false })];
    expect(after(unknown, [blank], [trade('a', 'buy', 10, '2026-05-01', 90)])).toMatchObject([{ id: 'h', shares: 10, avgPrice: 90, costBasisKnown: true, currentPrice: 130 }]);
    expect(after(unknown, [blank], [trade('a', 'buy', 10, '2026-05-01', 90), trade('b', 'buy', 10, '2026-06-01', 110)])).toMatchObject([{ shares: 20, avgPrice: 100, costBasisKnown: true }]);
    expect(after([held({ avgPrice: 70 })], [blank], [trade('a', 'buy', 10, '2026-05-01', 90)])).toEqual([held({ avgPrice: 70 })]);
    expect(after([held({ shares: 4, avgPrice: 0, costBasisKnown: false })], [blank], [trade('a', 'buy', 10, '2026-05-01', 90)])).toMatchObject([{ shares: 4, costBasisKnown: false }]);
    expect(after([], [blank], [trade('a', 'buy', 10, '2026-05-01', 90)])).toEqual([]);
  });
  it('does not count a typed holding twice when the file holds all its trades', () => {
    expect(after([held()], [], [trade('a', 'buy', 10), trade('b', 'buy', 2)], [], true)).toMatchObject([{ shares: 12 }]);
  });
  it('takes away a holding the file sells out of, and sells from a typed one', () => {
    expect(after([held()], [trade('a', 'buy', 10)], [trade('b', 'sell', 10, '2026-06-01')])).toEqual([]);
    expect(after([held()], [], [trade('b', 'sell', 4)])).toMatchObject([{ shares: 6, avgPrice: 100 }]);
  });
  it('puts an older file under a newer one', () => {
    expect(after([held({ shares: 1 })], [trade('s', 'sell', 5, '2026-06-01'), trade('b', 'buy', 1, '2026-07-01')], [trade('a', 'buy', 10, '2026-01-01')])).toMatchObject([{ shares: 6 }]);
  });
  it('keeps a known cost when a new trade has no price in pounds', () => {
    expect(after([held()], [], [{ ...trade('b', 'buy', 2), unitPriceGbp: undefined }])).toMatchObject([{ shares: 12, avgPrice: 100, costBasisKnown: true }]);
  });
  it('adds however much is bought, and to a figure the owner corrected', () => {
    expect(after([held()], [], [trade('b', 'buy', 12)])).toMatchObject([{ shares: 22 }]);
    expect(after([held({ shares: 6 })], [trade('a', 'buy', 10)], [trade('b', 'buy', 2, '2026-06-01')])).toMatchObject([{ shares: 8 }]);
  });
  it('finds a holding typed by its name alone, and gives it the ticker', () => {
    expect(after([held({ ticker: undefined })], [], [trade('b', 'buy', 2)])).toMatchObject([{ id: 'h', shares: 12, ticker: 'EXMP' }]);
  });
  it('asks only where the saved trades do not come to what is held', () => {
    const unsure = (shares: number) => planInvestmentImport({
      holdings: [held({ shares })], saved: [saved(trade('a', 'buy', 10))], imported: [], trades: [trade('b', 'buy', 2)], tradeId: t => t.sourceReference, accountId: 'isa', includesHeld: false,
    })[0]!.unsure;
    expect([unsure(10), unsure(12)]).toEqual([false, true]);
  });
  it('leaves a holding as it is when the file sells more than it bought', () => {
    const holdings = [held({ shares: 4 })];
    expect(after(holdings, [], [trade('a', 'buy', 12), trade('b', 'sell', 13, '2026-06-01')], [], true)).toEqual(holdings);
  });
  it('gives the same answer when the same change is saved again', () => {
    const changes = planInvestmentImport({ holdings: [], saved: [], imported: [row()], trades: [trade('b', 'buy', 3)], tradeId: t => t.sourceReference, accountId: 'isa', includesHeld: false });
    const once = applyHoldingChanges([], changes);
    expect(applyHoldingChanges(once, changes)).toEqual(once);
  });
  it('leaves another account alone and adds a new position', () => {
    const other = held({ id: 'o', accountId: 'other' });
    const result = after([other], [], [trade('b', 'buy', 3)], [row()]);
    expect(result[0]).toBe(other);
    expect(result[1]).toMatchObject({ accountId: 'isa', shares: 3, currentPriceKnown: false });
  });
});

describe('a file of balances', () => {
  it('updates by ticker, whatever category the name suggests, and keeps category and price', () => {
    expect(after([held()], [], [], [row()])).toMatchObject([{ id: 'h', shares: 3, avgPrice: 2, currentPrice: 130, currentPriceKnown: true, category: 'ETF' }]);
  });
  it('tells two apart by category when there is no ticker', () => {
    expect(after([held({ ticker: undefined })], [], [], [row({ ticker: undefined })])).toHaveLength(2);
  });
});
