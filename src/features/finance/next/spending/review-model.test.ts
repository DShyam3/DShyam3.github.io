import { describe, expect, it } from 'vitest';
import { logoKey, payeeMark } from '@/lib/finance/payee-mark';
import type { TransactionFix } from '@/lib/finance/tx-fixes';
import type { BankAccount, MockTransaction } from '../../finance-types';
import { OWN_MONEY } from './categories';
import { choicesFor, isFixToFiled, likeOf, logoPrompt, possibleTransfers, recentQuestions, refiles, rulesByUse, shopOfKey, shopsWithoutLogo, unfiledShops } from './review-model';

const tx = (id: string, amount: number, rest: Partial<MockTransaction> = {}): MockTransaction => ({
  id, date: '2026-12-10', amount, name: 'Harris Barbers', category: '', isReviewed: false, ...rest,
});
const none = new Set<string>();

describe('unfiledShops', () => {
  const rows = [
    tx('a', 22), tx('b', 22), tx('c', 5, { name: 'GB' }), tx('d', 9, { category: 'Fun' }), tx('e', 40, { name: 'Otter Tickets' }),
    tx('f', -12, { name: 'Harris Barbers' }),
  ];
  it('groups by shop and by which way the money went, and counts what it cannot name', () => {
    const { shops, payments, loose } = unfiledShops(rows, none, new Map([['a', 'Self care'], ['e', 'Fun']]));
    expect(shops.map(s => [s.key, s.count, s.total, s.guess])).toEqual([
      ['spend:harris barbers', 2, 44, 'Self care'], ['spend:otter tickets', 1, 40, 'Fun'], ['income:harris barbers', 1, 12, undefined],
    ]);
    expect([payments, loose]).toEqual([5, 1]);
  });
  it('leaves out rows answered elsewhere', () => {
    expect(unfiledShops(rows, new Set(['a', 'b', 'c', 'e', 'f']), new Map())).toEqual({ shops: [], payments: 0, loose: 0 });
  });
});

describe('what a shop can be filed as', () => {
  const shopOf = (...args: Parameters<typeof tx>) => unfiledShops([tx(...args)], none, new Map(), new Set(['card'])).shops[0]!;
  it('offers Friends for a person, either way the money went', () => {
    expect(shopOf('a', -20, { name: 'DOE J' })).toMatchObject({ guess: 'Friends', ids: ['a'], paysCard: false });
    expect(shopOf('a', 20, { name: 'To Jane Doe' }).guess).toBe('Friends');
    expect(shopOf('a', 20).guess).toBeUndefined();
  });
  it('offers Cashback for money-in cashback credits, including From Rewards, but not money-out', () => {
    expect(shopOf('a', -14.5, { name: 'Cashback Reward' }).guess).toBe('Cashback');
    expect(shopOf('a', -2.1, { name: 'From Rewards' }).guess).toBe('Cashback');
    expect(shopOf('a', 20, { name: 'Cashback' }).guess).toBeUndefined();
  });
  it('knows a payment to a card company, but not one made on a card', () => {
    const paid = shopOf('a', 300, { name: 'BARCLAYCARD', bankAccountId: 'main' });
    expect([paid.paysCard, likeOf(paid).guess]).toEqual([true, OWN_MONEY]);
    expect(choicesFor(paid, [{ name: 'Fun' }]).map(c => c.label ?? c.name)).toEqual(['Fun', 'Paying my credit card']);
    expect(shopOf('a', 300, { name: 'BARCLAYCARD', bankAccountId: 'card' }).paysCard).toBe(false);
    expect(shopOf('a', 3, { name: 'CREDIT CARD FEE' }).paysCard).toBe(false);
    expect(choicesFor(shopOf('a', -20), []).map(c => [c.label, c.group])).toEqual([['My own money', 'not income']]);
  });
});

describe('shopsWithoutLogo', () => {
  const rows = [
    tx('a', 5, { name: 'Three Greyhounds London' }), tx('b', 22), tx('c', 22, { name: 'HARRIS BARBERS 0042' }), tx('d', 9, { name: 'Tesco Stores 1' }),
    tx('e', 40, { name: 'To Jane Doe' }), tx('i', 40, { name: 'Transfer from Jane Doe' }), tx('j', 40, { name: 'MR J DOE' }), tx('f', 7, { name: 'Own Pot' }), tx('g', 3, { name: 'GB' }), tx('h', 4, { name: 'Greggs' }),
  ];
  const shops = shopsWithoutLogo(rows, new Set(['f']), (_, key) => key === 'tesco');
  it('lists what shows initials once each, most used first, and leaves out people and own money', () => {
    expect(shops).toEqual([
      { key: 'shop:harris-barbers', label: 'Harris Barbers', count: 2 },
      { key: 'greggs', label: 'Greggs', count: 1 },
      { key: 'shop:three-greyhounds', label: 'Three Greyhounds London', count: 1 },
    ]);
  });
  it('names a shop so that its logo is found again', () => {
    for (const { key, label } of shops) for (const name of [shopOfKey(key), label]) expect(logoKey(payeeMark(name))).toBe(key);
  });
  it('asks an agent with the names and nothing else from the ledger', () => {
    expect(logoPrompt(shops).trim().split('\n').slice(-3)).toEqual(['- Harris Barbers', '- Greggs', '- Three Greyhounds London']);
    expect(logoPrompt(shops)).not.toMatch(/£|2026|0042|payments?\b/);
  });
});

describe('possibleTransfers', () => {
  const accounts = [
    { id: 'every', name: 'Everyday', type: 'checking', issuer: 'One' }, { id: 'saver', name: 'Rainy day', type: 'checking', issuer: 'Two' },
  ] as BankAccount[];
  const rows = [
    tx('out', 451.37, { name: 'Moved money', accountId: 'every', category: 'Other' }),
    tx('in', -451.37, { name: 'Received', accountId: 'saver', category: 'Other', date: '2026-12-11' }),
    tx('leg', 80, { name: 'TRANSFER TO A N OTHER', accountId: 'every', category: 'Other', date: '2026-10-01' }),
  ];
  const answered = { pairs: none, legs: none, dismissed: none };
  it('says why, and asks about each row once', () => {
    const { rows: found, ids } = possibleTransfers(rows, accounts, answered);
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({ outId: 'out', inId: 'in', amount: 451.37 });
    expect(found[0]!.why).toMatch(/^Same amount, a day apart/);
    expect(found[1]).toMatchObject({ outId: 'leg', amount: 80, why: 'Name says transfer' });
    expect(found[1]!.inId).toBeUndefined();
    expect([...ids].sort()).toEqual(['in', 'leg', 'out']);
  });
  it('drops what is already answered', () => {
    expect(possibleTransfers(rows, accounts, { ...answered, pairs: new Set(['out', 'in']), legs: new Set(['leg']) }).rows).toEqual([]);
  });
});

describe('refiles', () => {
  const fix = (id: string, from: string, amount = 13.7): TransactionFix => ({
    kind: 'category_fix', fingerprint: id, transactionId: id, merchantName: 'City Rail', amount, date: '2026-12-01', fromCategory: from, toCategory: 'Transport', confidence: 1,
  });
  it('joins the same change to the same shop, and leaves unfiled payments to No category', () => {
    const [only, ...others] = refiles([fix('a', 'Travel'), fix('b', 'Travel'), fix('c', 'Uncategorised')]);
    expect(others).toEqual([]);
    expect(only).toMatchObject({ shop: 'City Rail', from: 'Travel', to: 'Transport', total: 27.4 });
    expect(only!.fixes).toHaveLength(2);
    expect(isFixToFiled(fix('c', 'Uncategorised'))).toBe(false);
  });
});

describe('rulesByUse', () => {
  it('counts a payment for the first rule that matches it', () => {
    const rules = [
      { id: '1', merchant_pattern: 'harris barbers', category: 'Self care' }, { id: '2', merchant_pattern: 'harris', category: 'Other' },
    ];
    expect(rulesByUse([tx('a', 1), tx('b', 1), tx('c', 1, { name: 'Harris Tweed' })], rules).map(r => [r.rule.id, r.used])).toEqual([['1', 2], ['2', 1]]);
  });
});

describe('recentQuestions', () => {
  const dated = [{ id: 'old', date: '2021-03-01' }, { id: 'edge', date: '2026-12-09' }, { id: 'before', date: '2026-12-08' }, { id: 'new', date: '2026-12-22' }];
  const move = (key: string, outId?: string, inId?: string) => ({ key, outId, inId, amount: 5, why: '' });
  const shop = (key: string, latest: string) => ({ key, latest, pattern: key, label: key, direction: 'spend' as const, count: 2, total: 5, example: key, ids: [], paysCard: false });

  it('asks about the days since only, and counts the rest', () => {
    const asked = recentQuestions([move('a', 'old'), move('b', undefined, 'edge'), move('c', 'before', 'new')], [shop('x', '2026-12-08'), shop('y', '2026-12-09')], dated, '2026-12-09');
    expect(asked.rows.map(row => row.key)).toEqual(['b', 'c']);
    expect(asked.shops.map(s => s.key)).toEqual(['y']);
    expect(asked.older).toBe(2);
  });
  it('has nothing to ask of nothing', () => {
    expect(recentQuestions([], [], [], '2026-12-09')).toEqual({ rows: [], shops: [], older: 0 });
  });
});
