import { describe, expect, it, vi } from 'vitest';
import { booksCollection, type BookRow } from '@/features/books/books';
import { inspirationsCollection, type InspirationRow } from '@/features/inspiration/inspirations';
import { linksCollection, type LinkRow } from '@/features/links/links';
import { recipesCollection, type RecipeRow } from '@/features/recipes/recipes';
import { byNumber, byText } from './sorting';
import type { CollectionConfig, CollectionRow } from './types';

// The configs reach the database client, which needs an address no test has.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const sorted = <T extends CollectionRow>(config: CollectionConfig<T>, key: string, rows: T[]) =>
  [...rows].sort(config.sortOptions!.find((option) => option.key === key)!.compare).map((row) => row.id);
const keys = <T extends CollectionRow>(config: CollectionConfig<T>) => config.sortOptions!.map((option) => option.key);

const book = (id: string, title: string, author: string, rating: number | null = null) => ({ id, title, author, rating }) as BookRow;
const recipe = (id: string, prep_minutes: number | null, cook_minutes: number | null) => ({ id, title: id, prep_minutes, cook_minutes }) as RecipeRow;

describe('the order a list starts in', () => {
  // As the server sends them: newest first, equal times by id, and times finer than a millisecond.
  const rows = [
    { id: 'c', created_at: '2026-03-02T09:00:00+00:00' },
    { id: 'z', created_at: '2026-03-01T09:00:00.123456+00:00' },
    { id: 'a', created_at: '2026-03-01T09:00:00.123123+00:00' },
    { id: 'b', created_at: '2026-03-01T09:00:00+00:00' },
    { id: 'd', created_at: '2026-03-01T09:00:00+00:00' },
  ];

  it.each([
    ['Books', booksCollection], ['Recipes', recipesCollection], ['Links', linksCollection], ['Inspiration', inspirationsCollection],
  ] as [string, CollectionConfig<CollectionRow>][])('%s moves nothing', (_, config) => {
    expect(config.sortOptions![0].key).toBe('newest');
    expect(config.sortOptions![0].has).toBeUndefined();
    expect(sorted(config, 'newest', rows)).toEqual(['c', 'z', 'a', 'b', 'd']);
  });
});

describe('the orders each list offers', () => {
  it('names them', () => {
    expect(keys(booksCollection)).toEqual(['newest', 'alphabetical', 'author', 'rating']);
    expect(keys(recipesCollection)).toEqual(['newest', 'alphabetical', 'quickest']);
    expect(keys(linksCollection)).toEqual(['newest', 'alphabetical']);
    expect(keys(inspirationsCollection)).toEqual(['newest', 'alphabetical']);
  });

  it('puts names A to Z whatever their capitals', () => {
    const named = [{ id: '1', name: 'zebra' }, { id: '2', name: 'Apple' }, { id: '3', name: 'mango' }, { id: '4', name: 'apple' }];
    expect(sorted(linksCollection, 'alphabetical', named as LinkRow[])).toEqual(['2', '4', '3', '1']);
    expect(sorted(inspirationsCollection, 'alphabetical', named as InspirationRow[])).toEqual(['2', '4', '3', '1']);
    const titled = named.map(({ id, name }) => ({ id, title: name }));
    expect(sorted(booksCollection, 'alphabetical', titled as BookRow[])).toEqual(['2', '4', '3', '1']);
    expect(sorted(recipesCollection, 'alphabetical', titled as RecipeRow[])).toEqual(['2', '4', '3', '1']);
  });

  it('puts books by the last name on the spine, then the whole name', () => {
    const rows = [book('1', 'D', 'Zoe Example'), book('2', 'C', 'Ann Writer & Bo Able'), book('3', 'B', 'Ann Example'), book('4', 'A', ''), book('5', 'E', 'ann example')];
    expect(sorted(booksCollection, 'author', rows)).toEqual(['3', '5', '1', '2', '4']);
  });

  it('puts the highest rated first and unrated ones last, as they came', () => {
    const rows = [book('1', '', '', null), book('2', '', '', 3), book('3', '', '', 5), book('4', '', '', null), book('5', '', '', 3)];
    expect(sorted(booksCollection, 'rating', rows)).toEqual(['3', '2', '5', '1', '4']);
  });

  it('puts the quickest recipe first by its whole time, and ones with none last', () => {
    const rows = [recipe('none', null, null), recipe('hour', 30, 30), recipe('only-cooking', null, 20), recipe('none-too', null, null), recipe('half', 10, 20)];
    expect(sorted(recipesCollection, 'quickest', rows)).toEqual(['only-cooking', 'half', 'hour', 'none', 'none-too']);
  });

  it('offers a rating or a time only for what has one', () => {
    const rating = booksCollection.sortOptions!.find((option) => option.key === 'rating')!;
    const quickest = recipesCollection.sortOptions!.find((option) => option.key === 'quickest')!;
    expect([book('1', '', '', null), book('2', '', '', 1)].map((row) => rating.has!(row))).toEqual([false, true]);
    expect([recipe('1', null, null), recipe('2', 5, null)].map((row) => quickest.has!(row))).toEqual([false, true]);
  });
});

describe('missing values', () => {
  it('come last in either direction', () => {
    const rows = [{ n: null, t: null }, { n: 2, t: 'b' }, { n: 1, t: 'a' }, { n: null, t: '  ' }];
    const order = (compare: (a: (typeof rows)[0], b: (typeof rows)[0]) => number) => [...rows].sort(compare).map((row) => rows.indexOf(row));
    expect(order(byNumber((row) => row.n, 'lowest'))).toEqual([2, 1, 0, 3]);
    expect(order(byNumber((row) => row.n, 'highest'))).toEqual([1, 2, 0, 3]);
    expect(order(byText((row) => row.t))).toEqual([2, 1, 0, 3]);
  });
});
