import { useState } from 'react';
import type { BankAccount } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';

/** Saves the whole list of accounts, one save at a time. */
export function useSaveAccounts() {
  const { bankAccounts, setBankAccounts, currentLoadGenerations, saveDataToSupabase, fetchSupabaseData } = useFinanceData();
  const [savingAccount, setSavingAccount] = useState(false);
  const saveAccounts = async (updated: BankAccount[]) => {
    if (savingAccount) return false;
    setSavingAccount(true);
    const builtAt = currentLoadGenerations();
    const saved = await saveDataToSupabase('accounts', { bankAccounts: updated }, builtAt);
    if (!saved || currentLoadGenerations().finance_bank_accounts !== builtAt.finance_bank_accounts) {
      await fetchSupabaseData({ skipStaticReference: true });
    } else {
      setBankAccounts(current => current === bankAccounts ? updated : current);
    }
    setSavingAccount(false);
    return saved;
  };
  return { saveAccounts, savingAccount };
}
