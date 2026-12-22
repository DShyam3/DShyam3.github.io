import { describe, expect, it } from 'vitest';
import { parseQuickPayment } from './quick-entry';

const TODAY = '2026-12-22'; // a Tuesday
const read = (line: string) => {
  const p = parseQuickPayment(line, TODAY);
  return p && [p.name, p.moneyIn ? -p.amount : p.amount, p.date];
};

describe('parseQuickPayment', () => {
  it.each([
    ['12.50 coffee yesterday', ['Coffee', 12.5, '2026-12-21']],
    ['coffee £4', ['Coffee', 4, TODAY]],
    ['Lunch at the pub 18', ['Lunch at the pub', 18, TODAY]],
    ['£1,250.00 rent on 1 dec', ['Rent', 1250, '2026-12-01']],
    ['2 coffees 7.50 friday', ['2 coffees', 7.5, '2026-12-18']],
    ['5 bagels £6', ['5 bagels', 6, TODAY]],
    ['+20 from sam', ['Sam', -20, TODAY]],
    ['20 from sam monday', ['Sam', -20, '2026-12-21']],
    ['taxi 9 3 days ago', ['Taxi', 9, '2026-12-19']],
    ['30 gift 25/12', ['Gift', 30, '2025-12-25']],
    ['30 gift 14th November 2025', ['Gift', 30, '2025-11-14']],
    ['8 snack 2026-12-20', ['Snack', 8, '2026-12-20']],
    ['.99 app', ['App', 0.99, TODAY]],
    ['6 toast last tuesday', ['Toast', 6, '2026-12-15']],
    ['6 toast tuesday', ['Toast', 6, TODAY]],
    ['6 toast fri', ['Toast', 6, '2026-12-18']],
    ['6 toast on mon', ['Toast', 6, '2026-12-21']],
    ['sat nav 80', ['Sat nav', 80, TODAY]],
    ['sun cream 8', ['Sun cream', 8, TODAY]],
    ['24/7 gym 30', ['24/7 gym', 30, TODAY]],
    ['8 snack next friday', ['Snack next friday', 8, TODAY]],
    ['3 beers 15', ['3 beers', 15, TODAY]],
    ['20 lunch for 2', ['Lunch for 2', 20, TODAY]],
    ['-20 from sam', ['Sam', 20, TODAY]],
    ['-£20 from sam', ['Sam', 20, TODAY]],
  ])('%s', (line, expected) => expect(read(line)).toEqual(expected));

  it('takes "from" a shop as spending', () => {
    expect(parseQuickPayment('£20 from Tesco', TODAY, name => name === 'Tesco')).toMatchObject({ name: 'Tesco', moneyIn: false });
    expect(parseQuickPayment('+20 from Tesco', TODAY, () => true)).toMatchObject({ moneyIn: true });
  });

  it('waits for both a name and an amount', () => {
    for (const line of ['', 'coffee', '12.50', '12.50 yesterday', '0 coffee', '£ coffee', '12 -']) expect(read(line)).toBeNull();
  });

  it('leaves a day that is not one, or has not come, in the name', () => {
    expect(read('5 stamps 31 feb')).toEqual(['Stamps 31 feb', 5, TODAY]);
    expect(read('5 stamps 25/12/2026')).toEqual(['Stamps 25/12/2026', 5, TODAY]);
  });

  it('uses the day it is given for a line that names none, and real dates for one that does', () => {
    const on = (line: string) => parseQuickPayment(line, TODAY, undefined, '2026-12-03')?.date;
    expect(['4 coffee', '4 coffee today', '4 coffee yesterday', '4 coffee 20 dec'].map(on)).toEqual(['2026-12-03', TODAY, '2026-12-21', '2026-12-20']);
  });
});
