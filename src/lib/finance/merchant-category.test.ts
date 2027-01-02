import { describe, expect, it } from 'vitest';
import { createDefaultBudgetCategories } from '@/features/finance/finance-defaults';
import { transactionRow } from '@/features/finance/finance-rows';
import {
  applyReadTimeCategories,
  merchantCategoryFor,
  merchantPatternFor,
  unfiledMerchants,
  type DirectoryCategory,
} from './merchant-category';
import type { MockTransaction } from './types';

const tx = (over: Partial<MockTransaction> & { id: string; name: string }): MockTransaction => ({
  category: 'Uncategorised',
  amount: 10,
  date: '2026-11-01',
  isReviewed: false,
  ...over,
});

describe('merchantCategoryFor', () => {
  it('files brands by the bank\'s spelling', () => {
    expect(merchantCategoryFor('TESCO STORES 2080 BASINGSTOKE GB')).toBe('Food & Drink');
    expect(merchantCategoryFor('LIDL GB BASINGSTOKBASINGSTOKE')).toBe('Food & Drink');
    expect(merchantCategoryFor('PAYPAL *TRAINLINE 35314369001')).toBe('Transportation');
    expect(merchantCategoryFor('UBER *TRIP AMSTERDAM NL')).toBe('Transportation');
    expect(merchantCategoryFor('Uber Eats')).toBe('Food & Drink');
    expect(merchantCategoryFor('Apple / iTunes')).toBe('Subscriptions');
    expect(merchantCategoryFor('O2 - D23219689')).toBe('Home');
  });

  it('files a supermarket forecourt as fuel, not food', () => {
    expect(merchantCategoryFor('SAINSBURYS PETROL ALPHINGTON RD GB')).toBe('Transportation');
    expect(merchantCategoryFor('Morrisons Petrol')).toBe('Transportation');
    expect(merchantCategoryFor('COSTCO PFS READING GB')).toBe('Transportation');
    expect(merchantCategoryFor('COSTCO WHOLESALE #114 READING GB')).toBe('Food & Drink');
  });

  it('files brands that have no logo entry', () => {
    expect(merchantCategoryFor('LUL TICKET MACHINE CANARY WHARF GB')).toBe('Transportation');
    expect(merchantCategoryFor('Specsavers - D1572403')).toBe('Self Care');
    expect(merchantCategoryFor('CLUB LLOYDS FEE')).toBe('Other');
  });

  it('leaves a brand\'s bank, network, bookmaker and venues alone', () => {
    for (const raw of ['TESCO BANK', 'TESCO MOBILE', 'SAINSBURYS BANK', 'ASDA MONEY', 'SKY BETTING', 'O2 ACADEMY BRIXTON', 'SAINSBURYS CASH WITHDRAWAL']) {
      expect(merchantCategoryFor(raw), raw).toBeNull();
    }
  });

  it('files an everyday-word brand only when nothing else follows its name', () => {
    for (const raw of ['THREE HORSESHOES PUB', 'APPLE TREE CAFE', 'BOLT TATTOO', 'STEAM ROOM SPA', 'SKY GARDEN']) {
      expect(merchantCategoryFor(raw), raw).toBeNull();
    }
    expect(merchantCategoryFor('Apple')).toBe('Subscriptions');
    expect(merchantCategoryFor('Apple.Com/Bill')).toBe('Subscriptions');
    expect(merchantCategoryFor('BOLT EU O 2611')).toBe('Transportation');
    expect(merchantCategoryFor('Vue Cinemas')).toBe('Entertainment');
    expect(merchantCategoryFor('STEAM PURCHASE')).toBe('Entertainment');
  });

  it('leaves banks, brokers, people and unknown shops alone', () => {
    expect(merchantCategoryFor('AMERICAN EXPRESS')).toBeNull();
    expect(merchantCategoryFor('TRADING 212 UK G T212 Acc ID 205294')).toBeNull();
    expect(merchantCategoryFor('To Jane Doe')).toBeNull();
    expect(merchantCategoryFor('Skiving Scholar')).toBeNull();
    expect(merchantCategoryFor('')).toBeNull();
  });

  it('only names groups the default budget has', () => {
    const groups = new Set(createDefaultBudgetCategories().map(c => c.name));
    const used: DirectoryCategory[] = ['Food & Drink', 'Shopping', 'Transportation', 'Travel', 'Entertainment', 'Subscriptions', 'Home', 'Self Care', 'Other'];
    for (const name of used) expect(groups.has(name), name).toBe(true);
  });
});

describe('applyReadTimeCategories', () => {
  it('fills rows with no category, the old Wants and Needs buckets included', () => {
    const out = applyReadTimeCategories([
      tx({ id: 'a', name: 'TESCO STORES 2080', category: 'Wants' }),
      tx({ id: 'b', name: 'Netflix', category: 'Needs' }),
      tx({ id: 'c', name: 'Greggs', category: '' }),
    ], []);
    expect(out.map(t => t.category)).toEqual(['Food & Drink', 'Subscriptions', 'Food & Drink']);
    expect(out.map(t => t.storedCategory)).toEqual(['Wants', 'Needs', '']);
  });

  it('keeps a real category and a person\'s edit', () => {
    const out = applyReadTimeCategories([
      tx({ id: 'a', name: 'TESCO', category: 'Gifts' }),
      tx({ id: 'b', name: 'TESCO', category: 'Wants', userModified: true }),
      tx({ id: 'c', name: 'Skiving Scholar', category: 'Wants' }),
    ], []);
    expect(out.map(t => t.category)).toEqual(['Gifts', 'Wants', 'Uncategorised']);
    expect(out.map(t => t.storedCategory)).toEqual([undefined, undefined, 'Wants']);
  });

  it('shows every unfiled label under one name, and leaves a blank blank', () => {
    const out = applyReadTimeCategories(
      ['Wants', 'needs', 'General', 'To review', 'Uncategorised', ''].map((category, i) => tx({ id: String(i), name: 'Skiving Scholar', category })),
      [],
    );
    expect(out.map(t => t.category)).toEqual(['Uncategorised', 'Uncategorised', 'Uncategorised', 'Uncategorised', 'Uncategorised', '']);
    // Shown, not saved.
    expect(transactionRow(out[0]!, 'p').category).toBe('Wants');
  });

  it('lets a rule win over the brand list, and over a row reviewed while unfiled', () => {
    const out = applyReadTimeCategories([
      tx({ id: 'a', name: 'TESCO STORES', category: 'Wants', isReviewed: true }),
    ], [{ id: 'r', merchant_pattern: 'tesco', category: 'Gifts' }]);
    expect(out[0]).toMatchObject({ category: 'Gifts', storedCategory: 'Wants' });
  });

  it('hands back the same object for a row it does not change', () => {
    const row = tx({ id: 'a', name: 'Skiving Scholar', category: 'Uncategorised' });
    expect(applyReadTimeCategories([row], [])[0]).toBe(row);
  });

  it('is shown, not saved: the row keeps its own category until a person edits it', () => {
    const [shown] = applyReadTimeCategories([tx({ id: 'a', name: 'Lidl', category: 'Wants' })], []);
    expect(transactionRow(shown!, 'p').category).toBe('Wants');
    expect(transactionRow({ ...shown!, category: 'Gifts', userModified: true }, 'p').category).toBe('Gifts');
  });
});

describe('unfiledMerchants', () => {
  it('groups unfiled rows by their first two merchant words, largest first, in pence', () => {
    const groups = unfiledMerchants([
      tx({ id: '1', name: 'SKIVING SCHOLAR PLYMOUTH', amount: 10.1 }),
      tx({ id: '2', name: 'Skiving Scholar', amount: 0.2 }),
      tx({ id: '3', name: 'IZ *KLC FOODS LTD Plymouth', amount: 50 }),
      tx({ id: '4', name: 'BRIGHTTUTOR LIMITED', amount: -20, category: 'Wants' }),
      tx({ id: '5', name: 'Skiving Scholar', amount: 9, category: 'Food & Drink' }),
    ], new Set());
    expect(groups.map(g => [g.pattern, g.direction, g.count, g.total])).toEqual([
      ['klc foods', 'spend', 1, 50],
      ['brighttutor limited', 'income', 1, 20],
      ['skiving scholar', 'spend', 2, 10.3],
    ]);
  });

  it('leaves out transfers and names too short to make a safe rule', () => {
    const groups = unfiledMerchants([
      tx({ id: '1', name: 'To Jane Doe' }),
      tx({ id: '2', name: 'GB' }),
      tx({ id: '3', name: 'U P S U Bar' }),
      tx({ id: '4', name: 'PAYMENT RECEIVED - THANK YOU' }),
    ], new Set(['1']));
    expect(groups).toEqual([]);
  });
});

describe('merchantPatternFor', () => {
  it('skips bank wording and articles before taking two words', () => {
    expect(merchantPatternFor('CARD PAYMENT TO XYZ CAFE LONDON')).toBe('xyz cafe');
    expect(merchantPatternFor('THE WHITE HART')).toBe('white hart');
    expect(merchantPatternFor('THE WHITE COMPANY')).toBe('white company');
    expect(merchantPatternFor('To Jane Doe')).toBe('jane doe');
    expect(merchantPatternFor('DIRECT DEBIT PAYMENT - THANK YOU')).toBe('');
    expect(merchantPatternFor('AMAZON.CO.UK*AB1CD2EF3')).toBe('amazon');
    expect(merchantPatternFor('SUBWAY33931 SUBWAY')).toBe('subway');
    expect(merchantPatternFor('O2 UK')).toBe('o2 uk');
  });
});

describe('brands the directory lists for their logo alone', () => {
  it('files places to eat, food shops and getting about, so none reads as a subscription', () => {
    expect(['Itsu', 'PIZZA EXPRESS 123', 'GAILS BAKERY', 'LEON', 'NISA LOCAL', 'TEXACO', 'FOREST'].map(merchantCategoryFor))
      .toEqual(['Food & Drink', 'Food & Drink', 'Food & Drink', 'Food & Drink', 'Food & Drink', 'Transportation', 'Transportation']);
  });
  it('leaves a name that only shares the word', () => {
    expect(['LEON EXAMPLE', 'FOREST HOLIDAYS', 'Cloudflare'].map(merchantCategoryFor)).toEqual([null, null, null]);
  });
});
