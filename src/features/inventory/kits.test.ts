import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { viewOf } from '@/lib/last-address';
import { isPersistablePublicQueryKey } from '@/lib/query-cache-persistence';
import { inventoryCollection } from './inventory';
import { kitCandidates, kitInAddress, kitItemsToSave, kitNameError, kitsOf, kitView, toKits, withKit } from './kits';
import type { InventoryRow } from './types';
import { kitsQuery } from './useKits';

const asked = vi.hoisted(() => [] as string[]);
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => ({
      select: (columns: string) => {
        asked.push(`${table}: ${columns}`);
        const read = { order: () => read, range: async () => ({ data: [], error: null, count: 0 }) };
        return read;
      },
    }),
  },
}));

const item = (id: string, values: Partial<InventoryRow> = {}) =>
  ({ id, name: `Example ${id}`, brand: null, category: 'tech', created_at: '2026-01-01', ...values }) as InventoryRow;
const items = [item('b'), item('a'), item('sold', { gone_on: '2026-02-01', gone_reason: 'sold' }), item('wish', { is_wishlist: true })];
const [kit] = toKits([{ id: 'k', name: 'Desk' }], ['a', 'sold', 'wish'].map((item_id) => ({ kit_id: 'k', item_id })));

describe('what a kit shows', () => {
  it('is what is still owned, and says so on the item too', () => {
    const view = kitView(inventoryCollection, kit);
    const category = view.facets[0];
    expect(items.filter((one) => category.match!(one, 'edc')).map((one) => one.id)).toEqual(['a']);
    expect(items.filter((one) => category.match!(one, 'tech'))).toHaveLength(items.length);
    expect(category.options[0]).toEqual({ key: 'edc', label: 'Desk' });
    expect(kitsOf([kit], items[1])).toEqual([kit]);
    expect(kitsOf([kit], items[2])).toEqual([]);
  });

  it('is the one the address names, on EDC and outside a search', () => {
    expect(kitInAddress([kit], '?kit=k')).toBe(kit);
    for (const search of ['', '?kit=deleted', '?kit=k&category=tech', '?kit=k&q=words']) expect(kitInAddress([kit], search)).toBeUndefined();
    expect(viewOf('/inventory', '?kit=k')).toBe('?kit=k');
  });

  it('never carries a price, a total or a warranty, and reads only the public tables', async () => {
    const view = kitView(inventoryCollection, kit);
    expect(view.card.meta).toBeUndefined();
    expect(view.footer).toBeUndefined();
    expect(view.summary).toBeUndefined();
    await new QueryClient().fetchQuery(kitsQuery);
    expect(asked.sort()).toEqual(['inventory_kit_items: kit_id, item_id', 'inventory_kits: id, name']);
    expect(isPersistablePublicQueryKey(kitsQuery.queryKey)).toBe(true);
  });
});

describe('editing a kit', () => {
  it('lists what is owned, with what the kit holds and no longer shows first', () => {
    expect(kitCandidates(items, []).map((one) => one.id)).toEqual(['a', 'b']);
    expect(kitCandidates(items, kit.items).map((one) => one.id)).toEqual(['sold', 'wish', 'a', 'b']);
  });

  it('saves what is ticked, less anything deleted meanwhile', () => {
    expect(kitItemsToSave(kitCandidates(items, kit.items), new Set(['sold', 'b', 'deleted']))).toEqual(['sold', 'b']);
  });

  it('takes a name of 1 to 80 characters, trimmed', () => {
    expect(kitNameError('   ')).not.toBeNull();
    expect(kitNameError(` ${'x'.repeat(80)} `)).toBeNull();
    expect(kitNameError('x'.repeat(81))).not.toBeNull();
  });

  it('keeps kits in order of name once saved', () => {
    expect(withKit([kit], { id: 'g', name: 'Bag', items: [] }).map((one) => one.id)).toEqual(['g', 'k']);
    expect(withKit([kit], { ...kit, name: 'Gym' })).toEqual([{ ...kit, name: 'Gym' }]);
  });
});
