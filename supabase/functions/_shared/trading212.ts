/**
 * What the app keeps of a Trading 212 account: name, ticker, shares, cost, worth and cash. An allowlist, so the account
 * number never leaves the function. Every sum comes from `walletImpact`, which is in the account's own currency:
 * the price per share is in the instrument's, and London quotes in pence.
 */

export interface Trading212Position {
  name: string
  ticker: string
  shares: number
  /** Pounds a share. */
  avgPrice: number
  /** Null when Trading 212 gives no value. */
  currentPrice: number | null
  /** Null when the list of instruments could not be read. */
  kind: 'Stock' | 'ETF' | null
}

export interface Trading212Portfolio {
  /** Pounds not invested, in pies and held for orders included. */
  cash: number
  positions: Trading212Position[]
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : {}

const amount = (value: unknown, what: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`Trading 212 sent no usable ${what}`)
  return value
}

/** "VUSAl_EQ" and "AAPL_US_EQ" as a person writes them. */
export const shortTicker = (ticker: string): string => ticker.replace(/_EQ$/, '').replace(/_[A-Z]{2,3}$/, '').replace(/[a-z]$/, '').toUpperCase()

/** Throws rather than leave a position out: what is missing here is shown to the owner as sold. */
export function readPortfolio(summary: unknown, positions: unknown, instruments: unknown): Trading212Portfolio {
  const account = record(summary)
  if (account.currency !== 'GBP') throw new Error('The Trading 212 account is not in pounds')
  const cash = record(account.cash)
  if (!Array.isArray(positions)) throw new Error('Trading 212 sent no list of positions')

  const types = new Map((Array.isArray(instruments) ? instruments : []).map(record).map(one => [one.ticker, one.type]))
  const held = positions.map(record).filter(position => position.quantity !== 0)
  const tickers = held.map(position => {
    const { ticker } = record(position.instrument)
    if (typeof ticker !== 'string' || !ticker) throw new Error('Trading 212 sent a position with no ticker')
    return ticker
  })
  const short = tickers.map(shortTicker)

  return {
    cash: Math.round(['availableToTrade', 'inPies', 'reservedForOrders'].reduce((sum, key) => sum + amount(cash[key] ?? 0, 'cash'), 0) * 100) / 100,
    positions: held.map((position, index) => {
      const ticker = tickers[index]
      const { name } = record(position.instrument)
      const wallet = record(position.walletImpact)
      if (wallet.currency !== 'GBP') throw new Error('A Trading 212 position is not in pounds')
      const shares = amount(position.quantity, 'number of shares')
      const type = types.get(ticker)
      return {
        name: typeof name === 'string' && name.trim() ? name.trim() : short[index],
        // One share on two exchanges shortens to one ticker, and the app tells holdings apart by it.
        ticker: short.indexOf(short[index]) === short.lastIndexOf(short[index]) ? short[index] : ticker.toUpperCase(),
        shares,
        avgPrice: amount(wallet.totalCost, 'cost') / shares,
        currentPrice: wallet.currentValue == null ? null : amount(wallet.currentValue, 'value') / shares,
        kind: type === 'STOCK' ? 'Stock' : type === 'ETF' ? 'ETF' : null,
      }
    }),
  }
}
