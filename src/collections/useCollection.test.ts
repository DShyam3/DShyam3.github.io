import { createElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { booksCollection, type BookRow } from '@/features/books/books';
import { collectionQuery, useCollection } from './useCollection';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const book = (id: string, category: string, rating: number | null) =>
  ({ id, title: id, author: 'A. Writer', category, genre: null, rating, created_at: '2026-01-01T00:00:00+00:00' }) as BookRow;
const rows = [book('unrated', 'completed', null), book('rated', 'completed', 4), book('waiting', 'future', null), book('wanted', 'future', null)];

/** What the page is given at an address. */
const at = (address: string) => {
  const client = new QueryClient();
  client.setQueryData(collectionQuery(booksCollection).queryKey, rows);
  let given: ReturnType<typeof useCollection<BookRow>> | undefined;
  const Page = () => { given = useCollection(booksCollection); return null; };
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, { initialEntries: [address] }, createElement(Page))));
  return { order: given!.sortKey, offered: given!.sortOptions.map((option) => option.key), ids: given!.items.map((item) => item.id) };
};

it('offers an order only while a row the filters leave has what it sorts by, and starts in the first one otherwise', () => {
  expect(at('/books?sort=rating')).toEqual({ order: 'rating', offered: ['newest', 'alphabetical', 'author', 'rating'], ids: ['rated', 'unrated'] });
  expect(at('/books?category=future&sort=rating')).toEqual({ order: 'newest', offered: ['newest', 'alphabetical', 'author'], ids: ['waiting', 'wanted'] });
  expect(at('/books')).toMatchObject({ order: 'newest', ids: ['unrated', 'rated'] });
});
