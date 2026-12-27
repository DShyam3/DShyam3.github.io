import type { ImportedInvestmentActivity, ImportedInvestmentHolding } from './investment-import';
import type { InvestmentActivity, InvestmentHolding } from './types';

/** One position a broker's file changes: what is held now, and what would be saved. */
export interface HoldingChange {
  before?: InvestmentHolding;
  /** Null when everything held has been sold. */
  after: InvestmentHolding | null;
  /** The trades it comes from: see `tradedAsset`. */
  asset: string;
  /** The saved trades do not explain what is held, so whether the file's are already in it has to be asked. */
  unsure?: boolean;
  /** The trades sell more than there was, so what is left is unknown and the holding is left as it is. */
  short?: boolean;
}

type Trade = Pick<InvestmentActivity, 'activityType' | 'occurredOn' | 'quantity' | 'unitPriceGbp'>;
interface Position { shares: number; cost: number; costKnown: boolean }

const EPSILON = 1e-8;

/** What a trade or a holding is of, as the import tells them apart. */
export const tradedAsset = (item: { ticker?: string; name: string }) =>
  (item.ticker?.trim() || item.name).trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');

/** Trades in date order on top of an opening position. A saved trade has a day but no time, so a day's buys come first. */
const replay = (trades: readonly Trade[], opening: Position = { shares: 0, cost: 0, costKnown: true }): Position & { short: boolean } => {
  let { shares, cost, costKnown } = opening;
  let short = false;
  const ordered = [...trades].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.activityType.localeCompare(b.activityType));
  for (const trade of ordered) {
    if (trade.activityType === 'buy') {
      shares += trade.quantity;
      if (trade.unitPriceGbp === undefined) costKnown = false;
      else cost += trade.quantity * trade.unitPriceGbp;
    } else if (trade.quantity > shares + EPSILON) {
      // Sold more than the rows ever bought: what was bought before them is unknown.
      shares = 0; cost = 0; costKnown = false; short = true;
    } else {
      cost -= shares > EPSILON ? (cost / shares) * trade.quantity : 0;
      shares -= trade.quantity;
      if (shares <= EPSILON) { shares = 0; cost = 0; costKnown = true; }
    }
  }
  return { shares, cost, costKnown, short };
};

/**
 * What a broker's file changes in one account.
 *
 * A file of trades is added to the trades already saved, so a file of one
 * month does not replace years of buying. Where the saved trades do not come to
 * what is held (typed, corrected or synced), nothing in the file says whether
 * its trades are already in that figure: the change is `unsure`, and
 * `includesHeld` is the answer. A file of balances is taken as it is. A known
 * price is never replaced by an unknown one, and a trade saved without a price
 * takes the one the file now gives it.
 */
export function planInvestmentImport({ holdings, saved, imported, trades, tradeId, accountId, includesHeld }: {
  holdings: readonly InvestmentHolding[];
  saved: readonly InvestmentActivity[];
  imported: readonly ImportedInvestmentHolding[];
  trades: readonly ImportedInvestmentActivity[];
  /** The id a trade is, or would be, saved under. */
  tradeId: (trade: ImportedInvestmentActivity) => string;
  accountId: string;
  /** The file has every trade behind what is held, rather than trades made since. */
  includesHeld: boolean;
}): HoldingChange[] {
  const here = holdings.filter(holding => holding.accountId === accountId);
  // The category is guessed from the name, so it tells two apart only when neither has a ticker.
  const heldAs = (item: { ticker?: string; name: string; category?: string }) => here.find(holding =>
    tradedAsset(holding) === tradedAsset(item) && Boolean(holding.ticker?.trim()) === Boolean(item.ticker?.trim())
    && (Boolean(item.ticker?.trim()) || item.category === undefined || holding.category === item.category))
    // Typed by its name alone, it is still the one the file gives a ticker for.
    ?? here.find(holding => Boolean(item.ticker?.trim()) && !holding.ticker?.trim() && tradedAsset(holding) === tradedAsset({ name: item.name }));

  const settle = (before: InvestmentHolding | undefined, next: ImportedInvestmentHolding): HoldingChange => {
    const { sourceRows: _rows, ...facts } = next;
    const asset = tradedAsset(next);
    if (!before) return { asset, after: { ...facts, accountId, id: `h_import_${crypto.randomUUID()}` } };
    const keepCost = !facts.costBasisKnown && before.costBasisKnown !== false;
    const keepPrice = !facts.currentPriceKnown && before.currentPriceKnown !== false;
    return {
      asset,
      before,
      after: {
        ...before, ...facts, category: before.category,
        ...(keepCost && { avgPrice: before.avgPrice, costBasisKnown: true }),
        ...(keepPrice && { currentPrice: before.currentPrice, currentPriceKnown: true }),
      },
    };
  };

  if (trades.length === 0) return imported.map(item => settle(heldAs(item), item));

  const inFileById = new Map(trades.map(trade => [tradeId(trade), trade]));
  const priced = new Set<string>();
  const savedHere = saved.filter(trade => trade.accountId === accountId).map(trade => {
    const unitPriceGbp = inFileById.get(trade.id)?.unitPriceGbp;
    if (trade.unitPriceGbp !== undefined || unitPriceGbp === undefined) return trade;
    priced.add(tradedAsset(trade));
    return { ...trade, unitPriceGbp };
  });
  const savedIds = new Set(savedHere.map(trade => trade.id));
  const newByAsset = new Map<string, ImportedInvestmentActivity[]>();
  const seen = new Set<string>();
  for (const trade of trades) {
    const id = tradeId(trade);
    if (savedIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    newByAsset.set(tradedAsset(trade), [...(newByAsset.get(tradedAsset(trade)) ?? []), trade]);
  }

  for (const asset of priced) if (!newByAsset.has(asset)) newByAsset.set(asset, []);

  return [...newByAsset].flatMap(([asset, added]): HoldingChange[] => {
    const inFile = imported.find(item => tradedAsset(item) === asset);
    const earlier = savedHere.filter(trade => tradedAsset(trade) === asset);
    const named = added[0] ?? earlier[0]!;
    const before = heldAs(inFile ?? named);
    if (!before && earlier.length === 0) return inFile ? [settle(undefined, inFile)] : [];

    const known = replay(earlier).shares;
    const held = before?.shares ?? 0;
    const unsure = Math.abs(known - held) > EPSILON;
    const costKnown = before?.costBasisKnown !== false;
    // Nothing new was traded: the only thing to learn is a cost that was missing.
    if (added.length === 0 && (!before || costKnown || unsure || !replay(earlier).costKnown)) return [];
    const now = unsure && !includesHeld
      ? replay(added, { shares: held, cost: costKnown ? held * (before?.avgPrice ?? 0) : 0, costKnown })
      : replay([...earlier, ...added]);
    if (now.short) return before ? [{ asset, before, after: before, unsure, short: true }] : [];
    if (now.shares <= EPSILON) return before ? [{ asset, before, after: null, unsure }] : [];
    return [{ ...settle(before, {
      name: before?.name ?? named.name,
      ticker: before?.ticker ?? named.ticker,
      shares: Math.round(now.shares * 1e8) / 1e8,
      avgPrice: now.costKnown ? now.cost / now.shares : 0,
      costBasisKnown: now.costKnown,
      currentPrice: 0,
      currentPriceKnown: false,
      category: before?.category ?? inFile?.category ?? 'Other',
      sourceRows: [],
    }), asset, unsure }];
  });
}

/** Every holding of the profile once `changes` are saved. */
export function applyHoldingChanges(holdings: readonly InvestmentHolding[], changes: readonly HoldingChange[]): InvestmentHolding[] {
  // A new holding has its id already, so trying again after a failed save replaces it rather than adding another.
  const byId = new Map(changes.flatMap(change => {
    const id = change.before?.id ?? change.after?.id;
    return id === undefined ? [] : [[id, change.after] as const];
  }));
  const there = new Set(holdings.map(holding => holding.id));
  return [
    ...holdings.flatMap(holding => {
      const next = byId.get(holding.id);
      return next === undefined ? [holding] : next ? [next] : [];
    }),
    ...changes.flatMap(change => (!change.before && change.after && !there.has(change.after.id) ? [change.after] : [])),
  ];
}

