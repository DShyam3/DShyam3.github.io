import { expect, it } from 'vitest';
import type { Subscription } from '@/lib/finance/subscriptions';
import { priceText, sizeText, sizeTyped } from './subscription-words';

it('reads a size as it is typed, and writes it short', () => {
  expect(['812', ' 812 gb', '1.2TB', '.5 tb', '', 'lots', '-3', '1,2'].map(sizeTyped)).toEqual([812, 812, 1200, 500, undefined, null, null, null]);
  expect([812, 999.5, 1200, 5000].map(sizeText)).toEqual(['812 GB', '999.5 GB', '1.2 TB', '5 TB']);
});

it('says what one costs by how it is really paid', () => {
  const sub = (more: object, bill: object = {}) => ({ bill: { amount: 6, frequency: 'monthly', ...bill }, free: false, usual: null, ...more }) as Subscription;
  const say = (one: Subscription) => priceText(one, '2027-03-10');
  expect(say(sub({}))).toBe('£6.00 a month');
  expect(say(sub({ free: true }))).toBe('£6.00 a month, given back each time');
  expect(say(sub({ usual: { total: 105, times: 5, skips: true } }))).toBe('£21.00 a time, 5 in the last year');
  expect(say(sub({ usual: { total: 141, times: 12, skips: false } }))).toBe('about £11.75 a month');
  expect(say(sub({}, { plan: { next: { amount: 8, from: '2027-09-02' } } }))).toBe('£6.00 a month, £8.00 from 2 Sept');
});
