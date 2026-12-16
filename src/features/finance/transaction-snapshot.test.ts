import { beforeEach, expect, it, vi } from 'vitest';
import { readProfileTransactions } from './transaction-snapshot';

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc, from } }));

const profile = '10000000-0000-4000-8000-000000000001';
const row = {
  id: 't1', name: 'Coffee', merchant: 'Cafe', provider_category: 'debit', category: 'Food',
  amount: -2.75, date: '2026-12-12', is_reviewed: true, account_id: 'a', bank_account_id: 'b',
  goal_id: 'g', notes: 'Lunch', tags: ['work'], is_recurring: false,
};
const tuple = Object.values(row);
const snapshot = { profile_id: profile, count: 1, rows: [tuple] };
const eq = vi.fn().mockReturnThis();
const order = vi.fn().mockReturnThis();
const range = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  from.mockReturnValue({ select: vi.fn().mockReturnThis(), eq, order, range });
  range.mockResolvedValue({ data: [row], count: 1, error: null });
});

it('keeps every field, including nulls, in a single profile read', async () => {
  const manual = {
    ...row, id: 't2', merchant: null, provider_category: null, category: null, account_id: null,
    bank_account_id: null, goal_id: null, notes: null, tags: null, is_recurring: null,
  };
  rpc.mockResolvedValueOnce({ data: { ...snapshot, count: 2, rows: [tuple, Object.values(manual)] }, error: null });
  expect(await readProfileTransactions(profile)).toEqual({ data: [row, manual], error: null });
  expect(rpc).toHaveBeenCalledWith('finance_transaction_snapshot', { p_profile_id: profile }, { get: true });
  expect(from).not.toHaveBeenCalled();
});

it('accepts an empty ledger without retrying', async () => {
  rpc.mockResolvedValueOnce({ data: { ...snapshot, count: 0, rows: [] }, error: null });
  expect(await readProfileTransactions(profile)).toEqual({ data: [], error: null });
  expect(from).not.toHaveBeenCalled();
});

it.each([
  [200, null],
  [401, { message: 'Signed out' }],
  [403, { message: 'Access denied' }],
  [0, { message: 'AbortError: Session ended' }],
])('does not mistake a missing profile or lost session for an empty ledger (%s)', async (status, error) => {
  rpc.mockResolvedValueOnce({ status, data: null, error });
  expect(await readProfileTransactions(profile)).toMatchObject({ data: null, error: { message: expect.any(String) } });
  expect(from).not.toHaveBeenCalled();
});

it.each([
  ['RPC error', snapshot, { message: 'Unavailable' }],
  ['oversized ledger', { profile_id: profile, oversized: true }, null],
  ['duplicate ID', { ...snapshot, count: 2, rows: [tuple, tuple] }, null],
  ['invalid amount', { ...snapshot, rows: [Object.values({ ...row, amount: 'oops' })] }, null],
  ['short row', { ...snapshot, rows: [tuple.slice(0, -1)] }, null],
  ['missing row', { ...snapshot, rows: [null] }, null],
  ['wrong profile', { ...snapshot, profile_id: 'another' }, null],
  ['count mismatch', { ...snapshot, count: 2 }, null],
])('falls back to ordered, scoped pages for %s', async (_, data, error) => {
  rpc.mockResolvedValueOnce({ data, error });
  expect(await readProfileTransactions(profile)).toEqual({ data: [row], error: null });
  expect(from).toHaveBeenCalledWith('finance_transactions');
  expect(eq).toHaveBeenCalledWith('profile_id', profile);
  expect(order.mock.calls.slice(0, 2).map(([column]) => column)).toEqual(['date', 'id']);
  expect(range).toHaveBeenCalledWith(0, 999);
});

it('reports a failed fallback instead of returning an empty ledger', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'Unavailable' } });
  const error = { message: 'Page unavailable' };
  range.mockResolvedValue({ data: null, error });
  expect(await readProfileTransactions(profile)).toEqual({ data: null, error });
});
