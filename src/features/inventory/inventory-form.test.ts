import { describe, expect, it, vi } from 'vitest';
import { inventoryCollection, ownedValue, specsTotalLabel } from './inventory';
import type { InventoryRow } from './types';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const field = (name: string) => inventoryCollection.fields.find((f) => f.name === name)!;

describe('inventory form', () => {
  it('does not offer EDC as a category, which would file an item where no category shows it', () => {
    const keys = field('category').options!.map((option) => option.key);
    expect(keys).toContain('tech');
    expect(keys).not.toContain('edc');
  });

  it('saves a price typed with a pound sign or commas, and refuses what is not a price', () => {
    const clean = field('price').clean!;
    expect(['1,299', '£20', '£1,299.50', '0', ''].map((price) => clean(price, {}))).toEqual(['1299', '20', '1299.5', '0', '']);
    expect(inventoryCollection.validate!({ price: '£20' })).toBeNull();
    expect(inventoryCollection.validate!({ price: '' })).toBeNull();
    expect(inventoryCollection.validate!({ price: 'about 20' })).toHaveProperty('price');
    expect(inventoryCollection.validate!({ price: '£' })).toHaveProperty('price');
  });

  it('keeps a subcategory only under its own category', () => {
    const clean = field('subcategory').clean!;
    expect(clean('shoes', { category: 'wardrobe' })).toBe('shoes');
    expect(clean('shoes', { category: 'homelab' })).toBe('');
    expect(clean('shoes', { category: 'tech' })).toBe('');
  });
});

describe('parts table', () => {
  it('calls the sum a total only when every part has a price', () => {
    expect(specsTotalLabel([{ price: '£10' }, { price: '£5' }])).toBe('Total');
    expect(specsTotalLabel([{ price: '£10' }, { price: null }])).toBe('Priced parts only');
  });
});

it('adds up everything owned, and nothing on the wishlist', () => {
  const rows = [
    { category: 'tech', price: 10, is_wishlist: false },
    { category: 'kitchen', price: 5.5, is_wishlist: null },
    { category: 'tech', price: null, is_wishlist: false },
    { category: 'tech', price: 100, is_wishlist: true },
  ] as InventoryRow[];
  expect(ownedValue(rows)).toBe(15.5);
});

it('searches every category by name and brand, never by private details', () => {
  expect(inventoryCollection.searchFields).toEqual(['name', 'brand']);
  expect(inventoryCollection.facets.every((facet) => facet.ignoredWhileSearching)).toBe(true);
  const item = { brand: 'Acme', category: 'home-decor' } as InventoryRow;
  expect(inventoryCollection.card.searchSubtitle!(item)).toBe('Acme · Home Decor');
});

it('keeps what is gone out of Owned, Wishlist and the total, and under Gone', () => {
  const owned = inventoryCollection.facets.find((facet) => facet.key === 'owned')!;
  const gone = { is_wishlist: false, gone_on: '2031-01-02', price: 10 } as InventoryRow;
  expect(['false', 'true', 'gone'].map((value) => owned.match!(gone, value))).toEqual([false, false, true]);
  expect(ownedValue([gone])).toBe(0);
});

it('takes a day and a reason together, and never on a wishlist item', () => {
  const validate = inventoryCollection.validate!;
  expect(validate({ gone_on: '2031-01-02', gone_reason: 'sold' })).toBeNull();
  expect(validate({ gone_on: '', gone_reason: 'sold' })).toHaveProperty('gone_on');
  expect(validate({ gone_on: '2031-01-02', gone_reason: 'none' })).toHaveProperty('gone_reason');
  expect(validate({ gone_on: '', gone_reason: 'none' })).toBeNull();
  expect(validate({ gone_on: '2031-01-02', gone_reason: 'sold', is_wishlist: 'true' })).toHaveProperty('is_wishlist');
});
