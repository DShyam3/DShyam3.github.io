import { describe, expect, it } from 'vitest';
import { applyTransactionNetting, findRefundCandidates } from './tx-netting';

describe('findRefundCandidates', () => {
  it('matches an exact refund from the same merchant within 60 days', () => {
    const candidates = findRefundCandidates([
      { id: 'buy', name: 'Target Online Shopping', amount: 154.5, date: '2026-11-23' },
      { id: 'ref', name: 'Target Online Shopping Refund', amount: -154.5, date: '2026-11-29' },
    ]);
    expect(candidates).toEqual([
      {
        parentTransactionId: 'buy',
        inflowTransactionId: 'ref',
        merchantName: 'Target Online Shopping',
        parentAmount: 154.5,
        refundAmount: 154.5,
        daysApart: 6,
        exactAmount: true,
      },
    ]);
  });

  it('matches a partial refund but rejects inflows larger than the original spend', () => {
    const candidates = findRefundCandidates([
      { id: 'buy', name: 'ASOS', amount: 80, date: '2026-11-01' },
      { id: 'partial', name: 'ASOS', amount: -35, date: '2026-11-10' },
      { id: 'too-big', name: 'ASOS', amount: -90, date: '2026-11-12' },
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.inflowTransactionId).toBe('partial');
    expect(candidates[0]!.exactAmount).toBe(false);
  });

  it('ignores refunds outside the 60-day window or before the purchase', () => {
    const candidates = findRefundCandidates([
      { id: 'buy', name: 'John Lewis', amount: 50, date: '2026-08-01' },
      { id: 'before', name: 'John Lewis', amount: -50, date: '2026-07-31' },
      { id: 'late', name: 'John Lewis', amount: -50, date: '2026-10-15' },
    ]);
    expect(candidates).toEqual([]);
  });

  it('skips rows listed in excludedIds', () => {
    const candidates = findRefundCandidates(
      [
        { id: 'buy', name: 'Amazon', amount: 42, date: '2026-11-01' },
        { id: 'ref', name: 'Amazon', amount: -42, date: '2026-11-03' },
      ],
      new Set(['ref']),
    );
    expect(candidates).toEqual([]);
  });
});

describe('applyTransactionNetting', () => {
  it('drops fully refunded purchases and their refund inflow without mutating inputs', () => {
    const input = [
      { id: 'buy', amount: 154.5 },
      { id: 'ref', amount: -154.5 },
      { id: 'coffee', amount: 4.5 },
    ];
    const result = applyTransactionNetting(input, [
      { parentTransactionId: 'buy', inflowTransactionId: 'ref' },
    ]);
    expect(result).toEqual([{ id: 'coffee', amount: 4.5 }]);
    expect(input[0]!.amount).toBe(154.5);
  });

  it('nets multiple friend reimbursements against a single dinner outflow', () => {
    const result = applyTransactionNetting(
      [
        { id: 'dinner', amount: 120 },
        { id: 'f1', amount: -30 },
        { id: 'f2', amount: -30 },
        { id: 'f3', amount: -30 },
      ],
      [
        { parentTransactionId: 'dinner', inflowTransactionId: 'f1' },
        { parentTransactionId: 'dinner', inflowTransactionId: 'f2' },
        { parentTransactionId: 'dinner', inflowTransactionId: 'f3' },
      ],
    );
    expect(result).toEqual([{ id: 'dinner', amount: 30, bankAmount: 120 }]);
  });

  it('keeps the price before a refund, but not before a share paid back', () => {
    const rows = [{ id: 'sub', amount: 18 }, { id: 'half', amount: -9 }, { id: 'back', amount: -4 }];
    const share = { parentTransactionId: 'sub', inflowTransactionId: 'half', kind: 'reimbursement' as const };
    const refund = { parentTransactionId: 'sub', inflowTransactionId: 'back', kind: 'refund' as const };
    expect(applyTransactionNetting(rows, [share])[0]).toEqual({ id: 'sub', amount: 9, bankAmount: 18 });
    expect(applyTransactionNetting(rows, [share, refund])).toEqual([{ id: 'sub', amount: 5, chargedAmount: 9, bankAmount: 18 }]);
  });
});

describe('a shop whose reference changes each time', () => {
  const found = (buy: string, back: string) => findRefundCandidates([
    { id: 'buy', name: buy, amount: 20, date: '2026-11-01' }, { id: 'ref', name: back, amount: -20, date: '2026-11-05' },
  ]).length;
  it('pairs a refund with its purchase', () => {
    expect(found('AMZNMktplace*AB12CD34', 'AMZNMktplace*ZX98YW76')).toBe(1);
    expect(found('CORNER SHOP 0012345', 'CORNER SHOP REFUND 0098765')).toBe(1);
  });
  it('still keeps two shops, and two names that are only references, apart', () => {
    expect(found('CORNER SHOP 0012345', 'HIGH STREET SHOP 0012345')).toBe(0);
    expect(found('A1B2C3', 'D4E5F6')).toBe(0);
  });
});
