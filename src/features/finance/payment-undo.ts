/**
 * Undoing a deleted payment: what is read just before the delete, and how it
 * goes back. Whole database rows, not transactionRow's: without
 * provider_transaction_id a later delete would not be remembered and the bank
 * sync would add the payment again.
 */

import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { inChunks } from './save-safety';

// Every table a deleted payment cascades to, with the columns naming it (supabase/schemas/40_finance.sql).
export const DEPENDENTS = {
  finance_transaction_splits: ['transaction_id'],
  finance_transaction_netting: ['parent_transaction_id', 'inflow_transaction_id'],
  finance_transfer_links: ['outflow_transaction_id', 'inflow_transaction_id'],
  finance_transfer_dismissals: ['outflow_transaction_id', 'inflow_transaction_id'],
  finance_transfer_single_legs: ['transaction_id'],
  finance_payslip_transaction_reconciliations: ['transaction_id'],
  finance_payslip_reimbursement_links: ['transaction_id'],
} as const;
/** In the box that asks first. */
export const PAYMENT_DELETE_NOTE = 'You can undo this for ten seconds.';

type Dependent = keyof typeof DEPENDENTS;
// Set to null rather than deleted.
const TRANSFER_COLUMNS = ['from_transaction_id', 'to_transaction_id'] as const;

type Row = Record<string, unknown> & { id: string };
export interface DeletedPayments {
  profileId: string;
  payments: Row[];
  dependents: { table: Dependent; row: Row }[];
  transfers: { id: string; column: typeof TRANSFER_COLUMNS[number]; paymentId: string }[];
}

// The names are fixed above; the casts only stop the client's types being worked out per table.
const from = (table: string) => supabase.from(table as 'finance_transactions');

const readAll = async (table: string, column: string, ids: string[], profileId?: string): Promise<Row[]> => {
  const { data, error } = await selectAllPages<Row>((start, end) => {
    let query = from(table).select('*', { count: 'exact' }).in(column as 'id', ids);
    if (profileId) query = query.eq('profile_id', profileId);
    if (table === 'finance_transactions') query = query.eq('is_default', false);
    return query.order('id').range(start, end) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null; count: number | null }>;
  }, row => row.id);
  if (error) throw new Error(error.message);
  return data;
};

/** Null unless every row the delete will take was read, so Undo is only offered when it can restore. */
export async function readDeletedPayments(profileId: string, ids: readonly string[], progress: () => void): Promise<DeletedPayments | null> {
  try {
    const payments: Row[] = [];
    // A pair deleted together is found from both sides, and kept once.
    const dependents = new Map<string, DeletedPayments['dependents'][number]>();
    const transfers: DeletedPayments['transfers'] = [];
    for (const chunk of inChunks(ids, 100)) {
      payments.push(...await readAll('finance_transactions', 'id', chunk, profileId));
      for (const table of Object.keys(DEPENDENTS) as Dependent[]) {
        for (const column of DEPENDENTS[table]) {
          for (const row of await readAll(table, column, chunk, profileId)) dependents.set(`${table}:${row.id}`, { table, row });
        }
        progress();
      }
      // No profile_id here: a transfer belongs to two, and the payment's id is already this profile's.
      for (const column of TRANSFER_COLUMNS) {
        for (const row of await readAll('finance_profile_transfers', column, chunk)) transfers.push({ id: row.id, column, paymentId: row[column] as string });
      }
      progress();
    }
    return payments.length === ids.length ? { profileId, payments, dependents: [...dependents.values()], transfers } : null;
  } catch (error) {
    console.error('Could not read payments before deleting them:', error);
    return null;
  }
}

/** The links to send again: those naming a payment this Undo put back. */
export function toPutBack(kept: DeletedPayments, inserted: ReadonlySet<string>) {
  const deleted = new Set(kept.payments.map(payment => payment.id));
  const named = (item: DeletedPayments['dependents'][number]) =>
    DEPENDENTS[item.table].map(column => item.row[column] as string).filter(id => deleted.has(id));
  return {
    dependents: kept.dependents.filter(item => named(item).some(id => inserted.has(id))),
    transfers: kept.transfers.filter(link => inserted.has(link.paymentId)),
    /** Links of a payment that was already there again, which are left as they are now. */
    skipped: kept.dependents.filter(item => !named(item).some(id => inserted.has(id))).length
      + kept.transfers.filter(link => !inserted.has(link.paymentId)).length,
  };
}

export interface PutBack {
  /** False when a payment could not be inserted. */
  payments: boolean;
  /** Links that could not be put back. */
  missed: number;
}

export async function putBackPayments(kept: DeletedPayments, progress: () => void): Promise<PutBack> {
  const { profileId } = kept;
  const inserted = new Set<string>();
  const present: string[] = [];
  let payments = true;
  for (const chunk of inChunks(kept.payments, 100)) {
    // ON CONFLICT DO NOTHING: a payment that is there again is never overwritten.
    const { data, error } = await from('finance_transactions')
      .upsert(chunk as never, { onConflict: 'id', ignoreDuplicates: true }).select('id');
    if (error) {
      console.error('Could not put payments back:', error);
      payments = false;
      break;
    }
    for (const row of data ?? []) inserted.add(row.id);
    present.push(...chunk.map(row => row.id));
    progress();
  }

  const again = toPutBack(kept, inserted);
  let missed = payments ? again.skipped : 0;
  // One at a time: a row whose other side is gone is refused, and must not stop the rest.
  for (const { table, row } of again.dependents) {
    const { error } = await from(table).insert(row as never);
    if (error) missed += 1;
    progress();
  }
  for (const { id, column, paymentId } of again.transfers) {
    // Only where still empty, so a newer link is kept.
    const { data, error } = await from('finance_profile_transfers')
      .update({ [column]: paymentId } as never).eq('id', id).is(column as 'id', null).select('id');
    if (error || !data?.length) missed += 1;
    progress();
  }

  // Last, so the next sync no longer skips payments that are back.
  for (const chunk of inChunks(present, 100)) {
    const { error } = await supabase.from('finance_deleted_bank_payments')
      .delete().eq('profile_id', profileId).in('transaction_id', chunk);
    // Harmless while the payment is stored: the sync only skips ones it does not find.
    if (error) console.error('Could not forget deleted bank payments:', error);
    progress();
  }
  return { payments, missed };
}
