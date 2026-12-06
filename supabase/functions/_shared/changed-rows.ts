/**
 * Rows of `incoming` that are new, or differ from the stored row with the same key on any of `fields`.
 * Fields compare with ===, and undefined equals null. A false "changed" only costs a write, never a missed one.
 */
export function changedRows<T>(
  existing: readonly Partial<T>[],
  incoming: readonly T[],
  keyOf: (row: Partial<T>) => string,
  fields: readonly (keyof T)[],
): T[] {
  const stored = new Map(existing.map((row) => [keyOf(row), row]))
  return incoming.filter((row) => {
    const prior = stored.get(keyOf(row))
    return !prior || fields.some((field) => (row[field] ?? null) !== (prior[field] ?? null))
  })
}
