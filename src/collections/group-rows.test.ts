import { expect, it } from 'vitest';
import { groupRows } from './group-rows';

const defined = [{ key: 'shoes', label: 'Shoes' }, { key: 'bags', label: 'Bags' }, { key: 'socks', label: 'Socks' }];

it('keeps the defined order, drops empty sections, and never loses a row', () => {
  const rows = [
    { id: 'a', kind: 'bags' },
    { id: 'b', kind: 'shoes' },
    { id: 'c', kind: null },
    { id: 'd', kind: 'compute' },
    { id: 'e', kind: '' },
  ];
  expect(groupRows(rows, 'kind', defined).map((group) => [group.label, group.items.map((row) => row.id)])).toEqual([
    ['Shoes', ['b']],
    ['Bags', ['a']],
    ['Uncategorized', ['c', 'd', 'e']],
  ]);
});

it('adds no last section when every row has one', () => {
  expect(groupRows([{ id: 'a', kind: 'bags' }], 'kind', defined, 'Other').map((group) => group.label)).toEqual(['Bags']);
});
