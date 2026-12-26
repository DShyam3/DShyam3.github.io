/**
 * Writes to the debt table, shared by the Debts and Student Loan sections.
 *
 * Debts are saved through the `accounts` key alongside bank accounts,
 * memberships and credit scores, so every write has to pass those through
 * unchanged. Keeping that here means neither section has to know it.
 */

import { useFinanceData } from './FinanceDataContext';
import { toISODate } from '@/lib/finance/dates';
import type { Debt } from './finance-types';

/**
 * A student loan is income-contingent whatever its type says: older rows set
 * only the repayment type, so the type alone would drop them from both lists.
 */
export const isStudentLoanDebt = (debt: Pick<Debt, 'type' | 'repaymentType'>): boolean =>
  debt.type === 'student' || debt.repaymentType === 'income_contingent';

export function useDebtMutations() {
  const { bankAccounts, creditScores, debts, memberships, saveDataToSupabase, setDebts, addDebtObservation } = useFinanceData();

  /** False when it did not save; the saver has said so, and the old figures are put back. */
  const write = async (updated: Debt[]): Promise<boolean> => {
    setDebts(updated);
    const saved = await saveDataToSupabase('accounts', { bankAccounts, memberships, creditScores, debts: updated });
    if (!saved) setDebts(now => (now === updated ? debts : now));
    return saved;
  };

  /**
   * Inserts when the id is new, replaces when it exists.
   *
   * A debt with verified balances owes what the latest of them says, on every
   * load, so a new figure typed for one is kept as today's reading.
   */
  const saveDebt = async (debt: Debt): Promise<boolean> => {
    const before = debts.find(d => d.id === debt.id);
    const updated = before ? debts.map(d => (d.id === debt.id ? debt : d)) : [...debts, debt];
    if (!(await write(updated))) return false;
    // Against the reading, not the old balance: a first try can have saved the debt and not its reading.
    const latest = before?.observations?.at(-1);
    if (!latest || latest.balance === debt.balance) return true;
    return addDebtObservation({ debtId: debt.id, balance: debt.balance, observedOn: toISODate(new Date()), source: 'manual' }, updated);
  };

  const deleteDebt = (id: string) => write(debts.filter(d => d.id !== id));

  return { saveDebt, deleteDebt };
}
