import { readPortfolio, shortTicker } from './trading212.ts'
import { assertEquals, assertJsonEquals } from './test-assert.ts'

const summary = { id: 987654321, currency: 'GBP', cash: { availableToTrade: 10.1, inPies: 5.05, reservedForOrders: 0 }, totalValue: 999 }
const position = (ticker: string, over: Record<string, unknown> = {}) => ({
  instrument: { ticker, name: `Example ${ticker}`, isin: 'GB0000000000', currency: 'GBX' },
  quantity: 4, currentPrice: 2500, averagePricePaid: 2000, quantityInPies: 1,
  walletImpact: { currency: 'GBP', totalCost: 80, currentValue: 100, fxImpact: null, unrealizedProfitLoss: 20 },
  ...over,
})
const throws = (work: () => unknown) => {
  try { work() } catch { return true }
  return false
}

Deno.test('takes pounds from the wallet, never the pence price, and leaves the account number behind', () => {
  const portfolio = readPortfolio(summary, [position('VUSAl_EQ')], [{ ticker: 'VUSAl_EQ', type: 'ETF' }])
  assertJsonEquals(portfolio, {
    cash: 15.15,
    positions: [{ name: 'Example VUSAl_EQ', ticker: 'VUSA', shares: 4, avgPrice: 20, currentPrice: 25, kind: 'ETF' }],
  })
  assertEquals(JSON.stringify(portfolio).includes('987654321'), false)
})

Deno.test('shortens tickers, but keeps two that would become one apart', () => {
  assertJsonEquals(['AAPL_US_EQ', 'VUSAl_EQ', 'BRK_B_US_EQ', 'SAP_DE_EQ'].map(shortTicker), ['AAPL', 'VUSA', 'BRK_B', 'SAP'])
  const { positions } = readPortfolio(summary, [position('VUSAl_EQ'), position('VUSAa_EQ'), position('AAPL_US_EQ')], [])
  assertJsonEquals(positions.map((one) => one.ticker), ['VUSAL_EQ', 'VUSAA_EQ', 'AAPL'])
})

Deno.test('keeps a position whose value or kind is not known, and skips an empty one', () => {
  const noValue = position('AAPL_US_EQ', { walletImpact: { currency: 'GBP', totalCost: 80 } })
  const { positions } = readPortfolio(summary, [noValue, position('SAP_DE_EQ', { quantity: 0 })], null)
  assertJsonEquals(positions.map(({ currentPrice, kind }) => ({ currentPrice, kind })), [{ currentPrice: null, kind: null }])
})

Deno.test('refuses what it cannot read rather than leave a position out', () => {
  assertEquals(throws(() => readPortfolio({ ...summary, currency: 'EUR' }, [], [])), true)
  assertEquals(throws(() => readPortfolio(summary, { items: [] }, [])), true)
  assertEquals(throws(() => readPortfolio(summary, [position('')], [])), true)
  assertEquals(throws(() => readPortfolio(summary, [position('AAPL_US_EQ', { quantity: 'four' })], [])), true)
  assertEquals(throws(() => readPortfolio(summary, [position('AAPL_US_EQ', { walletImpact: { currency: 'USD', totalCost: 1, currentValue: 1 } })], [])), true)
  assertEquals(throws(() => readPortfolio({ ...summary, cash: { availableToTrade: 'ten' } }, [], [])), true)
})
