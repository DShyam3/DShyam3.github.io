import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEPENDENTS, putBackPayments, readDeletedPayments } from './payment-undo';

type Row = Record<string, unknown> & { id: string };

// A small database: enough of the query builder, and the foreign keys that refuse a link.
const db = vi.hoisted(() => ({
  tables: new Map<string, Record<string, unknown>[]>(),
  failRead: '',
  failWrite: '',
  failWith: '',
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const filters: ((row: Record<string, unknown>) => boolean)[] = [];
      let run = (found: Record<string, unknown>[]): unknown => ({ data: found, count: found.length, error: table === db.failRead ? { message: 'no' } : null });
      const rows = () => db.tables.get(table) ?? db.tables.set(table, []).get(table)!;
      const known = (id: unknown) => db.tables.get('finance_transactions')!.some(row => row.id === id);
      const query = {
        select: () => query,
        order: () => query,
        range: () => query,
        eq: (column: string, value: unknown) => { filters.push(row => row[column] === value); return query; },
        is: (column: string, value: unknown) => { filters.push(row => row[column] === value); return query; },
        in: (column: string, values: unknown[]) => { filters.push(row => values.includes(row[column])); return query; },
        upsert: (sent: Record<string, unknown> | Record<string, unknown>[]) => {
          if (table === db.failWrite) { run = () => ({ error: { message: db.failWith } }); return query; }
          const added = [sent].flat().filter(row => !rows().some(held => held.id === row.id));
          const refused = added.some(row => Object.entries(row).some(([column, value]) =>
            column.endsWith('transaction_id') && column !== 'provider_transaction_id' && !known(value)));
          if (!refused) rows().push(...added.map(row => ({ ...row })));
          run = () => ({ error: refused ? { message: 'foreign key' } : null });
          return query;
        },
        update: (change: Record<string, unknown>) => {
          run = found => { found.forEach(row => Object.assign(row, change)); return { data: found, error: null }; };
          return query;
        },
        delete: () => {
          run = found => { db.tables.set(table, rows().filter(row => !found.includes(row))); return { error: null }; };
          return query;
        },
        then: (resolve: (result: unknown) => unknown, reject?: (error: unknown) => unknown) =>
          Promise.resolve(run(rows().filter(row => filters.every(keep => keep(row))))).then(resolve, reject),
      };
      return query;
    },
  },
}));

const TIMEOUT_MESSAGE = 'The database did not answer in time.';
const PROFILE = '11111111-1111-4111-8111-111111111111';
const payment = (id: string, amount = 12.34): Row => ({ id, profile_id: PROFILE, is_default: false, name: 'Example Shop', amount, provider_transaction_id: `bank-${id}` });
const table = (name: string) => db.tables.get(name) ?? [];
const progress = () => {};

/** What the database does on a delete: cascades, sets to null, and remembers bank payments. */
const remove = (...ids: string[]) => {
  for (const [name, rows] of db.tables) {
    if (name === 'finance_profile_transfers') {
      rows.forEach(row => { for (const column of ['from_transaction_id', 'to_transaction_id']) if (ids.includes(row[column] as string)) row[column] = null; });
    } else if (name !== 'finance_deleted_bank_payments') {
      db.tables.set(name, rows.filter(row => !Object.entries(row).some(([column, value]) =>
        (name === 'finance_transactions' ? column === 'id' : column.endsWith('transaction_id')) && ids.includes(value as string))));
    }
  }
  db.tables.set('finance_deleted_bank_payments', ids.map(id => ({ profile_id: PROFILE, transaction_id: id })));
};

beforeEach(() => {
  db.failRead = db.failWrite = '';
  db.tables = new Map([
    ['finance_transactions', [payment('buy'), payment('refund', -12.34), payment('other')]],
    ['finance_transaction_splits', [
      { id: 's1', profile_id: PROFILE, transaction_id: 'buy', amount: 10 },
      { id: 's2', profile_id: PROFILE, transaction_id: 'buy', amount: 2.34 },
    ]],
    ['finance_transaction_netting', [{ id: 'n1', profile_id: PROFILE, parent_transaction_id: 'buy', inflow_transaction_id: 'refund' }]],
    ['finance_transfer_links', [{ id: 'l1', profile_id: PROFILE, outflow_transaction_id: 'other', inflow_transaction_id: 'refund' }]],
    ['finance_profile_transfers', [{ id: 'p1', from_transaction_id: 'buy', to_transaction_id: null }]],
  ]);
});

describe('undoing a deleted payment', () => {
  it('puts back a split payment and a refund pair deleted together, and forgets the delete', async () => {
    const kept = (await readDeletedPayments(PROFILE, ['buy', 'refund'], progress))!;
    expect(kept.dependents.map(item => item.row.id).sort()).toEqual(['l1', 'n1', 's1', 's2']);
    remove('buy', 'refund');

    expect(await putBackPayments(kept, progress)).toEqual({ payments: true, missed: 0 });
    expect(table('finance_transactions').find(row => row.id === 'buy')).toEqual(payment('buy'));
    expect(table('finance_transaction_splits')).toHaveLength(2);
    expect(table('finance_transaction_netting')).toHaveLength(1);
    expect(table('finance_transfer_links')).toHaveLength(1);
    expect(table('finance_profile_transfers')[0]!.from_transaction_id).toBe('buy');
    expect(table('finance_deleted_bank_payments')).toEqual([]);
  });

  it('puts back the rest when a link\'s other payment no longer exists', async () => {
    const kept = (await readDeletedPayments(PROFILE, ['refund'], progress))!;
    remove('refund');
    db.tables.set('finance_transactions', table('finance_transactions').filter(row => row.id !== 'other'));

    expect(await putBackPayments(kept, progress)).toEqual({ payments: true, missed: 1 });
    expect(table('finance_transaction_netting')).toHaveLength(1);
    expect(table('finance_transfer_links')).toEqual([]);
  });

  it('leaves alone a payment that is there again, and puts back the links it lost', async () => {
    const kept = (await readDeletedPayments(PROFILE, ['buy'], progress))!;
    remove('buy');
    db.tables.get('finance_transactions')!.push({ ...payment('buy'), name: 'Edited since' });
    expect(await putBackPayments(kept, progress)).toEqual({ payments: true, missed: 0 });
    expect(table('finance_transactions').find(row => row.id === 'buy')!.name).toBe('Edited since');
    expect(table('finance_transaction_splits')).toHaveLength(2);
  });

  it('can be tried again after failing part of the way, adding nothing twice', async () => {
    const kept = (await readDeletedPayments(PROFILE, ['buy', 'refund'], progress))!;
    remove('buy', 'refund');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.failWrite = 'finance_transaction_netting';
    db.failWith = 'refused';
    expect(await putBackPayments(kept, progress)).toEqual({ payments: true, missed: 1 });
    // An answer that never came says nothing about what was saved.
    db.failWith = TIMEOUT_MESSAGE;
    await expect(putBackPayments(kept, progress)).rejects.toMatchObject({ message: TIMEOUT_MESSAGE });
    db.failWrite = '';
    expect(await putBackPayments(kept, progress)).toEqual({ payments: true, missed: 0 });
    expect(table('finance_transactions')).toHaveLength(3);
    expect(table('finance_transaction_splits')).toHaveLength(2);
    expect(table('finance_transaction_netting')).toHaveLength(1);
  });

  it('offers nothing unless every row was read', async () => {
    expect(await readDeletedPayments(PROFILE, ['buy', 'never-saved'], progress)).toBeNull();
    db.failRead = 'finance_transfer_links';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await readDeletedPayments(PROFILE, ['buy'], progress)).toBeNull();
  });
});

// A table added later that a deleted payment takes with it must be kept for Undo too.
it('knows every table that a deleted payment reaches', () => {
  const schema = readFileSync('supabase/schemas/40_finance.sql', 'utf8');
  const reached = schema.split(';')
    .filter(statement => /REFERENCES\s+"?public"?\."?finance_transactions"?\s*\(/.test(statement))
    .map(statement => /TABLE (?:IF NOT EXISTS |ONLY )*"public"\."(\w+)"/.exec(statement)?.[1]);
  expect([...new Set(reached)].sort()).toEqual([...Object.keys(DEPENDENTS), 'finance_profile_transfers'].sort());
});
