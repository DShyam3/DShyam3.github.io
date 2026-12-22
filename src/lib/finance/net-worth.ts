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

type WorthAccount = { balance: number; type: string; name: string; issuer?: string };

export const isPensionAccount = (account: Pick<WorthAccount, 'name' | 'issuer'>): boolean =>
  /pension|sipp/i.test(account.name) || /pension|sipp/i.test(account.issuer ?? '');

/**
 * Net worth split into the parts it is made of, which add up to `total`. The
 * student loan is left out of the total and returned beside it, the way the
 * Net worth page opens. An overdraft takes from cash, and a card in credit
 * takes from what the cards owe.
 */
export function netWorthParts(
  accounts: readonly WorthAccount[],
  debts: readonly { balance: number; type: string }[],
  holdings: readonly Holding[],
) {
  const pence = { cash: 0, investments: Math.round(holdingsMarketValue(holdings) * 100), pension: 0, cards: 0 };
  for (const account of accounts) {
    const part = account.type === 'credit' ? 'cards'
      : isPensionAccount(account) ? 'pension'
      : account.type === 'investment' ? 'investments'
      : 'cash';
    pence[part] += Math.round(account.balance * 100);
  }
  const owed = (student: boolean) => debts
    .filter(debt => (debt.type === 'student') === student)
    .reduce((sum, debt) => sum + Math.max(0, Math.round(debt.balance * 100)), 0);
  const loans = owed(false);
  return {
    cash: pence.cash / 100,
    investments: pence.investments / 100,
    pension: pence.pension / 100,
    /** Negative while the cards owe money. */
    cards: pence.cards / 100,
    /** What the loans owe, as a positive figure. */
    loans: loans / 100,
    studentLoan: owed(true) / 100,
    total: (pence.cash + pence.investments + pence.pension + pence.cards - loans) / 100,
  };
}
