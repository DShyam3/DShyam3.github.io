import { describe, expect, it } from 'vitest';
import type { BankAccount, MockTransaction } from '../../finance-types';
import { isShop, lastAccountOf, lastCategoryOf, sortFile } from './add-model';

describe('sortFile', () => {
  it('knows each file by what is in it, not by its name', () => {
    expect(sortFile('anything.PDF', '')).toEqual({ what: 'payslip' });
    expect(sortFile('export.csv', 'Date,Description,Amount\n08/09/2026,Corner shop,-12.34')).toEqual({ what: 'statement' });
    expect(sortFile('download.txt', 'OFXHEADER:100\n<OFX><STMTTRN>')).toEqual({ what: 'statement' });
    expect(sortFile('export.csv', 'Action,Time,Ticker,Name,No. of shares,Price / share,Currency (Price / share)\nMarket buy,2026-01-03 09:00:00,ABC,Abc Inc,10,100,GBP')).toEqual({ what: 'investment', provider: 'trading212' });
    expect(sortFile('export.csv', 'txid,ordertxid,pair,time,type,order-type,price,cost,fee,vol\na,b,XXBTZGBP,2026-01-03 09:00:00,buy,market,25000,250,1,0.01')).toEqual({ what: 'investment', provider: 'kraken' });
  });
  it('tells Kraken balances from Trading 212 holdings, and either from a bank list with a balance', () => {
    expect(sortFile('b.csv', 'asset,balance\nXXBT,0.5')).toEqual({ what: 'investment', provider: 'kraken' });
    expect(sortFile('h.csv', 'Name,Ticker,Quantity\nAbc Inc,ABC,10')).toEqual({ what: 'investment', provider: 'trading212' });
    expect(sortFile('r.csv', 'Type,Started Date,Completed Date,Currency,Balance\nCARD,bad,bad,GBP,100')).toEqual({ what: 'statement' });
  });
  it('sends a table it cannot read to the statement page, and refuses the rest', () => {
    expect(sortFile('odd.csv', 'a,b\n1,2')).toEqual({ what: 'statement' });
    expect(sortFile('photo.heic', '')).toBeNull();
  });
});

const tx = (over: Partial<MockTransaction>): MockTransaction => ({ id: 'x', name: 'Corner Shop', amount: 5, date: '2026-12-01', category: 'Groceries', isReviewed: true, ...over });

describe('first guesses', () => {
  it('files a shop where its last payment went, on the same side', () => {
    const rows = [tx({}), tx({ date: '2026-12-09', category: 'Eating out' }), tx({ date: '2026-12-10', category: 'Uncategorised' }), tx({ date: '2026-12-11', amount: -5, category: 'Refund' })];
    expect(lastCategoryOf('corner shop', false, rows)).toBe('Eating out');
    expect(lastCategoryOf('corner shop', true, rows)).toBe('Refund');
    expect(lastCategoryOf('somewhere else', false, rows)).toBe('');
  });
  it('takes a known shop or one paid before for a shop, not a person', () => {
    expect(isShop('Tesco', [])).toBe(true);
    expect(isShop('corner shop', [tx({})])).toBe(true);
    expect(isShop('Corner Shop', [tx({ amount: -5 })])).toBe(false);
  });
  it('uses the last account typed into, unless it has closed', () => {
    const account = (id: string, closedOn?: string) => ({ id, closedOn }) as BankAccount;
    const rows = [tx({ id: 'manual-1', bankAccountId: 'cash' }), tx({ id: 'bank', date: '2026-12-20', bankAccountId: 'main' })];
    expect(lastAccountOf(rows, [account('cash'), account('main')])).toBe('cash');
    expect(lastAccountOf(rows, [account('cash', '2026-12-05')])).toBeUndefined();
    expect(lastAccountOf([], [account('cash')])).toBeUndefined();
  });
});
