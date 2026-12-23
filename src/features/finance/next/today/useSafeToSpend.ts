import { useMemo } from 'react';
import { toISODate } from '@/lib/finance/dates';
import { safeToSpendUntilPayday } from '@/lib/finance/pacing';
import { useFinanceData } from '../../FinanceDataContext';
import { useBalanceForecast } from '../../useBalanceForecast';

/** What is safe to spend until payday, or why there is no figure to trust. One per page: it matches every bill against the ledger. */
export function useSafeToSpend() {
  const { bankAccounts, unloaded } = useFinanceData();
  const balance = useBalanceForecast();
  const { forecast, exclusionsUnreliable } = balance;
  const today = toISODate(new Date());
  // Without these, a bill the bank has already taken would show as late or still to pay.
  const noBills = unloaded.includes('transactions') ? 'Payments did not load'
    : unloaded.includes('recurring_bills') ? 'Bills did not load'
    // Pay that came early would be added again on its payday.
    : unloaded.includes('payslips') || unloaded.includes('payslip_reconciliations') ? 'Payslips did not load'
    : !balance.ready ? 'Bills and payments did not refresh'
    : exclusionsUnreliable ? 'Transfers did not load' : null;
  // An empty account list or a missing payday would still add up to a figure, and a wrong one.
  const notReady = unloaded.includes('bank_accounts') ? 'Accounts did not load' : unloaded.includes('settings') ? 'Your pay setup did not load' : noBills;
  const safe = useMemo(
    () => (notReady === null ? safeToSpendUntilPayday({ forecast, accounts: bankAccounts, today }) : null),
    [notReady, forecast, bankAccounts, today],
  );
  const why = safe ? null
    : notReady ? `${notReady}, so there is no figure to trust yet.`
    : forecast.available === false && forecast.reason === 'unknown_balance' ? 'A current account has no balance to work from.'
    : 'Add a current account to see what is safe to spend.';
  return { ...balance, today, notReady, safe, why };
}
