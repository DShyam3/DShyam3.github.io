import { describe, expect, it } from 'vitest';
import { investmentActivityId, parseInvestmentCsv } from './investment-import';

describe('Trading 212 CSV adapter', () => {
  it('reconstructs a remaining GBP position from chronological buys and sells', () => {
    const result = parseInvestmentCsv('trading212', [
      'Action,Time,Ticker,Name,No. of shares,Price / share,Currency (Price / share)',
      'Market buy,2026-01-03 09:00:00,AAPL,Apple Inc,10,100,GBP',
      'Market buy,2026-01-04 09:00:00,AAPL,Apple Inc,5,120,GBP',
      'Market sell,2026-01-05 09:00:00,AAPL,Apple Inc,3,130,GBP',
      'Dividend,2026-01-06 09:00:00,AAPL,Apple Inc,0,0,GBP',
    ].join('\n'));

    expect(result.mode).toBe('activity');
    expect(result.holdings).toEqual([expect.objectContaining({
      name: 'Apple Inc', ticker: 'AAPL', shares: 12, avgPrice: 106.66666666666667,
      costBasisKnown: true, currentPrice: 0, currentPriceKnown: false, category: 'Stock',
    })]);
    expect(result.issues).toContainEqual(expect.objectContaining({ message: expect.stringContaining('Ignored 1 Trading 212 row') }));
    expect(result.activities).toEqual(expect.arrayContaining([
      expect.objectContaining({ activityType: 'buy', occurredOn: '2026-01-03', ticker: 'AAPL', unitPriceGbp: 100 }),
      expect.objectContaining({ activityType: 'sell', occurredOn: '2026-01-05', ticker: 'AAPL', unitPriceGbp: 130 }),
    ]));
  });

  it('does not silently turn a foreign-currency price into GBP', () => {
    const result = parseInvestmentCsv('trading212', 'Action,Ticker,Name,Shares,Price,Currency (Price / share)\nMarket buy,MSFT,Microsoft,2,400,USD');

    expect(result.holdings[0]).toEqual(expect.objectContaining({ shares: 2, avgPrice: 0, costBasisKnown: false, currentPriceKnown: false }));
  });

  it.each([
    ['pence', '1000.00,GBX,20.00,GBP', 10],
    ['pence written GBp', '1000.00,GBp,20.00,GBP', 10],
    ['dollars, by what it came to in pounds', '12.50,USD,20.30,GBP', 10.15],
  ])('reads a cost in %s', (_, columns, avgPrice) => {
    const result = parseInvestmentCsv('trading212', `Action,Time,ISIN,Ticker,Name,No. of shares,Price / share,Currency (Price / share),Total,Currency (Total),ID
Market buy,2026-01-05 10:01:02.123,XX0000000001,EXMP,"Example Corp, Inc.",2.0000000000,${columns},EX1`);
    expect(result.holdings).toEqual([expect.objectContaining({ ticker: 'EXMP', name: 'Example Corp, Inc.', shares: 2, avgPrice, costBasisKnown: true })]);
    expect(result.issues).toEqual([]);
  });

  it.each(['12.50,USD,25.00,USD', '12.50,USD,25.00,', '12.50,USD,,GBP'])('leaves the cost unknown when no pounds are given: %s', (columns) => {
    const result = parseInvestmentCsv('trading212', `Action,Ticker,Name,No. of shares,Price / share,Currency (Price / share),Total,Currency (Total)\nMarket buy,EXMP,Example,2,${columns}`);
    expect(result.holdings[0]).toEqual(expect.objectContaining({ avgPrice: 0, costBasisKnown: false }));
  });
});

describe('Kraken CSV adapter', () => {
  it('uses the base asset and only treats GBP pairs as GBP cost data', () => {
    const result = parseInvestmentCsv('kraken', [
      'txid,ordertxid,pair,time,type,order-type,price,cost,fee,vol',
      'a,b,XXBTZGBP,2026-01-03 09:00:00,buy,market,25000,250,1,0.01',
      'c,d,XETHZEUR,2026-01-04 09:00:00,buy,market,2000,200,1,0.1',
    ].join('\n'));

    expect(result.holdings).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'BTC', ticker: 'BTC', shares: 0.01, avgPrice: 25000, costBasisKnown: true, category: 'Crypto' }),
      expect.objectContaining({ name: 'ETH', ticker: 'ETH', shares: 0.1, avgPrice: 0, costBasisKnown: false, category: 'Crypto' }),
    ]));
    expect(result.holdings.every(holding => !holding.currentPriceKnown)).toBe(true);
  });

  it('recognises a balances snapshot and preserves absent cost basis as unknown', () => {
    const result = parseInvestmentCsv('kraken', 'Currency/Symbol,Wallet,Quantity,Price (GBP),Total Value (GBP)\nBTC,Spot,0.2,60000,12000');

    expect(result.mode).toBe('snapshot');
    expect(result.holdings).toEqual([expect.objectContaining({
      ticker: 'BTC', shares: 0.2, avgPrice: 0, costBasisKnown: false,
      currentPrice: 60000, currentPriceKnown: true,
    })]);
  });
});

describe('investment CSV guardrails', () => {
  it('refuses an arbitrary CSV rather than guessing columns', () => {
    const result = parseInvestmentCsv('kraken', 'Date,Description,Amount\n2026-01-01,Coffee,-3');
    expect(result.mode).toBe('unrecognised');
    expect(result.holdings).toEqual([]);
  });

  it('gives one execution a stable identity while scoping it to its broker account', () => {
    const activity = { sourceReference: 'trade-123' };
    expect(investmentActivityId('kraken', 'kraken-main', activity)).toBe(investmentActivityId('kraken', 'kraken-main', activity));
    expect(investmentActivityId('kraken', 'kraken-main', activity)).not.toBe(investmentActivityId('kraken', 'kraken-isa', activity));
  });
});

describe('column and pair names', () => {
  it('takes the ticker, not the ISIN, wherever the ISIN column stands', () => {
    const ticker = (text: string) => parseInvestmentCsv('trading212', text).holdings[0]!.ticker;
    expect(ticker('Action,Time,ISIN,Ticker,Name,No. of shares,Price / share\nMarket buy,2026-01-03 09:00:00,XX0000000000,EXMP,Example Fund,2,10')).toBe('EXMP');
    expect(ticker('Action,Time,ISIN,Name,No. of shares,Price / share\nMarket buy,2026-01-03 09:00:00,XX0000000000,Example Fund,2,10')).toBe('XX0000000000');
  });

  it('reads Kraken pairs whose coin starts or ends with X or Z', () => {
    const coins = (pairs: string[]) => parseInvestmentCsv('kraken', ['txid,pair,time,type,price,vol', ...pairs.map((pair, i) => `t${i},${pair},2026-01-0${i + 1} 09:00:00,buy,10,1`)].join('\n'))
      .holdings.map(h => [h.ticker, h.costBasisKnown]);
    expect(coins(['XTZGBP', 'ZETAGBP', 'XXRPZGBP', 'XXBTZGBP', 'USDTZUSD', 'SOLGBP']))
      .toEqual([['XTZ', true], ['ZETA', true], ['XRP', true], ['BTC', true], ['USDT', false], ['SOL', true]]);
  });
});
