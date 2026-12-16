import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Json } from '@/integrations/supabase/types';
import type { transactionFromRow } from './finance-rows';

type Row = Parameters<typeof transactionFromRow>[0];
const nullableText = (v: Json): v is string | null => v === null || typeof v === 'string';

// A malformed or partial ledger must never become the baseline for a save.
function unpack(snapshot: Json, profileId: string): Row[] | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
    || snapshot.profile_id !== profileId || !Array.isArray(snapshot.rows)
    || snapshot.count !== snapshot.rows.length) return null;

  const ids = new Set<string>();
  const rows: Row[] = [];
  for (const tuple of snapshot.rows) {
    if (!Array.isArray(tuple) || tuple.length !== 14) return null;
    const [id, name, merchant, provider_category, category, amount, date, is_reviewed,
      account_id, bank_account_id, goal_id, notes, tags, is_recurring] = tuple;
    if (typeof id !== 'string' || !id || ids.has(id) || typeof name !== 'string'
      || !nullableText(merchant) || !nullableText(provider_category) || !nullableText(category)
      || typeof amount !== 'number' || !Number.isFinite(amount)
      || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof is_reviewed !== 'boolean'
      || !nullableText(account_id) || !nullableText(bank_account_id) || !nullableText(goal_id) || !nullableText(notes)
      || !(tags === null || (Array.isArray(tags) && tags.every(t => typeof t === 'string')))
      || !(is_recurring === null || typeof is_recurring === 'boolean')) return null;
    ids.add(id);
    rows.push({ id, name, merchant, provider_category, category, amount, date, is_reviewed,
      account_id, bank_account_id, goal_id, notes, tags: tags as string[] | null, is_recurring: is_recurring as boolean | null });
  }
  return rows;
}

export async function readProfileTransactions(profileId: string) {
  const { data, error, status } = await supabase.rpc('finance_transaction_snapshot', {
    p_profile_id: profileId,
  }, { get: true });
  // A revoked session or deleted profile can look like an empty table under RLS.
  if ((!error && data === null) || status === 401 || status === 403 || error?.message.startsWith('AbortError')) {
    return { data: null, error: { message: 'Finance profile unavailable.' } };
  }
  const rows = !error && unpack(data, profileId);
  if (rows) return { data: rows, error: null };

  // Older databases and ledgers over the snapshot limit use the original checked read.
  return selectAllPages((from, to) => supabase.from('finance_transactions')
    .select('id, name, merchant, provider_category, category, amount, date, is_reviewed, account_id, bank_account_id, goal_id, notes, tags, is_recurring', { count: 'exact' })
    .eq('profile_id', profileId).order('date', { ascending: true }).order('id', { ascending: true })
    .range(from, to), row => row.id);
}
