import { describe, expect, it } from 'vitest';
import { candidateMatchesBill, detectRecurringPayments, recurringPaymentKey, recurringPayments } from './recurring-detection';
import { allTime, candidateOfPast, everySubscription, pastOf } from './subscription-history';
import { detectSubscriptionLifecycles, subscriptionPayments } from './subscription-lifecycle';
import { subscriptionsOf } from './subscriptions';
import type { MockTransaction, RecurringBill } from './types';

// Every name, price and date here is made up, but for the prices a shop shows everybody.
const TODAY = '2027-03-10';
let n = 0;
const row = (name: string, amount: number, date: string, accountId = 'card', category = ''): MockTransaction =>
  ({ id: `h${++n}`, name, amount, date, accountId, category, isReviewed: true });
const months = (name: string, amount: number, year: number, from: number, to: number, accountId?: string) =>
  Array.from({ length: to - from + 1 }, (_, i) => row(name, amount, `${year}-${String(from + i).padStart(2, '0')}-05`, accountId));
const bill = (name: string, more: Partial<RecurringBill>): RecurringBill =>
  ({ id: name, name, amount: 9, frequency: 'monthly', dueDate: 5, category: '', isPaid: false, detectionKey: recurringPaymentKey(name, 'card'), ...more });
const every = (ledger: MockTransaction[], bills: RecurringBill[] = []) => {
  const paidByBill = new Map(bills.map(one => [one.id, recurringPayments(ledger.filter(tx => tx.amount > 0), one, TODAY)]));
  const candidates = detectRecurringPayments(ledger, TODAY).filter(one => !bills.some(known => candidateMatchesBill(one, known)));
  const rows = { bills, paidByBill, candidates, ledger, all: ledger, today: TODAY };
  return everySubscription(rows, subscriptionsOf(rows), detectSubscriptionLifecycles(subscriptionPayments(ledger), TODAY).subscriptions);
};
const short = (ledger: MockTransaction[], bills?: RecurringBill[]) => every(ledger, bills).map(one => [one.name, one.current, one.spent]);

const PHONES = [...months('EE LIMITED', 20, 2025, 1, 6), ...months('VODAFONE LTD', 10, 2025, 7, 12), ...months('Lebara', 5, 2027, 1, 3)];

describe('every subscription there has been', () => {
  it('keeps the ones that ended, with their dates and what they cost', () => {
    const all = every(PHONES);
    expect(all.map(one => [one.name, one.current, one.first, one.last, one.spent])).toEqual([
      ['EE', false, '2025-01-05', '2025-06-05', 120], ['Vodafone', false, '2025-07-05', '2025-12-05', 60], ['Lebara', true, '2027-01-05', '2027-03-05', 15]]);
    expect(pastOf(all).map(one => one.name)).toEqual(['Vodafone', 'EE']);
  });

  it('knows a network whose reference changes every month, whatever its category', () => {
    const ledger = Array.from({ length: 5 }, (_, i) => row(`EE Limited - Q1000000${i}`, 15, `2025-0${i + 1}-24`, 'card', 'Utilities'));
    expect(short([...ledger, row('From EE LIMITED - Q20000000', -10, '2025-06-11')])).toEqual([['EE', false, 65]]);
    expect(short(months('Apple / iTunes', 6.49, 2025, 1, 6))).toEqual([['Apple, £6.49', false, 38.94]]);
    expect(short([row('EE Roadside Cafe', 9, '2025-01-04'), row('Three Example Pubs', 9, '2025-01-04')])).toEqual([]);
  });

  it('joins an older price on another card to the same place when the bank prints a code after its name', () => {
    const name = 'Everyone Active AB12345678';
    const ledger = [...months(name, 20, 2025, 1, 6, 'old'), ...months(name, 35, 2026, 9, 12), ...months(name, 35, 2027, 1, 3)];
    expect(every(ledger, [bill('Swimming', { amount: 35, detectionKey: recurringPaymentKey(name, 'card') })])).toHaveLength(1);
  });

  it('counts what a store charged only once it is named', () => {
    const passes = months('Apple / iTunes', 6.49, 2025, 1, 6);
    const later = (rows: MockTransaction[]) => rows.map(one => ({ ...one, date: one.date.replace(/05$/, '18') }));
    // A pass can cost what a known plan does.
    const ledger = [...passes, ...later(months('Apple / iTunes', 5.99, 2025, 1, 6))];
    expect(every(ledger).map(one => [one.name, one.unsure])).toEqual([['Apple, £6.49', true], ['Apple Music', true]]);
    expect(allTime(every(ledger), TODAY).total).toBe(0);
    // One still paid takes in what led up to it, and not a pass bought all through it.
    const music = later([...months('Apple / iTunes', 10.99, 2026, 1, 12), ...months('Apple / iTunes', 10.99, 2027, 1, 2)]);
    expect(every([...music, ...months('Apple / iTunes', 5.99, 2026, 3, 8)]).map(one => [one.name, one.spent, one.unsure])).toEqual([['Apple Music', 153.86, false], ['Apple, £5.99', 35.94, true]]);
    expect(short([...music, ...later(months('Apple / iTunes', 5.99, 2025, 5, 12))])).toEqual([['Apple Music', true, 201.78]]);
    // Saved under the store's bare name, it is still only its own prices.
    const bare = bill('Apple Music', { amount: 10.99, detectionKey: recurringPaymentKey('Apple / iTunes', 'card') });
    expect(short([...music, ...months('Apple / iTunes', 6.49, 2026, 3, 8)], [bare])).toEqual([['Apple Music', true, 153.86], ['Apple, £6.49', false, 38.94]]);
    const { key, amount } = candidateOfPast(every(passes)[0]!);
    const named = every(ledger, [bill('Example Video', { status: 'inactive', amount, detectionKey: key, category: 'Bills' })]);
    expect(allTime(named, TODAY).total).toBe(38.94);
  });

  it('adds it all up by year and by what it is for', () => {
    const total = allTime(every([...PHONES, ...months('SPOTIFY', 6, 2025, 1, 4)]), TODAY);
    expect(total).toMatchObject({ total: 219, since: '2025-01-05', years: [{ year: '2025', spent: 204 }, { year: '2026', spent: 0 }, { year: '2027', spent: 15 }] });
    expect(total.lines.map(line => [line.name, line.spent, line.share, line.of.length])).toEqual([['Phone', 195, 89, 3], ['Spotify', 24, 11, 1]]);
    expect(allTime([], TODAY)).toEqual({ total: 0, since: undefined, years: [], lines: [] });
  });

  it('takes off refunds and what people paid back, once', () => {
    const ended = months('EE LIMITED', 20, 2025, 1, 6);
    // Linked ones are already off the row.
    expect(short([...ended, { ...row('EE LIMITED', 5, '2025-07-05'), bankAmount: 20, chargedAmount: 5 }, row('EE LIMITED', -20, '2025-07-20'), row('From Alex Example', -10, '2025-07-21')])).toEqual([['EE', false, 105]]);
    expect(short([...months('PUREGYM', 25, 2025, 1, 6), row('From PUREGYM', -25, '2025-06-20')])).toEqual([['PureGym', false, 125]]);
    expect(short([...months('PUREGYM', 25, 2025, 1, 6), row('(Refund) - PureGym', -25, '2025-06-20')])).toEqual([['PureGym', false, 125]]);
    // Someone's share, said to be for it; not their pay.
    expect(short([...months('NETFLIX.COM', 18, 2025, 1, 2), row('From Alex Example Netflix', -9, '2025-02-06'), row('NETFLIX PAYROLL', -900, '2025-02-08')])).toEqual([['Netflix', false, 27]]);
    // A store's refund counts for the one at its price.
    const store = 'Apple / iTunes';
    expect(short([...months(store, 2.99, 2025, 1, 6), row(store, -2.99, '2025-06-09'), row(store, -40, '2025-06-09')])).toEqual([['iCloud+', false, 14.95]]);
  });

  it('leaves out shops, fares, people, instalments and single buys', () => {
    expect(short([
      ...months('Tesco', 9, 2025, 1, 9), ...months('To Alex Example', 9, 2025, 1, 9), ...months('Alex Example Money', 50, 2025, 1, 9), ...months('Example Makers', 80, 2025, 1, 3), ...months('Transport for London', 9, 2025, 1, 9),
      row('Apple / iTunes', 2.99, '2025-03-01'), row('Apple / iTunes', 30, '2025-05-01'),
    ])).toEqual([]);
    // A bank's card paid off, and an arena: neither belongs to what shares its brand.
    expect(short([...months('CLUB LLOYDS FEE', 5, 2025, 1, 6), ...months('LLOYDS ULTRA', 300, 2025, 1, 6), ...months('O2 - D11111111', 12, 2025, 1, 6), row('O2 ACADEMY LEEDS', 17, '2025-04-20')])).toEqual([['O2', false, 72], ['Club Lloyds', false, 30]]);
    expect(short(months('PUREGYM', 25, 2025, 1, 6))).toEqual([['PureGym', false, 150]]);
  });

  it('leaves out a transfer, and names that only look like a plan', () => {
    expect(short([...months('CLUB LLOYDS FEE', 5, 2025, 1, 6), row('Club Lloyds', 300, '2025-03-01', 'card', 'Transfer')])).toEqual([['Club Lloyds', false, 30]]);
    expect(short([row('SMARTY PANTS LAUNDRY', 9, '2025-03-01'), row('DISNEY ON ICE', 80, '2025-03-01'), row('VODAFONE BROADBAND', 30, '2025-03-01')])).toEqual([]);
  });

  it('keeps one of two to the same plan that was stopped', () => {
    const [a, b] = [months('O2 - D11111111', 12, 2026, 7, 12), [...months('O2 - D22222222', 9, 2026, 7, 12), ...months('O2 - D22222222', 9, 2027, 1, 3)]];
    const line = (id: string, name: string, more = {}) => bill(id, { name: 'O2', detectionKey: recurringPaymentKey(name, 'card'), ...more });
    expect(every([...a, ...b], [line('a', 'O2 - D11111111', { status: 'inactive' }), line('b', 'O2 - D22222222')]).map(one => [one.current, one.spent, one.bill?.id])).toEqual([[true, 81, undefined], [false, 72, 'a']]);
  });

  it('keeps one stopped by hand, and hides one answered no for good', () => {
    const gym = months('Example Gym Club', 25, 2025, 1, 3);
    expect(every(gym, [bill('Example Gym Club', { status: 'inactive' })])).toMatchObject([{ name: 'Example Gym Club', current: false, spent: 75, bill: { id: 'Example Gym Club' } }]);
    const out = { status: 'dismissed' as const, plan: { out: true } };
    for (const ledger of [months('PUREGYM', 25, 2025, 1, 6), months('EE LIMITED', 20, 2025, 1, 6), [...months('EE LIMITED', 20, 2025, 1, 3, 'old'), ...months('EE LIMITED', 20, 2025, 4, 9)], months('Apple / iTunes', 6.49, 2025, 1, 6), [...months('Apple / iTunes', 6.49, 2025, 1, 3, 'old'), ...months('Apple / iTunes', 6.49, 2025, 4, 9)]]) {
      const [past] = every(ledger);
      const { key, amount } = candidateOfPast(past!);
      expect(short(ledger, [bill('x', { ...out, name: past!.name, amount, detectionKey: key })])).toEqual([]);
    }
  });
});
