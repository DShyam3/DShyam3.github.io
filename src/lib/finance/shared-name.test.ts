import { describe, expect, it } from 'vitest';
import { expectedRepeats } from './expected-repeats';
import { bankNames, billLikeCandidate, candidateMatchesBill, detectionKeys, detectRecurringPayments, draftFromCandidate, followBills, joinDetectionKeys, joinSameShop, recurringPaymentKey, recurringPayments } from './recurring-detection';
import { pricedAt, subscriptionsByPrice, yearlyByDate } from './shared-name';
import { candidateOfPast } from './subscription-history';
import { detectSubscriptionLifecycles } from './subscription-lifecycle';
import { applyTransactionNetting } from './tx-netting';
import type { MockTransaction, RecurringBill } from './types';

const TODAY = '2026-12-12';
let n = 0;
const paid = (name: string, amount: number, dates: string[], accountId = 'card'): MockTransaction[] =>
  dates.map(date => ({ id: `t${++n}`, name, amount, date, accountId, category: '', isReviewed: true }));
const on = (day: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `2026-${String(from + i).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
const STORE = 'Apple / iTunes';

// Made up: music goes from a student price to the full one, storage stops, and one film is bought in between.
const music = [...paid(STORE, 4, on(7, 4, 10)), ...paid(STORE, 7.5, ['2026-11-07'])];
const storage = [...paid(STORE, 2, ['2026-05-21', '2026-06-22']), ...paid(STORE, 2, on(21, 7, 9))];
const store = [...music, ...storage, ...paid(STORE, 13, ['2026-08-02'])];
// The town after the name changes, and so does the card. The bigger one is not part of it.
const chat = [
  ...paid('OPENAI *CHATGPT SUBSCR LEEDS GB', 9, ['2026-07-03', '2026-08-03'], 'old'),
  ...paid('OPENAI *CHATGPT SUBSCR YORK GB', 9, ['2026-09-03', '2026-10-05']),
  ...paid('OPENAI *CHATGPT SUBSCR BATH GB', 9, ['2026-11-04']),
  ...paid('OPENAI YORK GB', 40, ['2026-09-19']),
];

describe('one name, several subscriptions', () => {
  const found = joinSameShop(detectRecurringPayments(store, TODAY));

  it('tells them apart by price and day, and follows one through a new price', () => {
    expect(found.map(c => [c.amount, c.frequency, c.lastPaidDate, c.stale, c.payments.length]).sort()).toEqual([
      [2, 'monthly', '2026-09-21', true, 5],
      [7.5, 'monthly', '2026-11-07', false, 8],
    ]);
  });

  it('gives each bill its own payments, and names them by price', () => {
    const [full, small] = [found.find(c => c.amount === 7.5)!, found.find(c => c.amount === 2)!];
    const bill: RecurringBill = { ...draftFromCandidate(full), id: 'music' };
    expect(bill.name).toBe('Apple');
    expect(recurringPayments(store, bill, TODAY).map(tx => tx.id).sort()).toEqual(music.map(tx => tx.id).sort());
    expect(bankNames(bill.detectionKey, music)).toMatchObject([{ name: `${STORE}, £7.50`, count: 1 }, { name: `${STORE}, £4.00`, count: 7 }]);
    expect([candidateMatchesBill(full, bill), candidateMatchesBill(small, bill)]).toEqual([true, false]);
    expect(billLikeCandidate(small, [bill], new Map([['music', music]]))).toBeUndefined();
  });

  it('knows its payments whether or not a share of each was paid back', () => {
    const plan = [...paid(STORE, 16, on(7, 5, 11)), ...paid(STORE, 3, ['2026-06-20', '2026-08-02'])];
    const shares = paid('Example Person', -8, on(9, 5, 10));
    const net = applyTransactionNetting([...plan, ...shares], shares.map((tx, i) => ({ parentTransactionId: plan[i]!.id, inflowTransactionId: tx.id, kind: 'reimbursement' as const })));
    const [whole, less] = [plan, net].map(rows => detectRecurringPayments(rows, TODAY));
    expect(less!.map(c => c.key)).toEqual(whole!.map(c => c.key));
    const bill: RecurringBill = { ...draftFromCandidate(whole![0]!), id: 'plan' };
    expect(recurringPayments(net, bill, TODAY)).toHaveLength(7);
  });

  it('stays hidden where the whole name was turned down', () => {
    const no: RecurringBill = { id: 'no', name: 'Apple', amount: 1, dueDate: 1, isPaid: false, frequency: 'monthly', status: 'dismissed', detectionKey: recurringPaymentKey(STORE, 'card') };
    expect(found.every(c => candidateMatchesBill(c, no))).toBe(true);
  });

  it('lists what is still paid, and what was cancelled, as subscriptions of their own', () => {
    const { subscriptions, monthlyBurn } = detectSubscriptionLifecycles(store, TODAY);
    expect(subscriptions.map(s => [s.canonicalName, s.status, s.currentAmount])).toEqual([['Apple', 'active', 7.5], ['Apple', 'cancelled', 2]]);
    expect(monthlyBurn).toBe(7.5);
    expect(new Set(subscriptions.map(s => s.id)).size).toBe(2);
    expect(subscriptions.flatMap(s => s.paymentIds).sort()).toEqual([...music, ...storage].map(tx => tx.id).sort());
    expect(subscriptions[0]!.priceHistory).toMatchObject([{ from: 4, to: 7.5, changedOn: '2026-11-07' }]);
  });
});

describe('one subscription, several names', () => {
  it('is followed from town to town and card to card', () => {
    const [one, ...rest] = detectRecurringPayments(chat, TODAY);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ amount: 9, frequency: 'monthly', lastPaidDate: '2026-11-04', stale: false, accountId: 'card' });
    expect(one!.payments).toHaveLength(5);
    expect(detectionKeys(one!.key)).toHaveLength(3);
    expect(draftFromCandidate(one!).name).toBe('OpenAI');
    expect(detectSubscriptionLifecycles(chat, TODAY).subscriptions).toMatchObject([{ canonicalName: 'OpenAI', status: 'active', currentAmount: 9, paymentCount: 5 }]);
  });

  it('is expected again next month', () => {
    const next = expectedRepeats({ today: TODAY, payments: chat, ownMoney: new Set(), cardPayments: new Map(), accounts: [], bills: [], paid: new Map() });
    expect(next.map(r => [r.bill.name, r.bill.amount])).toEqual([['OpenAI', 9]]);
  });

  it('keeps its bill the month the name, card or price changes', () => {
    const first = detectRecurringPayments(chat.filter(tx => tx.date < '2026-10-01'), '2026-10-01');
    const bill: RecurringBill = { ...draftFromCandidate(first[0]!), id: 'chat' };
    expect(recurringPayments(chat, bill, TODAY)).toHaveLength(4);
    const [followed] = followBills([bill], detectRecurringPayments(chat, TODAY));
    expect(recurringPayments(chat, followed!, TODAY)).toHaveLength(5);
    // Nothing new: the same bill, and an older name taken off by hand stays off.
    expect(followBills([followed!], detectRecurringPayments(chat, TODAY))[0]).toBe(followed);
    const fewer = { ...followed!, detectionKey: JSON.stringify(detectionKeys(followed!.detectionKey).slice(1)) };
    expect(followBills([fewer], detectRecurringPayments(chat, TODAY))[0]).toBe(fewer);
    const byHand: RecurringBill = { id: 'x', name: 'Rent', amount: 1, dueDate: 1, isPaid: false, frequency: 'monthly' };
    expect(followBills([byHand], detectRecurringPayments(chat, TODAY))[0]).toBe(byHand);
  });

  it('leaves a name taken off by hand off, and lists it so it can go back on', () => {
    const found = detectRecurringPayments(chat, TODAY);
    const [newest, ...older] = detectionKeys(found[0]!.key).reverse();
    const bill: RecurringBill = { ...draftFromCandidate(found[0]!), id: 'chat', detectionKey: joinDetectionKeys(older, [newest!, ...older]) };
    expect(detectionKeys(bill.detectionKey)).toEqual(older);
    expect(followBills([bill], found)[0]).toBe(bill);
    expect(bankNames(bill.detectionKey, chat).map(name => name.key)).toContain(newest);
    expect(followBills([{ ...bill, detectionKey: joinDetectionKeys(older) }], found)[0]!.detectionKey).toContain('bath');
  });

  it('gives one payment to one bill, the active one first', () => {
    const found = detectRecurringPayments(chat, TODAY);
    const [leeds, york, bath] = detectionKeys(found[0]!.key);
    const bill = (id: string, key: string, status: RecurringBill['status'] = 'active'): RecurringBill => ({ ...draftFromCandidate(found[0]!), id, status, detectionKey: key });
    const two = followBills([bill('a', leeds!), bill('b', york!)], found);
    expect(two.map(b => detectionKeys(b.detectionKey))).toEqual([[leeds], [york, bath]]);
    const stopped = followBills([bill('old', leeds!, 'inactive'), bill('now', leeds!)], found);
    expect(stopped.map(b => detectionKeys(b.detectionKey).length)).toEqual([1, 3]);
  });

  it('is followed out of a name that had its own rhythm', () => {
    const rows = [...paid('OPENAI *CHATGPT SUBSCR LEEDS GB', 9, on(3, 5, 9)), ...paid('OPENAI *CHATGPT SUBSCR YORK GB', 9, on(3, 10, 11), 'new')];
    const [one, ...rest] = detectRecurringPayments(rows, TODAY);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ accountId: 'new', stale: false });
    expect(one!.payments).toHaveLength(7);
  });
});

describe('what is not a subscription', () => {
  const none = (rows: MockTransaction[]) => expect(subscriptionsByPrice(rows)).toEqual([]);

  it('leaves out one price paid on any day, a price paid twice, and groceries', () => {
    none(paid(STORE, 2, ['2026-05-02', '2026-06-10', '2026-06-28', '2026-07-15', '2026-08-23', '2026-09-08']));
    none(paid(STORE, 2, on(7, 5, 6)));
    none(paid('TESCO STORES 2891', 3.4, on(7, 5, 11)));
    none(paid('NANDOS LEEDS', 12.5, on(7, 5, 11)));
  });

  it('leaves out names no brand list knows, which may be a friend', () => {
    none([...paid('Example Person', 20, on(7, 5, 11)), ...paid('Example Person', 35, on(16, 5, 11))]);
  });

  it('does not take a much dearer payment, or one on another day, for a new price', () => {
    const rows = paid(STORE, 4, on(7, 4, 10));
    expect(subscriptionsByPrice([...rows, ...paid(STORE, 90, ['2026-11-07'])])[0]).toHaveLength(7);
    expect(subscriptionsByPrice([...rows, ...paid(STORE, 5, ['2026-11-11'])])[0]).toHaveLength(7);
    // The same price, a few days late, comes before another on the day.
    expect(subscriptionsByPrice([...rows, ...paid(STORE, 5, ['2026-11-07']), ...paid(STORE, 4, ['2026-11-10'], 'new')])[0]!.at(-1)).toMatchObject({ amount: 4, date: '2026-11-10' });
  });
});

describe('yearly and paused subscriptions', () => {
  // Made up: a yearly plan that goes up every April, among other things bought from the same store.
  const yearly = [...paid(STORE, 40, ['2024-04-03']), ...paid(STORE, 48, ['2025-04-03']), ...paid(STORE, 55, ['2026-04-04'])];

  it('finds a yearly one under a shared name though its price goes up', () => {
    const found = detectRecurringPayments([...yearly, ...store, ...paid(STORE, 90, ['2025-10-09'])], TODAY).find(c => c.frequency === 'annually')!;
    expect(found).toMatchObject({ amount: 55, lastPaidDate: '2026-04-04', stale: false });
    expect(found.payments.map(row => row.amount)).toEqual([40, 48, 55]);
  });

  it('needs three years, or two at one price', () => {
    const often = (rows: MockTransaction[]) => detectRecurringPayments([...rows, ...store], TODAY).filter(c => c.frequency === 'annually').length;
    expect(often(yearly.slice(1))).toBe(0);
    expect(often([...paid(STORE, 48, ['2025-04-03']), ...paid(STORE, 48, ['2026-04-04'])])).toBe(1);
    expect(often([...paid(STORE, 6, ['2025-04-03']), ...paid(STORE, 6, ['2026-04-04'])])).toBe(0);
  });

  it('finds one that skipped months and came back, but not a shop visited twice in a month', () => {
    const back = paid('Example Lenses - D100', 21, ['2025-10-24', '2025-12-24', '2026-03-24', '2026-09-24', '2026-10-26', '2026-11-24']);
    expect(detectRecurringPayments(back, TODAY)).toMatchObject([{ amount: 21, frequency: 'monthly', lastPaidDate: '2026-11-24' }]);
    expect(detectRecurringPayments([...back, ...paid('Example Lenses - D100', 21, ['2026-09-28'])], TODAY)).toEqual([]);
    // One pair of frames among many payments does not hide it, and is not one of them.
    const longer = [...paid('Example Lenses - D100', 21, ['2025-01-24', '2025-02-24', '2025-03-24', '2025-04-24']), ...back];
    const found = detectRecurringPayments([...longer, ...paid('Example Lenses - D100', 80, ['2025-10-30'])], TODAY);
    expect(found.map(c => [c.frequency, c.payments.length])).toEqual([['monthly', 10]]);
    // Nor does a steady year at an older price.
    const older = paid('PureGym - D100', 19, ['2024-01-24', '2024-02-26', '2024-03-25', '2024-04-24', '2024-05-24', '2024-06-24']);
    expect(detectRecurringPayments([...older, ...back.map(row => ({ ...row, name: 'PureGym - D100' }))], TODAY).filter(c => !c.stale)).toMatchObject([{ amount: 21, lastPaidDate: '2026-11-24' }]);
  });
});

it('looks for yearly payments among thousands quickly', () => {
  const rows = Array.from({ length: 2000 }, (_, i) => ({ id: `q${i}`, name: 'Apple / iTunes', amount: 20 + (i % 700) / 10, date: new Date(Date.UTC(2023, 0, 1 + (i * 7) % 1400)).toISOString().slice(0, 10) }));
  const start = performance.now();
  yearlyByDate(rows);
  expect(performance.now() - start).toBeLessThan(1500);
});

describe('the price now', () => {
  it('is not one dear purchase until it comes again', () => {
    const rows = [...paid('PUREGYM', 12, on(3, 7, 10)), ...paid('PUREGYM', 12, ['2026-11-03']), ...paid('PUREGYM', 45, ['2026-12-03'])];
    expect(detectRecurringPayments(rows, TODAY)[0]).toMatchObject({ amount: 12, lastPaidDate: '2026-12-03' });
    expect(detectSubscriptionLifecycles(rows, TODAY).subscriptions[0]).toMatchObject({ currentAmount: 12, lastAmount: 45, priceHistory: [] });
    expect(candidateOfPast({ payments: [...rows].reverse() })).toMatchObject({ amount: 12, lastPaidDate: '2026-12-03' });
  });
  it('moves for a rise, a dear one seen twice, the end of an offer and a bill that varies', () => {
    for (const prices of [[10, 10, 10, 10, 20], [10, 10, 10, 10, 30, 30], [1, 1, 1, 12], [40, 52, 47, 60, 130], [10, 10, 10, 10, 4]]) {
      expect(pricedAt(prices)).toBe(prices.length - 1);
    }
    expect(pricedAt([10, 10, 12, 12, 40])).toBe(3);
  });
});
