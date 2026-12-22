import { describe, expect, it } from 'vitest';
import { hideFingerprint } from './people';
import { merchantRemainder, merchantSpendByYear, spendYears, type MerchantSpendRow } from './merchant-spend';

let n = 0;
const row = (date: string, amount: number, merchant: string, category = 'Groceries'): MerchantSpendRow => ({
  id: `t${++n}`, date, amount, merchant, name: merchant, category,
});

describe('merchantSpendByYear', () => {
  it('returns zeros for empty input', () => {
    expect(merchantSpendByYear([], 2026)).toEqual({
      year: 2026, merchants: [], total: 0, previousTotal: 0, merchantCount: 0, peopleSpend: 0, peopleCount: 0,
      peopleVisits: 0, allSpend: 0, peopleSharePercent: 0,
    });
  });

  it('leaves person payments out of merchants and counts them as people spend', () => {
    const person = (date: string, amount: number, name: string, accountId?: string): MerchantSpendRow =>
      ({ id: `p${++n}`, date, amount, name, category: 'Transfers', ...(accountId ? { accountId } : {}) });
    const r = merchantSpendByYear([
      person('2026-02-01', 20, 'To Jane Smith'), person('2026-03-01', 5.5, 'To Jane Smith - lunch'),
      person('2026-04-01', 10, 'To Jo Park'), person('2025-04-01', 99, 'To Jane Smith'),
      row('2026-05-01', 40, 'Tesco Stores 2891'),
    ], 2026);
    expect(r.peopleSpend).toBe(35.5);
    expect(r.peopleCount).toBe(2);
    expect(r.merchants.map(m => m.spend)).toEqual([40]);
    expect(r.total).toBe(40);
    expect(r.merchants[0].previousSpend).toBe(0);
    expect(r.previousTotal).toBe(0);
  });

  it('follows the card rule: bank-format names do not parse as people on a card account', () => {
    const cardRow: MerchantSpendRow = { id: 'c1', date: '2026-01-05', amount: 12, name: 'PARK J Flights', category: 'Travel', accountId: 'card1' };
    const cards = new Set(['card1']);
    expect(merchantSpendByYear([cardRow], 2026, cards).peopleSpend).toBe(0);
    expect(merchantSpendByYear([cardRow], 2026, cards).merchantCount).toBe(1);
    expect(merchantSpendByYear([cardRow], 2026).peopleSpend).toBe(12);
    expect(merchantSpendByYear([{ ...cardRow, accountId: undefined, bankAccountId: 'card1' }], 2026, cards).peopleSpend).toBe(0);
  });

  it('handles a single row', () => {
    const r = merchantSpendByYear([row('2026-03-01', 12.5, 'Tesco Stores 2891')], 2026);
    expect(r.merchantCount).toBe(1);
    expect(r.merchants[0]).toMatchObject({
      spend: 12.5, visits: 1, average: 12.5, lastDate: '2026-03-01',
      previousSpend: 0, changePercent: null, sharePercent: 100,
    });
  });

  it('sums gross spend pence-exact, ignoring negative rows', () => {
    const r = merchantSpendByYear([
      row('2026-01-01', 0.1, 'Shop'), row('2026-01-02', 0.2, 'Shop'), row('2026-02-01', -0.1, 'Shop'),
    ], 2026);
    expect(r.merchants[0]).toMatchObject({ spend: 0.3, visits: 2, average: 0.15 });
  });

  it('leaves spend unchanged by a negative row on a shop slug (employer that is also a brand)', () => {
    const r = merchantSpendByYear([row('2026-01-01', 10, 'Tesco'), row('2026-01-25', -3000, 'Tesco', 'Income')], 2026);
    expect(r.merchants[0]).toMatchObject({ spend: 10, visits: 1 });
    expect(r.total).toBe(10);
  });

  it('drops a payer with only negative rows', () => {
    const r = merchantSpendByYear([row('2026-01-01', -15, 'Shop')], 2026);
    expect(r.merchants).toEqual([]);
  });

  it('excludes an income-only payer', () => {
    const r = merchantSpendByYear([row('2026-01-25', -3000, 'Acme Payroll', 'Income'), row('2026-01-02', 5, 'Cafe')], 2026);
    expect(r.merchants.map(m => m.slug)).toEqual(['cafe']);
    expect(r.total).toBe(5);
  });

  it('groups spellings of one merchant and sorts by net desc then label', () => {
    const r = merchantSpendByYear([
      row('2026-01-01', 10, 'TESCO STORES 1'), row('2026-01-05', 5, 'Tesco Stores'),
      row('2026-01-03', 15, 'Boots'), row('2026-01-04', 20, 'Argos'),
    ], 2026);
    expect(r.merchants.map(m => [m.spend])).toEqual([[20], [15], [15]]);
    expect(r.merchants[0].label).toBe('Argos');
    expect(r.merchants[1].label).toBe('Boots');
    expect(r.merchants[2]).toMatchObject({ visits: 2, lastDate: '2026-01-05' });
  });

  it('falls back to name and skips rows with neither', () => {
    const noMerchant: MerchantSpendRow = { id: 'x', date: '2026-01-01', amount: 4, merchant: '', name: 'Corner Shop', category: '' };
    const blank: MerchantSpendRow = { id: 'y', date: '2026-01-01', amount: 4, merchant: '', name: '', category: '' };
    const r = merchantSpendByYear([noMerchant, blank], 2026);
    expect(r.merchantCount).toBe(1);
    expect(r.merchants[0].topCategory).toBe('Other');
  });

  it('picks the top category by spend, ties by name asc', () => {
    const r = merchantSpendByYear([
      row('2026-01-01', 10, 'Amazon', 'Shopping'), row('2026-01-02', 10, 'Amazon', 'Books'),
      row('2026-01-03', 1, 'Amazon', 'Zed'),
    ], 2026);
    expect(r.merchants[0].topCategory).toBe('Books');
  });

  it('computes change against the previous year', () => {
    const r = merchantSpendByYear([row('2025-06-01', 100, 'Gym'), row('2026-06-01', 150, 'Gym')], 2026);
    expect(r.merchants[0]).toMatchObject({ previousSpend: 100, changePercent: 50 });
    expect(r.previousTotal).toBe(100);
  });

  it('gives null change when there was no previous spend', () => {
    const neg = merchantSpendByYear([row('2025-07-01', -10, 'Gym'), row('2026-06-01', 50, 'Gym')], 2026);
    expect(neg.merchants[0]).toMatchObject({ previousSpend: 0, changePercent: null });
    expect(neg.previousTotal).toBe(0);
  });

  it('counts previousTotal for merchants absent this year', () => {
    const r = merchantSpendByYear([row('2025-01-01', 40, 'Old Shop'), row('2026-01-01', 5, 'New Shop')], 2026);
    expect(r.previousTotal).toBe(40);
  });

  it('ignores invalid dates and other years', () => {
    const r = merchantSpendByYear([
      row('2026-02-30', 99, 'Shop'), row('nope', 99, 'Shop'), row('2024-01-01', 99, 'Shop'), row('2026-12-31', 1, 'Shop'),
    ], 2026);
    expect(r.total).toBe(1);
  });

  it('respects calendar-year boundaries', () => {
    const r = merchantSpendByYear([row('2025-12-31', 10, 'Shop'), row('2026-01-01', 20, 'Shop')], 2026);
    expect(r.merchants[0]).toMatchObject({ spend: 20, previousSpend: 10, changePercent: 100 });
  });

  it('computes shares of the total', () => {
    const r = merchantSpendByYear([row('2026-01-01', 75, 'A'), row('2026-01-01', 25, 'B')], 2026);
    expect(r.merchants.map(m => m.sharePercent)).toEqual([75, 25]);
  });

  it('shares are of all spending: merchants plus people', () => {
    const r = merchantSpendByYear([
      row('2026-01-01', 60, 'A'), row('2026-01-01', 20, 'B'),
      { id: 'pp1', date: '2026-02-01', amount: 20, name: 'To Jane Smith', category: 'Transfers' },
    ], 2026);
    expect(r.total + r.peopleSpend).toBe(100);
    expect(r.merchants.map(m => m.sharePercent)).toEqual([60, 20]);
  });

  it('a payee hidden on the People page stays a merchant', () => {
    const rows: MerchantSpendRow[] = [
      { id: 'h1', date: '2026-02-01', amount: 20, name: 'To Jane Smith', category: 'Transfers' },
      { id: 'h2', date: '2026-03-01', amount: 10, name: 'To Jo Park', category: 'Transfers' },
    ];
    const r = merchantSpendByYear(rows, 2026, undefined, new Set([hideFingerprint('SMITH J')]));
    expect(r.peopleSpend).toBe(10);
    expect(r.peopleCount).toBe(1);
    expect(r.total).toBe(20);
    expect(r.merchantCount).toBe(1);
  });
});

describe('merchantSpendByYear: all years and to date', () => {
  const person = (date: string, amount: number): MerchantSpendRow =>
    ({ id: `a${++n}`, date, amount, name: 'To Jane Smith', category: 'Transfers' });

  it("'all' counts every year up to today, with no previous period", () => {
    const r = merchantSpendByYear([
      row('2024-03-01', 10, 'Gym'), row('2025-03-01', 20, 'Gym'), row('2026-03-01', 30, 'Gym'),
      row('2026-07-02', 99, 'Gym'), person('2024-05-01', 15), person('2026-05-01', 25),
    ], 'all', undefined, undefined, '2026-07-01');
    expect(r).toMatchObject({
      year: 'all', total: 60, previousTotal: 0, peopleSpend: 40, peopleVisits: 2, peopleCount: 1,
      allSpend: 100, peopleSharePercent: 40,
    });
    expect(r.merchants[0]).toMatchObject({ visits: 3, previousSpend: 0, changePercent: null, sharePercent: 60 });
  });

  it('cuts the previous year to the same day while the year is under way', () => {
    const rows = [
      row('2025-07-15', 100, 'Gym'), row('2025-07-16', 50, 'Gym'), row('2026-07-01', 150, 'Gym'),
      person('2025-01-01', 5),
    ];
    const r = merchantSpendByYear(rows, 2026, undefined, undefined, '2026-07-15');
    expect(r).toMatchObject({ previousTotal: 100, peopleVisits: 0 });
    expect(r.merchants[0]).toMatchObject({ previousSpend: 100, changePercent: 50 });
    expect(merchantSpendByYear(rows, 2026).previousTotal).toBe(150);
    expect(merchantSpendByYear(rows, 2026, undefined, undefined, '2027-07-15').previousTotal).toBe(150);
  });

  it('reads 29 Feb as 28 Feb a year before', () => {
    const r = merchantSpendByYear(
      [row('2027-02-28', 10, 'Gym'), row('2027-03-01', 20, 'Gym'), row('2028-02-29', 10, 'Gym')],
      2028, undefined, undefined, '2028-02-29',
    );
    expect(r.previousTotal).toBe(10);
  });

  it('a refund row does not add a visit or spend over all years', () => {
    const r = merchantSpendByYear([row('2025-01-01', 10, 'Shop'), row('2026-01-01', -4, 'Shop')], 'all');
    expect(r.merchants[0]).toMatchObject({ spend: 10, visits: 1 });
  });

  it('adds up the merchants below the shown rows, in pence', () => {
    const r = merchantSpendByYear(
      [row('2026-01-01', 1, 'Aa'), row('2026-01-01', 0.2, 'Bb'), row('2026-01-01', 0.1, 'Cc'), person('2026-01-01', 0.7)],
      2026,
    );
    expect(merchantRemainder(r, 1)).toEqual({ count: 2, visits: 2, spend: 0.3, sharePercent: 15 });
    expect(merchantRemainder(r, 10)).toEqual({ count: 0, visits: 0, spend: 0, sharePercent: 0 });
  });
});

describe('spendYears', () => {
  it('lists years with money out, newest first', () => {
    expect(spendYears([
      row('2024-01-01', 1, 'A'), row('2026-01-01', 1, 'A'), row('2025-01-01', -5, 'B'), row('bad', 1, 'A'),
    ], '2026-12-31')).toEqual([2026, 2024]);
  });
  it('skips rows dated after today', () => {
    expect(spendYears([row('2062-01-01', 1, 'A'), row('2026-01-01', 1, 'A'), row('2026-06-02', 1, 'A')], '2026-06-01')).toEqual([2026]);
  });
  it('is empty for no rows', () => expect(spendYears([], '2026-06-01')).toEqual([]));
});
