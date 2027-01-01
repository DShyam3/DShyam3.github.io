import { describe, expect, it } from 'vitest';
import { filterAddress, isShared, rowsAt } from './record-filter';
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

  it('is shared only when another row has the name itself, not a word that holds it', () => {
    const skills = { path: '/things', facets: [], searchFields: ['skills'] };
    const held: CollectionRow[] = [{ id: '1', skills: 'C, Java' }, { id: '2', skills: 'JavaScript, React' }, { id: '3', skills: 'react' }];
    const shared = (id: string, value: string) => isShared(skills, held, id, 'skills', value);
    expect([shared('1', 'C'), shared('1', 'Java'), shared('2', 'React'), shared('1', ' ')]).toEqual([false, false, true, false]);
    expect(isShared(config, rows, '1', 'kind', 'a')).toBe(true);
    expect(isShared(config, rows, '3', 'kind', 'b')).toBe(false);
  });

  it('gives nothing for a column that is not searched, a value no option has, or a private search', () => {
    expect(filterAddress(config, 'notes', 'x')).toBeNull();
    expect(filterAddress(config, 'kind', 'z')).toBeNull();
    expect(filterAddress({ ...config, adminOnly: true }, 'author', 'Ann Example')).toBeNull();
  });
});
