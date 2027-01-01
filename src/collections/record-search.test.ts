import { describe, expect, it } from 'vitest';
import { collectionEntries, matchesWords, searchEntries, type RecordSearchSource } from './record-search';
import type { CollectionConfig, CollectionRow } from './types';

function source(
  path: string,
  rows: CollectionRow[] | undefined,
  searchFields?: string[],
): RecordSearchSource {
  const config = {
    table: path.slice(1),
    path,
    title: path.slice(1),
    subtitle: '',
    noun: { singular: 'item', plural: 'items' },
    searchFields,
    facets: [],
    card: {
      variant: 'text',
      title: (row: CollectionRow) => String(row.title ?? ''),
      subtitle: (row: CollectionRow) => (row.author ? `by ${String(row.author)}` : undefined),
    },
  } as unknown as CollectionConfig<CollectionRow>;
  return { config, rows };
}

const searchRecords = (sources: RecordSearchSource[], query: string, limit?: number) =>
  searchEntries(sources.flatMap(collectionEntries), query, limit).flatMap((group) => group.hits);

const books = source(
  '/books',
  [
    { id: '1', title: 'Meditations', author: 'Marcus Aurelius' },
    { id: '2', title: 'On Meditations', author: 'Someone' },
    { id: '3', title: 'Letters', author: 'Seneca on meditations' },
    { id: '4', title: '', author: 'Nobody' },
  ],
  ['title', 'author'],
);
const articles = source('/articles', [{ id: '1', title: 'Meditations at dawn' }], ['title']);
// No search fields, and a card title that falls back to a label.
const photos = source('/photos', [{ id: '1', title: 'Untitled' }]);

describe('searchRecords', () => {
  it('opens a record with a page of its own there', () => {
    const essays = source('/thoughts', [{ id: '1', title: 'Small rooms', slug: 'small-rooms' }], ['title']);
    essays.config.page = (row: CollectionRow) => `/thoughts/${String(row.slug)}`;
    expect(searchRecords([essays], 'rooms')[0].to).toBe('/thoughts/small-rooms');
  });

  it('never searches a private collection', () => {
    const open = source('/beliefs', [{ id: '1', title: 'Example belief' }], ['title']);
    expect(searchRecords([open], 'example')).toHaveLength(1);
    expect(searchRecords([{ ...open, config: { ...open.config, adminOnly: true } }], 'example')).toEqual([]);
  });

  it('returns nothing for a query shorter than two characters', () => {
    expect(searchRecords([books], '')).toEqual([]);
    expect(searchRecords([books], ' m ')).toEqual([]);
  });

  it('ranks a title prefix, then a title match, then another field', () => {
    const hits = searchRecords([books], 'meditations');
    expect(hits.map((hit) => hit.key)).toEqual(['/books:1', '/books:2', '/books:3']);
  });

  it('needs every word, across the search fields', () => {
    expect(searchRecords([books], 'marcus meditations').map((hit) => hit.key)).toEqual([
      '/books:1',
    ]);
    expect(searchRecords([books], 'marcus seneca')).toEqual([]);
  });

  it('keeps ids from different collections apart', () => {
    const keys = searchRecords([books, articles], 'meditations').map((hit) => hit.key);
    expect(keys).toContain('/books:1');
    expect(keys).toContain('/articles:1');
  });

  it('matches the stored columns, not the words a card adds around them', () => {
    // The subtitle reads "by Marcus Aurelius"; "by" is not in any column.
    expect(searchRecords([books], 'by marcus')).toEqual([]);
    expect(searchRecords([books], 'marcus')[0].subtitle).toBe('by Marcus Aurelius');
  });

  it('skips a collection that has no search fields', () => {
    expect(searchRecords([photos], 'untitled')).toEqual([]);
  });

  it('skips untitled rows and sources that have not loaded', () => {
    expect(searchRecords([books], 'nobody')).toEqual([]);
    expect(searchRecords([source('/links', undefined, ['title'])], 'anything')).toEqual([]);
  });

  it('caps the number of hits', () => {
    expect(searchRecords([books, articles], 'meditations', 2)).toHaveLength(2);
  });
});

describe('searchEntries', () => {
  const note = `${'Earlier words. '.repeat(6)}The saffron goes in last, off the heat. ${'Later words. '.repeat(12)}`;
  const entry = { key: 'a', title: 'Example stew', subtitle: 'Dinner', app: 'Recipes', to: '/recipes?open=a', texts: ['Example stew', note] };

  it('shows the words around a match found only in a note', () => {
    const [hit] = searchEntries([entry], 'stew saffron')[0].hits;
    expect(hit.subtitle).toMatch(/^….*The saffron goes in last.*…$/);
    expect(hit.subtitle!.length).toBeLessThan(95);
    expect(searchEntries([entry], 'stew')[0].hits[0].subtitle).toBe('Dinner');
  });

  it('shares the limit between apps, and counts what it leaves out', () => {
    const many = (app: string, count: number) => Array.from({ length: count }, (_, index) => ({ ...entry, app, key: `${app}${index}` }));
    const groups = searchEntries([...many('Recipes', 30), ...many('Books', 3)], 'stew');
    expect(groups.map(({ app, hits, total }) => [app, hits.length, total])).toEqual([['Recipes', 17, 30], ['Books', 3, 3]]);
  });

  it('opens a record of a list app at its own address', () => {
    expect(searchRecords([books], 'letters')[0].to).toBe('/books?open=3');
  });
});

describe('matchesWords', () => {
  const row = { id: '1', title: 'The Blue Lamp', maker: 'Acme', note: null };
  it('takes the words in any order and across fields', () => {
    expect(matchesWords(row, ['title', 'maker', 'note'], ' lamp  BLUE ')).toBe(true);
    expect(matchesWords(row, ['title', 'maker', 'note'], 'acme lamp')).toBe(true);
    expect(matchesWords(row, ['title'], 'acme lamp')).toBe(false);
    expect(matchesWords(row, ['title', 'note'], 'null')).toBe(false);
  });
});
