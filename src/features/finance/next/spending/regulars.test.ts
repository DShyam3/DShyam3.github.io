import { describe, expect, it } from 'vitest';
import type { MockTransaction } from '../../finance-types';
import { regularsOf, sumOf } from './regulars';

let id = 0;
const pay = (date: string, merchant: string, amount: number, category = 'Wants'): MockTransaction => ({ id: `p${id++}`, date, name: merchant, merchant, amount, category, isReviewed: true });
/** One payment on the day, in each of the months. */
const on = (day: string, months: readonly string[], merchant: string, amount: number, category?: string) => months.map(month => pay(`${month}-${day}`, merchant, amount, category));
const NOW = ['2029-02', '2029-03', '2029-04', '2029-05', '2029-06'];
const BEFORE = ['2028-02', '2028-03', '2028-04', '2028-05', '2028-06'];
const TODAY = '2029-07-10';
const old = pay('2027-01-01', 'Mock Books', 3);
const of = (...rows: MockTransaction[][]) => regularsOf({ ledger: [old, ...rows.flat()], cardIds: new Set(), dismissed: new Set(), today: TODAY });
const names = (...rows: MockTransaction[][]) => of(...rows).places.map(place => place.name);

describe('regularsOf', () => {
  it('adds up 12 months of a place, beside the 12 before', () => {
    const { places, comparable } = of(on('03', NOW, 'GREGGS PLC 1234', 2.1), on('09', NOW, 'Greggs', 3.15), on('03', BEFORE, 'Greggs', 1.05));
    expect(places).toEqual([{ key: 'greggs', shop: 'greggs', name: 'Greggs', kind: 'eating', spent: 26.25, visits: 10, before: 5.25 }]);
    expect(comparable).toBe(true);
  });
  it('splits the years on the day, and counts neither twice nor what is dated ahead', () => {
    const edges = [pay('2028-07-10', 'Greggs', 1), pay('2028-07-11', 'Greggs', 10), pay('2027-07-10', 'Greggs', 100), pay('2027-07-11', 'Greggs', 1000), pay('2029-07-11', 'Greggs', 10000)];
    const [greggs] = of(on('03', NOW, 'Greggs', 2), edges).places;
    expect([greggs!.spent, greggs!.visits, greggs!.before]).toEqual([20, 6, 1001]);
  });
  it('wants five visits over three months', () => {
    expect(names(on('03', NOW.slice(1), 'Greggs', 2))).toEqual([]);
    expect(names(['03', '04', '05', '06', '07', '08'].flatMap(day => on(day, NOW.slice(0, 2), 'Greggs', 2)))).toEqual([]);
  });
  it('leaves out what comes once a month, unless it is food', () => {
    expect(names(on('03', NOW, 'Example Dentist', 20))).toEqual([]);
    expect(names(on('03', NOW, 'Example Barber', 20), on('20', NOW.slice(0, 1), 'Example Barber', 20))).toEqual([]);
    expect(names(on('03', NOW, 'Example Barber', 20), on('20', NOW.slice(0, 2), 'Example Barber', 20))).toEqual(['Example Barber']);
    expect(names(on('03', NOW, 'Subway', 20))).toEqual(['Subway']);
  });
  it('leaves out app stores, phone networks and people', () => {
    const twice = (merchant: string) => [on('03', NOW, merchant, 5), on('19', NOW, merchant, 5)].flat();
    expect(names(twice('Apple / iTunes'), twice('EE Limited'), twice('LEBARA'), twice('To Jo Mockton'), twice('To Mum'), twice('CASH WITHDRAWAL'))).toEqual([]);
    expect(names(twice('AMZNMktplace*AB12C amazon.co.uk'))).toEqual(['Amazon']);
  });
  it('sorts places by the brand, or by how they are filed', () => {
    const { places } = of(on('01', NOW, 'Tesco Stores', 50), on('02', NOW, 'SUBWAY12345', 40), on('03', NOW, 'Kiln Cafe', 30, 'Eating out'), on('04', NOW, 'Greenleaf Market', 20, 'Groceries'));
    expect(places.map(place => place.kind)).toEqual(['groceries', 'eating', 'eating', 'groceries']);
  });
  it('leaves a supermarket’s phone network and bank out of its groceries', () => {
    expect(of(on('01', NOW, 'Tesco Stores 123', 10), on('05', NOW, 'TESCO MOBILE', 12), on('06', NOW, 'TESCO BANK', 100)).places.map(place => place.spent)).toEqual([50]);
  });
  it('knows brands listed for their logo alone', () => {
    const { places } = of(on('01', NOW, 'Itsu', 9), on('02', NOW, 'SPAR WOOLSTON', 8), on('04', NOW, 'TESCO PFS 1234', 40), on('05', NOW.slice(0, 2), 'TESCO PFS 1234', 40));
    expect(places.map(({ name, kind }) => [name, kind])).toEqual([['Tesco petrol', 'travel'], ['Itsu', 'eating'], ['Spar Woolston', 'groceries']]);
  });
  it('keeps a supermarket’s petrol apart from its food', () => {
    const { places } = of(on('01', NOW, 'SAINSBURYS PETROL', 50), on('15', NOW.slice(0, 2), 'SAINSBURYS PETROL', 50), on('02', NOW, 'SAINSBURYS S/MKTS', 9));
    expect(places.map(({ name, shop, kind, spent }) => [name, shop, kind, spent])).toEqual([["Sainsbury's petrol", 'sainsburys', 'travel', 350], ["Sainsbury's", 'sainsburys', 'groceries', 45]]);
  });
  it('still lists one no longer visited, last', () => {
    expect(of(on('03', BEFORE, 'Costa', 4), on('03', NOW, 'Greggs', 1)).places.map(place => [place.name, place.spent, place.before])).toEqual([['Greggs', 5, 0], ['Costa Coffee', 0, 20]]);
  });
  it('says when the records are too short to compare', () => {
    const ledger = on('03', NOW, 'Greggs', 2);
    expect(regularsOf({ ledger, cardIds: new Set(), dismissed: new Set(), today: TODAY }).comparable).toBe(false);
    // Interest from years ago says nothing of the card that pays at the till.
    const short = regularsOf({ ledger: [...on('03', BEFORE, 'Costa', 4), { ...old, name: 'Interest', merchant: 'Interest' }], cardIds: new Set(), dismissed: new Set(), today: TODAY });
    expect(short).toEqual({ comparable: false, places: [] });
  });
});

describe('sumOf', () => {
  const { places } = of(on('03', NOW, 'Greggs', 1.1), on('03', NOW, 'Subway', 8), on('03', BEFORE, 'Subway', 2), on('03', BEFORE, 'Costa', 4));
  it('adds the places up, and finds what moved the most', () => {
    const { spent, before, up, down } = sumOf(places);
    expect([spent, before, up?.name, down?.name]).toEqual([45.5, 30, 'Subway', 'Costa Coffee']);
  });
  it('has nothing to say when nothing moved', () => {
    expect(sumOf([{ ...places[0]!, spent: 5, before: 5 }])).toMatchObject({ up: null, down: null });
    expect(sumOf([])).toEqual({ spent: 0, before: 0, up: null, down: null });
  });
});
