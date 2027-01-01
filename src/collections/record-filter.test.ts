import { describe, expect, it } from 'vitest';
import { filterAddress, rowsAt } from './record-filter';
import type { CollectionRow, FacetDef } from './types';

const facets: FacetDef<CollectionRow>[] = [
  { key: 'kind', field: 'kind', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] },
  { key: 'state', field: 'state', options: [{ key: 'done', label: 'Done' }], defaultValue: 'done' },
  { key: 'owned', field: 'owned', options: [{ key: 'yes', label: 'Yes' }], defaultValue: 'yes', ignoredWhileSearching: true },
];
const config = { path: '/things', facets, searchFields: ['author'] };
const rows: CollectionRow[] = [
  { id: '1', kind: 'a', state: 'done', owned: 'yes', author: 'Ann Example' },
  { id: '2', kind: 'a', state: 'new', owned: 'no', author: 'Ann Example' },
  { id: '3', kind: 'b', state: 'done', owned: 'yes', author: 'Bo Sample' },
];
const shown = (from: string, value: string) => rowsAt(config, rows, filterAddress(config, from, value)!).map((row) => row.id);

describe('filterAddress', () => {
  it('names the facet, and opens up the defaults that would hide a match', () => {
    expect(filterAddress(config, 'kind', 'a')).toBe('/things?kind=a&state=all&owned=all');
    expect(shown('kind', 'a')).toEqual(['1', '2']);
  });

  it('puts a searched column in the search box, leaving what a search already covers', () => {
    expect(filterAddress(config, 'author', 'Ann Example')).toBe('/things?q=Ann+Example&state=all');
    expect(shown('author', 'Ann Example')).toEqual(['1', '2']);
  });

  it('gives nothing for a column that is not searched, a value no option has, or a private search', () => {
    expect(filterAddress(config, 'notes', 'x')).toBeNull();
    expect(filterAddress(config, 'kind', 'z')).toBeNull();
    expect(filterAddress({ ...config, adminOnly: true }, 'author', 'Ann Example')).toBeNull();
  });
});
