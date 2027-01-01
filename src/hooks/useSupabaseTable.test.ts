import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { heldList, patchCollection, supabaseTableQuery } from './useSupabaseTable';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

it('patches confirmed collection rows in server order without extending freshness', async () => {
  const client = new QueryClient();
  const { queryKey } = supabaseTableQuery('books', { collection: true });
  const alternate = supabaseTableQuery('books', { collection: true, orderBy: { column: 'title' } });
  client.setQueryData(alternate.queryKey, []);
  const first = { id: 'a', created_at: '2026-01-02' };
  const last = { id: 'z', created_at: '2026-01-01' };
  const inserted = { id: 'b', created_at: first.created_at };
  client.setQueryData(queryKey, [first, last], { updatedAt: 100 });
  await patchCollection(client, queryKey, inserted.id, inserted);
  expect(client.getQueryData(queryKey)).toEqual([first, inserted, last]);
  const edited = { ...inserted, title: 'Edited' };
  await patchCollection(client, queryKey, edited.id, edited);
  await patchCollection(client, queryKey, last.id);
  expect(client.getQueryData(queryKey)).toEqual([first, edited]);
  expect(client.getQueryState(queryKey)?.dataUpdatedAt).toBe(100);
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false);
  expect(client.getQueryState(alternate.queryKey)?.isInvalidated).toBe(true);
});

it('does not seed a missing list with only one row', async () => {
  const client = new QueryClient();
  const { queryKey } = supabaseTableQuery('photos', { collection: true });
  await patchCollection(client, queryKey, 'a', { id: 'a', created_at: '2026-01-02' });
  expect(client.getQueryData(queryKey)).toBeUndefined();
});

it('never adds the owner\'s row to the list a visitor reads after signing out', async () => {
  const client = new QueryClient();
  const { queryKey } = supabaseTableQuery('thoughts', { collection: true });
  client.setQueryData(queryKey, []);
  const before = heldList(client, queryKey);
  client.clear();
  client.setQueryData(queryKey, []);
  await patchCollection(client, queryKey, 'draft', { id: 'draft', created_at: '2026-01-02' }, before);
  expect(client.getQueryData(queryKey)).toEqual([]);
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
});
