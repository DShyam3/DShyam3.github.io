import type { ImportedInvestmentActivity, ImportedInvestmentHolding } from './investment-import';
import type { InvestmentActivity, InvestmentHolding } from './types';

/** One position a broker's file changes: what is held now, and what would be saved. */
export interface HoldingChange {
  before?: InvestmentHolding;
  /** Null when everything held has been sold. */
  after: InvestmentHolding | null;
}

type Trade = Pick<InvestmentActivity, 'activityType' | 'occurredOn' | 'quantity' | 'unitPriceGbp'>;
interface Position { shares: number; cost: number; costKnown: boolean }

const EPSILON = 1e-8;

const assetOf = (item: { ticker?: string; name: string }) =>
  (item.ticker?.trim() || item.name).trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');

/** Trades in date order on top of an opening position, and the most ever held. A saved trade has a day but no time, so a day's buys come first. */
const replay = (trades: readonly Trade[], opening: Position = { shares: 0, cost: 0, costKnown: true }): Position & { peak: number } => {
  let { shares, cost, costKnown } = opening;
  let peak = shares;
  const ordered = [...trades].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.activityType.localeCompare(b.activityType));
  for (const trade of ordered) {
    if (trade.activityType === 'buy') {
      shares += trade.quantity;
      if (trade.unitPriceGbp === undefined) costKnown = false;
      else cost += trade.quantity * trade.unitPriceGbp;
      peak = Math.max(peak, shares);
    } else if (trade.quantity > shares + EPSILON) {
      // Sold more than the rows ever bought: what was bought before them is unknown.
      shares = 0; cost = 0; costKnown = false;
    } else {
      cost -= shares > EPSILON ? (cost / shares) * trade.quantity : 0;
      shares -= trade.quantity;
      if (shares <= EPSILON) { shares = 0; cost = 0; costKnown = true; }
    }
  }
  return { shares, cost, costKnown, peak };
};

/**
 * What a broker's file changes in one account.
 *
 * A file of trades is added to the trades already saved, so a file of one
 * month does not replace years of buying. When those trades together never
 * reach what is held, part of it came from elsewhere (typed, or bought before
 * the first file) and is kept underneath them. A file of balances is taken as
 * it is. A known price is never replaced by an unknown one.
 */
export function planInvestmentImport({ holdings, saved, imported, trades, tradeId, accountId }: {
  holdings: readonly InvestmentHolding[];
  saved: readonly InvestmentActivity[];
  imported: readonly ImportedInvestmentHolding[];
  trades: readonly ImportedInvestmentActivity[];
  /** The id a trade is, or would be, saved under. */
  tradeId: (trade: ImportedInvestmentActivity) => string;
  accountId: string;
}): HoldingChange[] {
  const here = holdings.filter(holding => holding.accountId === accountId);
  // The category is guessed from the name, so it tells two apart only when neither has a ticker.
  const heldAs = (item: { ticker?: string; name: string; category?: string }) => here.find(holding =>
    assetOf(holding) === assetOf(item) && Boolean(holding.ticker?.trim()) === Boolean(item.ticker?.trim())
    && (Boolean(item.ticker?.trim()) || item.category === undefined || holding.category === item.category));

  const settle = (before: InvestmentHolding | undefined, next: ImportedInvestmentHolding): HoldingChange => {
    const { sourceRows: _rows, ...facts } = next;
    if (!before) return { after: { ...facts, accountId, id: `h_import_${crypto.randomUUID()}` } };
    const keepCost = !facts.costBasisKnown && before.costBasisKnown !== false;
    const keepPrice = !facts.currentPriceKnown && before.currentPriceKnown !== false;
    return {
      before,
      after: {
        ...before, ...facts, category: before.category,
        ...(keepCost && { avgPrice: before.avgPrice, costBasisKnown: true }),
        ...(keepPrice && { currentPrice: before.currentPrice, currentPriceKnown: true }),
      },
    };
  };

  if (trades.length === 0) return imported.map(item => settle(heldAs(item), item));

  const savedHere = saved.filter(trade => trade.accountId === accountId);
  const savedIds = new Set(savedHere.map(trade => trade.id));
  const newByAsset = new Map<string, ImportedInvestmentActivity[]>();
  const seen = new Set<string>();
  for (const trade of trades) {
    const id = tradeId(trade);
    if (savedIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    newByAsset.set(assetOf(trade), [...(newByAsset.get(assetOf(trade)) ?? []), trade]);
  }

  return [...newByAsset].flatMap(([asset, added]): HoldingChange[] => {
    const inFile = imported.find(item => assetOf(item) === asset);
    const before = heldAs(inFile ?? added[0]!);
    const earlier = savedHere.filter(trade => assetOf(trade) === asset);
    if (!before && earlier.length === 0) return inFile ? [settle(undefined, inFile)] : [];

    let now = replay([...earlier, ...added]);
    if (before && now.peak < before.shares - EPSILON) {
      const known = replay(earlier);
      const extra = Math.max(0, before.shares - known.shares);
      const costKnown = before.costBasisKnown !== false;
      now = replay([...earlier, ...added], { shares: extra, cost: costKnown ? extra * before.avgPrice : 0, costKnown });
    }
    if (now.shares <= EPSILON) return before ? [{ before, after: null }] : [];
    const name = added[0]!;
    return [settle(before, {
      name: before?.name ?? name.name,
      ticker: before?.ticker ?? name.ticker,
      shares: Math.round(now.shares * 1e8) / 1e8,
      avgPrice: now.costKnown ? now.cost / now.shares : 0,
      costBasisKnown: now.costKnown,
      currentPrice: 0,
      currentPriceKnown: false,
      category: before?.category ?? inFile?.category ?? 'Other',
      sourceRows: [],
    })];
  });
}

/** Every holding of the profile once `changes` are saved. */
export function applyHoldingChanges(holdings: readonly InvestmentHolding[], changes: readonly HoldingChange[]): InvestmentHolding[] {
  const byId = new Map(changes.flatMap(change => (change.before ? [[change.before.id, change.after] as const] : [])));
  return [
    ...holdings.flatMap(holding => {
      const next = byId.get(holding.id);
      return next === undefined ? [holding] : next ? [next] : [];
    }),
    ...changes.flatMap(change => (!change.before && change.after ? [change.after] : [])),
  ];
}

