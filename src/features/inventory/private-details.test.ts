import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { collectionEntries, searchEntries } from '@/collections/record-search';
import { collectionQuery } from '@/collections/useCollection';
import { isPersistablePublicQueryKey } from '@/lib/query-cache-persistence';
import { inventoryCollection } from './inventory';
import { priceLeftIn, splitDetails, withDetails, withoutPrices } from './private-details';
import type { InventoryRow, PrivateRow } from './types';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ ownerId: 'owner' }) }));

const SPECS = 'CPU: [Chip A](https://example.com/a) (£1,100.50)\nRAM: 64GB\nCase: Box ( £ 50 )';
const row = (values: Partial<InventoryRow> = {}) =>
  ({ id: 'a', name: 'Example server', brand: 'Acme', category: 'homelab', created_at: '2026-01-01', specs: null, description: null, ...values }) as InventoryRow;
const details = (values: Partial<PrivateRow> = {}): PrivateRow =>
  ({ item_id: 'a', price: null, purchased_on: null, warranty_ends_on: null, bought_from: null, notes: null, specs: null, description: null, ...values });
const html = (node: ReactNode) =>
  renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement('div', null, node)));

describe('a signed-out visitor never gets a price', () => {
  const { card, columns, footer, renderDetail } = inventoryCollection;

  it('is not asked for in the public read, and one read before is not kept on the device', () => {
    expect(columns).not.toMatch(/price/);
    expect(isPersistablePublicQueryKey(collectionQuery(inventoryCollection).queryKey)).toBe(true);
    expect(isPersistablePublicQueryKey(['inventory_items', `${columns}, price`])).toBe(false);
    expect(isPersistablePublicQueryKey(['inventory_private', 'owner'])).toBe(false);
  });

  it('is not on the card, in the details, in the total or in search, even from a row that still holds one', () => {
    const old = row({ specs: SPECS, description: 'Fan: Quiet (£9)\nCable: Long' });
    expect(card.meta!(old)).toBeUndefined();
    expect(html(renderDetail!(old))).toContain('Chip A');
    expect(html(renderDetail!(old))).not.toMatch(/£|Total/);
    expect(footer!([old], false)).toBeNull();
    expect(JSON.stringify(searchEntries(collectionEntries({ config: inventoryCollection, rows: [old] }), 'server'))).not.toContain('£');
  });

  it('is there for the owner', () => {
    const [own] = withDetails([row({ specs: withoutPrices(SPECS) })], [details({ price: 1200, specs: SPECS, purchased_on: '2026-02-03', notes: 'Example note' })]);
    expect(card.meta!(own)).toBe('£1,200.00');
    const shown = html(renderDetail!(own));
    expect(shown).toContain('£1,150.50');
    expect(shown).toContain('03/02/2026');
    expect(shown).toContain('Example note');
  });
});

describe('splitDetails', () => {
  it('keeps every private field and line price out of the item, and loses nothing', () => {
    const { item, details: own } = splitDetails({ name: 'Example', specs: SPECS, description: 'Plain', price: '1200', purchased_on: '2026-02-03', bought_from: null, notes: 'n', warranty_ends_on: null });
    expect(item).toEqual({ name: 'Example', specs: 'CPU: [Chip A](https://example.com/a)\nRAM: 64GB\nCase: Box', description: 'Plain' });
    expect(own).toEqual({ price: '1200', purchased_on: '2026-02-03', bought_from: null, notes: 'n', warranty_ends_on: null, specs: SPECS, description: null });
  });

  it('takes out a price pasted with any kind of space, and two on one line', () => {
    expect(withoutPrices('RAM: 64GB\u00a0(£\u202f90)\u00a0\nFan (£5) (£4)')).toBe('RAM: 64GB\nFan');
  });

  it('has nothing private in a change such as an EDC pick, so no blank is written', () => {
    expect(splitDetails({ is_edc: true })).toEqual({ item: { is_edc: true }, details: null });
  });

  it('drops the owner\'s copy once its lines hold no price, and stores no text of prices alone', () => {
    expect(splitDetails({ specs: 'RAM: 64GB' })).toEqual({ item: { specs: 'RAM: 64GB' }, details: { specs: null } });
    expect(splitDetails({ specs: '(£5)' })).toEqual({ item: { specs: null }, details: { specs: '(£5)' } });
  });
});

it('finds a price that would stay public, and leaves the ones it can take out', () => {
  expect(priceLeftIn(SPECS)).toBeNull();
  expect(priceLeftIn('Paid £1,200.50 for it')).toBe('£1,200.50');
  expect(priceLeftIn('Was £5 (£4)')).toBe('£5');
  expect(priceLeftIn('Run echo $HOME')).toBeNull();
  expect(inventoryCollection.validate!({ description: 'Paid £20 for it' })).toHaveProperty('description');
  expect(inventoryCollection.validate!({ specs: SPECS })).toBeNull();
});
