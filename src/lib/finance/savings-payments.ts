/**
 * The ledger less money put aside. A payment filed under a savings budget is
 * not spending, and the spending budget leaves those budgets out, so both sides
 * of "spent against budget" have to leave them out too.
 */

interface BudgetGroup {
  name: string;
  group?: 'needs' | 'wants' | 'savings';
  items?: readonly { name: string }[];
}

const norm = (name: string | null | undefined): string => (name ?? '').trim().toLowerCase();

/** A name used by a spending budget as well stays spending: leaving it out would hide money that went. */
export const withoutSavings = <T extends { category?: string | null; amount: number }>(
  ledger: readonly T[],
  budgets: readonly BudgetGroup[],
): T[] => {
  const savings = new Set<string>();
  const spending = new Set<string>();
  for (const budget of budgets) {
    const names = budget.group === 'savings' ? savings : spending;
    for (const name of [budget.name, ...(budget.items ?? []).map(item => item.name)]) names.add(norm(name));
  }
  // A line with no name yet must not take every uncategorised payment with it.
  savings.delete('');
  return ledger.filter(tx => {
    const category = norm(tx.category);
    return tx.amount <= 0 || !savings.has(category) || spending.has(category);
  });
};
