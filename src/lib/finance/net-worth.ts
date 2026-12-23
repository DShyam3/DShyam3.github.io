/** Current worth from profile-scoped rows. Investment account balances are cash only. */
type Holding = { shares: number; currentPrice: number; currentPriceKnown?: boolean };

/** Market value of holdings in pounds, pence-rounded; a holding whose price is unknown counts 0. */
export function holdingsMarketValue(holdings: readonly Holding[]): number {
  const value = holdings.reduce(
    (sum, holding) => sum + (holding.currentPriceKnown === false ? 0 : holding.shares * holding.currentPrice),
    0,
  );
  return Math.round(value * 100) / 100;
}

export function calculateNetWorth(
  accounts: readonly { balance: number }[],
  debts: readonly { balance: number }[],
  holdings: readonly Holding[],
) {
  const round = (amount: number) => Math.round(amount * 100) / 100;
  const holdingValue = holdingsMarketValue(holdings);
  const totalAssets = round(accounts.reduce((sum, account) => sum + Math.max(0, account.balance), 0) + holdingValue);
  const totalLoanBalance = round(debts.reduce((sum, debt) => sum + debt.balance, 0));
  const totalDebt = round(accounts.reduce((sum, account) => sum + Math.max(0, -account.balance), 0) + totalLoanBalance);
  return { totalAssets, totalLoanBalance, totalDebt, netWorth: round(totalAssets - totalDebt) };
}

export const isPensionAccount = (account: { name: string; issuer?: string }): boolean =>
  /pension|sipp/i.test(account.name) || /pension|sipp/i.test(account.issuer ?? '');
