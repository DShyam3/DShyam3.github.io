import { describe, expect, it } from 'vitest';
import { costPerMonth } from './cost-per-month';

const on = (purchased_on: string | null, price: number | null = 120, is_wishlist = false) =>
  costPerMonth({ purchased_on, price, is_wishlist }, new Date(2031, 2, 10, 9));

describe('costPerMonth', () => {
  it('divides the price by the whole months owned', () => {
    expect(on('2030-03-10')).toEqual({ months: 12, cost: 10 });
    expect(on('2030-03-11')).toEqual({ months: 11, cost: 120 / 11 });
    expect(on('2030-12-31')).toEqual({ months: 2, cost: 60 });
  });

  it('counts the first month as one, from the day it was bought', () => {
    expect(on('2031-03-10')).toEqual({ months: 1, cost: 120 });
    expect(on('2031-02-11')).toEqual({ months: 1, cost: 120 });
  });

  it('stops counting on the day it went', () => {
    const gone = costPerMonth({ purchased_on: '2030-03-10', price: 120, is_wishlist: false, gone_on: '2030-09-10' }, new Date(2031, 2, 10));
    expect(gone).toEqual({ months: 6, cost: 20 });
  });

  it('says nothing without a price, a day, or a thing owned', () => {
    expect([on(null), on('2030-03-10', null), on('2030-03-10', 0), on('2031-03-11'), on('2030-03-10', 120, true)])
      .toEqual([null, null, null, null, null]);
  });
});
