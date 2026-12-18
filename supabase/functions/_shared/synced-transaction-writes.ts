/**
 * What a bank sync writes for each transaction it fetched.
 *
 * The review mark and the category belong to the owner once a row exists, and
 * either can change between the sync reading the row and writing it back. So
 * a stored row's upsert never names them. A row stored without a category is
 * listed in `fills` instead: the caller sets it only `WHERE category IS NULL`,
 * which Postgres checks as it writes, so a category chosen meanwhile stays.
 */
export function planSyncedTransactions<T extends { category: string; is_reviewed: boolean }>(
  rows: readonly { id: string; tx: T; stored?: { category: string | null } }[],
): {
  upserts: ((Omit<T, 'category' | 'is_reviewed'> | T) & { id: string })[]
  /** Category to the ids of the stored rows that may take it. */
  fills: Map<string, string[]>
} {
  const fills = new Map<string, string[]>()
  const upserts = rows.map(({ id, tx, stored }) => {
    if (!stored) return { ...tx, id }
    const { is_reviewed: _ownersMark, category, ...providerColumns } = tx
    if (stored.category === null) fills.set(category, [...(fills.get(category) ?? []), id])
    return { ...providerColumns, id }
  })
  return { upserts, fills }
}
