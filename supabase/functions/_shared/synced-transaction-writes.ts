/**
 * What a bank sync writes for each transaction it fetched.
 *
 * Only settled payments are fetched, so a stored row has nothing left to learn
 * from the bank, while its name, amount, account and category may be the
 * owner's own edits. So a stored row is not written at all, and one the owner
 * deleted is not added again. The one exception is a row stored without a
 * category, listed in `fills`: the caller sets it only `WHERE category IS
 * NULL`, which Postgres checks as it writes, so a category chosen between the
 * sync's read and its write stays.
 */
export function planSyncedTransactions<T extends { category: string }>(
  rows: readonly { id: string; tx: T; stored?: { category: string | null }; deleted?: boolean }[],
): {
  inserts: (T & { id: string })[]
  /** Category to the ids of the stored rows that may take it. */
  fills: Map<string, string[]>
} {
  const fills = new Map<string, string[]>()
  const inserts: (T & { id: string })[] = []
  for (const { id, tx, stored, deleted } of rows) {
    if (stored) {
      if (stored.category === null) fills.set(tx.category, [...(fills.get(tx.category) ?? []), id])
    } else if (!deleted) {
      inserts.push({ ...tx, id })
    }
  }
  return { inserts, fills }
}
