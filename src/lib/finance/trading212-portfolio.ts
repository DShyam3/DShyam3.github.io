import { holdingsMarketValue } from './net-worth';
import type { InvestmentHolding } from './types';

/** What `trading212-sync` answers with; see `supabase/functions/_shared/trading212.ts`. */
export interface Trading212Portfolio {
  cash: number;
  positions: { name: string; ticker: string; shares: number; avgPrice: number; currentPrice: number | null; kind: 'Stock' | 'ETF' | null }[];
}

export interface PortfolioChange {
  /** Every holding of the profile as it would be saved. */
  holdings: InvestmentHolding[];
  /** This account's positions, as they would be saved, dearest first. */
  held: { holding: InvestmentHolding; isNew: boolean }[];
  /** Held here before and not at Trading 212 now. */
  gone: InvestmentHolding[];
}

const tickerOf = (ticker: string | undefined) => ticker?.trim().toUpperCase();

/**
 * One account becomes what Trading 212 says it holds. A holding of the same ticker with no account is taken to be that
 * one, or it would be counted twice. Holdings of any other account are the same objects as before.
 */
export function applyPortfolio(holdings: readonly InvestmentHolding[], accountId: string, portfolio: Trading212Portfolio): PortfolioChange {
  const before = new Map<string, InvestmentHolding>();
  for (const owner of [accountId, undefined]) {
    for (const holding of holdings) {
      const ticker = tickerOf(holding.ticker);
      if (holding.accountId === owner && ticker && !before.has(ticker)) before.set(ticker, holding);
    }
  }
  const held = portfolio.positions.map(({ kind, currentPrice, ...position }) => {
    const old = before.get(tickerOf(position.ticker)!);
    const holding: InvestmentHolding = {
      ...position,
      id: old?.id ?? `h_t212_${crypto.randomUUID()}`,
      accountId,
      costBasisKnown: true,
      // A price that did not come leaves the last one, which is out of date rather than wrong.
      currentPrice: currentPrice ?? old?.currentPrice ?? 0,
      currentPriceKnown: currentPrice !== null || (old !== undefined && old.currentPriceKnown !== false),
      category: kind ?? old?.category ?? 'Other',
    };
    return { holding, isNew: !old };
  }).sort((a, b) => holdingsMarketValue([b.holding]) - holdingsMarketValue([a.holding]));

  const now = new Map(held.map(({ holding }) => [holding.id, holding]));
  const others = holdings.filter(holding => holding.accountId !== accountId && !now.has(holding.id));
  return {
    holdings: [...others, ...now.values()],
    held,
    gone: holdings.filter(holding => holding.accountId === accountId && !now.has(holding.id)),
  };
}
