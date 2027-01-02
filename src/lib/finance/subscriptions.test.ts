import { describe, expect, it } from 'vitest';
import { asBillPlan, atThisMonthsPrice, fullOn, priceOn, settlePrice } from './bill-plan';
import { candidateMatchesBill, detectRecurringPayments, recurringPaymentKey, recurringPayments } from './recurring-detection';
import { savedNameOf } from './subscription-plans';
import { benefitsOf, costInYear, coveredBy, risesAhead, sameJob, storageOf, subscriptionsOf, ticketsOf, yearTotals } from './subscriptions';
import type { MockTransaction, RecurringBill } from './types';

// Every name, price and date here is made up, but for the prices a shop shows everybody.
const TODAY = '2027-03-10';
let n = 0;
const row = (name: string, amount: number, date: string, accountId = 'card', category = ''): MockTransaction =>
  ({ id: `s${++n}`, name, amount, date, accountId, category, isReviewed: true });
const months = (name: string, amount: number, day: string, from: string[], accountId = 'card', category = '') => from.map(month => row(name, amount, `${month}-${day}`, accountId, category));
const LAST_SIX = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'];
const bill = (name: string, amount: number, more: Partial<RecurringBill> = {}): RecurringBill =>
  ({ id: name, name, amount, frequency: 'monthly', dueDate: 5, category: 'Subscriptions', isPaid: false, status: 'active', ...more });
const read = (bills: RecurringBill[], all: MockTransaction[], today = TODAY) => {
  const ledger = all.filter(tx => tx.amount > 0);
  return subscriptionsOf({
    bills, ledger, all, today,
    paidByBill: new Map(bills.map(one => [one.id, recurringPayments(ledger, one, today)])),
    candidates: detectRecurringPayments(ledger, today).filter(c => !bills.some(one => one.name.toLowerCase() === c.name.toLowerCase() || candidateMatchesBill(c, one))),
  });
};

describe('a plan as it was typed', () => {
  it('keeps what makes sense, in one order, and drops the rest', () => {
    expect(asBillPlan({ tickets: [{ left: 4, of: 4, until: '2028-02-03' }, { left: 2, of: 4, until: 'soon' }, { left: -1, of: 4, until: '2027-02-03' }, { left: 1, of: 0, until: '2027-02-03' }], next: { amount: 8, from: '2027-05-01' }, id: ' o2 ', junk: 1, sizeGb: -4, out: 'yes' }))
      .toEqual({ id: 'o2', next: { amount: 8, from: '2027-05-01' }, tickets: [{ left: 1, of: 1, until: '2027-02-03' }, { left: 4, of: 4, until: '2028-02-03' }] });
    expect([asBillPlan(null), asBillPlan([]), asBillPlan('x')]).toEqual([undefined, undefined, undefined]);
    expect(asBillPlan({ next: { amount: 8 }, readings: [{ on: '2027-02-01', gb: 5 }, { on: '2027-01-01', gb: 4 }, { on: '2027-02-01', gb: 6 }, { on: 'x', gb: 1 }] }))
      .toEqual({ readings: [{ on: '2027-01-01', gb: 4 }, { on: '2027-02-01', gb: 6 }] });
  });

  it('charges a new price from its day, and then for good', () => {
    const rising = bill('Example Stream', 6, { dueDate: 20, plan: { id: 'x', next: { amount: 8, from: '2027-03-15' } } });
    expect([priceOn(rising, '2027-03-14'), priceOn(rising, '2027-03-15')]).toEqual([6, 8]);
    expect(atThisMonthsPrice([rising, { ...rising, dueDate: 9 }], TODAY).map(one => one.amount)).toEqual([8, 6]);
    expect(settlePrice(rising, TODAY)).toBe(rising);
    expect(settlePrice(rising, '2027-03-15')).toMatchObject({ amount: 8, plan: { id: 'x' } });
    expect(settlePrice(rising, '2027-03-15').plan).not.toHaveProperty('next');
    // Kept until the month after, so what was paid before the rise still reads as it was.
    expect(settlePrice(rising, '2027-03-01')).toBe(rising);
    expect(settlePrice(rising, '2027-04-01').amount).toBe(8);
  });

  it('says when storage fills, or nothing when two readings are too close or it is not growing', () => {
    expect(fullOn([{ on: '2027-01-01', gb: 100 }, { on: '2027-02-10', gb: 140 }], 200)).toBe('2027-04-11');
    expect(fullOn([{ on: '2027-01-01', gb: 100 }, { on: '2027-01-08', gb: 140 }], 200)).toBeNull();
    expect(fullOn([{ on: '2027-01-01', gb: 100 }, { on: '2027-02-10', gb: 90 }], 200)).toBeNull();
    expect([fullOn(undefined, 200), fullOn([{ on: '2027-01-01', gb: 1 }], undefined)]).toEqual([null, null]);
  });
});

describe('what a year costs', () => {
  it('counts what was paid, then the dates to come at the price they will have', () => {
    const paid = months('Example Stream', 6, '05', ['2027-01', '2027-02', '2027-03']);
    expect(costInYear(bill('Example Stream', 6), paid, 2027)).toBe(72);
    expect(costInYear(bill('Example Stream', 6, { plan: { next: { amount: 9, from: '2027-10-01' } } }), paid, 2027)).toBe(81);
    expect(costInYear(bill('Example Yearly', 50, { frequency: 'annually', dueMonth: 6, plan: { next: { amount: 60, from: '2027-06-01' } } }), [], 2027)).toBe(60);
  });

  it('starts at the first payment the bank knows of', () => {
    expect(costInYear(bill('Example Stream', 10), [row('Example Stream', 10, '2027-06-05')], 2027)).toBe(70);
    expect(costInYear(bill('Example Stream', 10), [row('Example Stream', 10, '2026-12-05')], 2027)).toBe(120);
  });

  it('goes by the last twelve months where months are skipped or the price moves about', () => {
    const skipped = ['2025-11', '2026-03', '2026-06', '2026-09', '2026-12', '2027-02'].map(month => row('Example Lenses', 21, `${month}-05`));
    const moving = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', ...LAST_SIX].map((month, i) => row('Example Mobile', 10 + i % 5, `${month}-05`));
    const [mobile, lenses] = read([bill('Example Lenses', 21), bill('Example Mobile', 11)], [...skipped, ...moving]);
    expect([lenses.yearly, lenses.usual]).toEqual([105, { total: 105, times: 5, skips: true }]);
    expect([mobile.yearly, mobile.usual?.skips]).toEqual([141, false]);
  });

  it('counts a fee given straight back as free', () => {
    const fee = LAST_SIX.flatMap(month => [row('Club Lloyds fee', 5, `${month}-02`, 'bank'), row('Club Lloyds waived', -5, `${month}-02`, 'bank')]);
    expect(read([bill('Club Lloyds fee', 5)], fee)[0]).toMatchObject({ free: true, yearly: 0, paidBack: { total: 0, people: 0 } });
    // The latest one was kept.
    expect(read([bill('Club Lloyds fee', 5)], fee.slice(0, -1))[0].free).toBe(false);
  });
});

describe('what Finance had missed', () => {
  const STORE = 'Apple / iTunes';

  it('names a store payment by its price, and by what people paid it back for', () => {
    const all = [
      row(STORE, 8.99, '2027-02-20'),
      row(STORE, 40, '2025-02-06'), row(STORE, 48, '2026-02-06'), row(STORE, 55, '2027-02-06'),
      row('From Alex Example - Disney +', -20, '2027-02-08'), row('From Sam Placeholder - disney', -20, '2027-02-09'),
      // A film bought once at no plan's price.
      row(STORE, 13.49, '2027-02-11'),
    ];
    const found = read([], all);
    expect(found.map(sub => [sub.name, sub.found?.by, sub.yearly])).toEqual([['iCloud+', 'price', 98.89], ['Disney+', 'paid-back', 55]]);
    expect(found[1].paidBack).toEqual({ total: 40, people: 2 });
  });

  it('asks again about one that was turned down and is still paid, unless it was left out for good', () => {
    const paid = months('Example Dental', 15, '04', LAST_SIX);
    const no = bill('Example Dental', 12, { status: 'dismissed' });
    expect(read([no], paid)[0]).toMatchObject({ found: { by: 'dismissed' }, bill: { amount: 15 }, yearly: 180 });
    expect(read([{ ...no, plan: { out: true } }], paid)).toEqual([]);
  });

  it('does not count a payment twice when Bills is about to join it to a saved bill', () => {
    const all = [...months(STORE, 8.99, '03', ['2026-09', '2026-10', '2026-11'], 'old'), ...months(STORE, 8.99, '20', ['2026-12', '2027-01', '2027-02'], 'new')];
    const saved = bill('iCloud+', 8.99, { dueDate: 3 });
    const candidates = detectRecurringPayments(all, TODAY).filter(one => one.payments.some(paid => paid.accountId === 'new'));
    expect(candidates).toHaveLength(1);
    const subs = subscriptionsOf({ bills: [saved], ledger: all, all, today: TODAY, paidByBill: new Map([[saved.id, all.slice(0, 3)]]), candidates, likeBill: new Map([[candidates[0].key, saved]]) });
    expect(subs.map(sub => sub.name)).toEqual(['iCloud+']);
  });

  it('waits for a bank that stopped sending payments, but not for ever', () => {
    const paid = [...months('Example Dental', 15, '04', ['2026-09', '2026-10', '2026-11', '2026-12']), row('Example Cafe Visit', 4, '2026-12-20')];
    expect(read([], paid, '2027-02-20').map(sub => sub.name)).toEqual(['Example Dental']);
    expect(read([], paid, '2027-06-20')).toEqual([]);
  });

  it('leaves out rent, food and card payments', () => {
    const all = [...months('Example Landlord', 500, '01', LAST_SIX, 'bank', 'Rent'), ...months('Tesco', 30, '03', LAST_SIX)];
    expect(read([bill('Example Card', 90, { paysAccountId: 'card' }), bill('Example Water', 30, { category: 'Utilities' })], all)).toEqual([]);
  });

  it('leaves out a card being paid off, money to a person, and a yearly payment nobody subscribes to', () => {
    const all = [
      ...months('BARCLAYCARD', 200, '20', LAST_SIX, 'bank'), ...months('To Alex Example', 12, '11', LAST_SIX, 'bank'),
      // The same price at other times of the year is not a yearly plan, and a waived fee is not a payback.
      ...['2025-02-06', '2025-04-06', '2025-09-02', '2026-02-06', '2026-04-07', '2026-10-06', '2027-02-06'].map(date => row(STORE, 38, date)),
      row('CLUB LLOYDS WAIVED', -5, '2027-02-07'),
    ];
    expect(read([], all)).toEqual([]);
    // A known shop that is neither is asked about.
    expect(read([], months('Specsavers', 20, '24', LAST_SIX.slice(0, 5), 'bank')).map(sub => sub.found?.by)).toEqual(['repeats']);
  });

  it('asks about a new one before it has a rhythm', () => {
    const asked = (...all: MockTransaction[]) => read([], all).map(sub => [sub.name, sub.found?.by, sub.bill.frequency, sub.bill.amount]);
    // A first payment to a service sold no other way.
    expect(asked(row('NETFLIX.COM', 6, '2027-03-02'))).toEqual([['Netflix', 'new', 'monthly', 6]]);
    expect(asked(row('AMAZON PRIME', 90, '2027-03-02'))).toEqual([['Amazon Prime', 'new', 'annually', 90]]);
    // The same price a month apart, from a name nobody knows.
    expect(asked(...months('Example Boxes', 14, '04', ['2027-02', '2027-03']))).toEqual([['Example Boxes', 'new', 'monthly', 14]]);
    expect(asked(row('Example Boxes', 14, '2027-03-04'))).toEqual([]);
    expect(asked(row('Example Boxes', 14, '2027-02-04'), row('Example Boxes', 15, '2027-03-04'))).toEqual([]);
    expect(asked(...months('To Alex Example', 14, '04', ['2027-02', '2027-03']))).toEqual([]);
    // Not one that stopped, nor a second time for one already here.
    expect(asked(row('NETFLIX.COM', 6, '2026-09-02'), row('Example Cafe Visit', 4, '2027-03-08'))).toEqual([]);
    expect(read([bill('Claude', 18)], [row('ANTHROPIC LEEDS', 9, '2027-03-02')]).filter(sub => sub.found)).toEqual([]);
  });

  it('knows what comes round once a year from a single payment, two paid on one day together', () => {
    const found = read([], [row('DVLA EVL WEB', 33, '2026-05-11'), row('CLOUDFLARE', 6, '2026-11-03'), row('CLOUDFLARE', 6, '2026-11-03'), row('DVLA', 9, '2026-10-01')]);
    expect(found.map(sub => [sub.name, sub.bill.frequency, sub.bill.amount, sub.next])).toEqual([['Car tax', 'annually', 33, '2027-05-11'], ['Website name', 'annually', 12, '2027-11-03']]);
    // Turned down: not asked again.
    const no: RecurringBill = { ...found[0].bill, id: 'no', status: 'dismissed', plan: { out: true } };
    expect(read([no], [row('DVLA EVL WEB', 33, '2026-05-11')])).toEqual([]);
  });

  it('asks about a new one once, and not again after a no', () => {
    const two = (name: string, amount: number, account = 'card', category = '') => months(name, amount, '04', ['2027-02', '2027-03'], account, category);
    const names = (bills: RecurringBill[], all: MockTransaction[]) => read(bills, all).filter(sub => sub.found).map(sub => sub.name);
    const turnedDown = (all: MockTransaction[]): RecurringBill => ({ ...read([], all)[0].bill, id: 'no', status: 'dismissed', plan: { out: true } });
    // Known by its price, so not new as well.
    expect(names([], two(STORE, 8.99))).toEqual(['iCloud+']);
    // A no to one thing a store sold leaves the rest of the store alone.
    const films = two(STORE, 3.49);
    expect(names([turnedDown(films)], [...films, row(STORE, 8.99, '2027-03-08')])).toEqual(['iCloud+']);
    // The saved one, on a new card.
    expect(read([bill('PureGym', 25, { linkedAccountId: 'old' })], [...months('PureGym', 25, '04', ['2026-11', '2026-12', '2027-01'], 'old'), ...two('PureGym', 25, 'new')]).map(sub => sub.yearly)).toEqual([300]);
    // A new reference or card after a no.
    expect(names([turnedDown([row('AMAZON PRIME*AB12CD34', 9, '2027-02-02')])], [row('AMAZON PRIME*XY98ZW76', 9, '2027-03-02')])).toEqual([]);
    expect(names([turnedDown(two('Example Boxes', 14, 'old'))], two('Example Boxes', 14, 'new'))).toEqual([]);
  });

  it('does not take people, shops, banks or own money for something new', () => {
    const two = (name: string, category = '') => months(name, 25, '04', ['2027-02', '2027-03'], 'card', category);
    for (const name of ['To Claude Example', 'Sent to Alex Example', 'Payment to Alex Example', 'Amazon Prime Video*AB1', 'Halifax', 'First Direct', 'IKEA']) {
      expect([name, read([], [row(name, 25, '2027-03-02')]).length, read([], two(name)).length]).toEqual([name, 0, 0]);
    }
    expect(read([], two('Example Pot', 'Transfers'))).toEqual([]);
    expect(read([], [row('DISNEY STORE LEEDS', 25, '2027-03-02')])).toEqual([]);
  });

  it('asks whether a new network took over, in place of asking about the old one', () => {
    const O2 = 'O2 - D11111111';
    const o2 = months(O2, 14, '04', ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
    // Charged twice at the start and one handed back; once years before too.
    const lebara = [row('Lebara', 3, '2023-01-09'), row('Lebara', 3, '2027-02-20'), row('Lebara', 3, '2027-02-20'), row('Lebara', -3, '2027-03-02')];
    const no = bill(O2, 14, { id: 'no', status: 'dismissed', detectionKey: recurringPaymentKey(O2, 'card') });
    const asked = (bills: RecurringBill[], all: MockTransaction[], today = TODAY) => read(bills, all, today).map(sub => [sub.name, sub.found?.by, sub.replaces?.plan.name, sub.replaces?.bill?.id]);
    expect(asked([no], [...o2, ...lebara])).toEqual([['Lebara', 'new', 'O2', 'no']]);
    expect(read([no], [...o2, ...lebara])[0]).toMatchObject({ yearly: 33, usual: null, payments: [{ date: '2027-02-20' }, { date: '2027-02-20' }] });
    expect(asked([], [...o2, ...lebara])).toEqual([['Lebara', 'new', 'O2', undefined]]);
    // A saved one stays until the answer, and a stopped one is not asked about.
    expect(asked([{ ...no, status: 'active' }], [...o2, ...lebara]).sort()).toEqual([['Lebara', 'new', 'O2', 'no'], ['O2', undefined, undefined, undefined]]);
    expect(asked([{ ...no, status: 'inactive' }], [...o2, ...lebara])).toEqual([['Lebara', 'new', undefined, undefined]]);
    // Still paid a month on for something else: two at once.
    expect(asked([], [...months('OPENAI', 20, '04', LAST_SIX), row('ANTHROPIC', 18, '2027-02-20')]).map(([name, , old]) => [name, old]).sort()).toEqual([['ChatGPT', undefined], ['Claude', undefined]]);
    // A last bill under a new reference is not a new start, before the switch is answered or after.
    const last = row('O2 - D22222222', 7, '2027-03-02');
    expect(asked([{ ...no, status: 'inactive' }], [...o2, ...lebara, last])).toEqual([['Lebara', 'new', undefined, undefined]]);
    const ee = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02'].map((month, i) => row(`EE Limited - Q1000000${i}`, 15 + i, `${month}-24`));
    expect(asked([], [...ee, row('Lebara', 5, '2027-02-10')]).map(([name, , old]) => [name, old])).toEqual([['Lebara', 'EE']]);
    // Two new at once cannot each have replaced the other.
    expect(asked([], [row('OPENAI', 20, '2027-02-20'), row('ANTHROPIC', 18, '2027-02-20')])).toHaveLength(2);
  });

  it('tells a dear month from a year, and adds two yearly ones paid on one day', () => {
    const only = (...all: MockTransaction[]) => read([], all).map(sub => [sub.name, sub.bill.frequency, sub.bill.amount, sub.yearly]);
    expect(only(...months('TV LICENCE MBP', 14, '01', ['2027-02', '2027-03']))).toEqual([['TV Licence', 'monthly', 14, 154]]);
    expect(only(row('TV LICENCE', 170, '2027-02-01'))).toEqual([['TV Licence', 'annually', 170, 170]]);
    expect(only(row('O2', 45, '2027-03-01'))).toEqual([['O2', 'monthly', 45, 450]]);
    expect(only(row('CLOUDFLARE', 6, '2027-02-03'), row('CLOUDFLARE', 6, '2027-02-03'))).toEqual([['Website name', 'annually', 12, 12]]);
  });

  it('calls one by its plan where the name saved is only the bank’s wording', () => {
    const wording = bill('Openai Chatgpt Subscr Leeds Gb', 20, { detectionKey: '["openai chatgpt subscr leeds gb","card"]' });
    expect(read([wording, { ...wording, id: 'mine', name: 'My robot' }], []).map(sub => sub.name).sort()).toEqual(['ChatGPT', 'My robot']);
    expect(savedNameOf(wording)).toBe('ChatGPT');
    expect(savedNameOf({ ...wording, name: 'My robot' })).toBe('My robot');
    expect(savedNameOf(bill('Example Pictures - 0001234567 1234567', 9, { detectionKey: '["example pictures 0001234567 1234567","card"]' }))).toBe('Example Pictures');
    for (const name of ['Google Workspace', 'Adobe Stock', 'OpenAI API', 'Cloudflare', 'Apple / iTunes']) {
      expect(savedNameOf(bill(name, 2.99, { detectionKey: recurringPaymentKey(name, 'card') }))).toBe(name);
    }
  });

  it('adds the known and the missed in pence', () => {
    const subs = read([bill('Example Stream', 0.1)], months('Example Dental', 15.1, '04', LAST_SIX));
    expect(yearTotals(subs)).toEqual({ known: 1.2, missed: 181.2, total: 182.4, monthly: 15.2, knownShare: 1, missedShare: 99 });
    expect(yearTotals([])).toMatchObject({ total: 0, knownShare: 0 });
  });
});

describe('overlaps and benefits', () => {
  const google = bill('Google', 18.99, { plan: { id: 'google-ai-pro' } });
  const lloyds = (pick?: string, more = {}) => bill('Club Lloyds', 5, { plan: { pick, ...more } });

  it('finds two that do one job, and what each is inside', () => {
    const subs = read([google, bill('ChatGPT', 20), bill('Example Stream', 6)], []);
    expect(sameJob(subs, 'ai').map(one => [one.name, one.sub.name, one.inside])).toEqual([['ChatGPT', 'ChatGPT', false], ['Gemini', 'Google', true]]);
    expect(sameJob(subs, 'music')).toEqual([]);
  });

  it('says when one is paid for twice, could be had, or is sorted', () => {
    const state = (bills: RecurringBill[], ledger: MockTransaction[] = []) => coveredBy(read(bills, []), ledger, TODAY).map(one => one.state);
    expect(state([google, bill('YouTube Premium', 12)])).toEqual(['twice']);
    expect(state([google], [row('YOUTUBE PREMIUM', 12, '2026-09-03')])).toEqual(['sorted']);
    expect(state([google], [row('YOUTUBE PREMIUM', 12, '2025-09-03')])).toEqual([]);
    expect(state([lloyds('vue'), bill('Disney+', 50)])).toEqual(['could']);
    expect(state([lloyds('disney-ads'), bill('Disney+', 50)])).toEqual(['twice']);
    expect(state([lloyds('vue')])).toEqual([]);
  });

  it('counts the tickets that still work, a new batch beside the old, and lists what was typed with what is known', () => {
    const subs = read([lloyds('vue', { tickets: [{ left: 3, of: 6, until: '2027-03-09' }, { left: 1, of: 6, until: TODAY }, { left: 6, of: 6, until: '2028-03-04' }], extra: ['Lounge pass'] })], []);
    expect(ticketsOf(subs, TODAY)).toMatchObject([{ left: 7, batches: [{ left: 1, until: TODAY }, { left: 6 }] }]);
    expect(benefitsOf(subs[0]).map(one => one.name)).toEqual(['Vue tickets', 'Lounge pass']);
  });

  it('knows a plan’s size, or takes what was typed, and lists rises soonest first', () => {
    const subs = read([google, bill('iCloud+', 50, { plan: { sizeGb: 2000, readings: [{ on: '2027-03-01', gb: 300 }], next: { amount: 55, from: '2027-09-01' } } }),
      bill('Example Stream', 6, { plan: { next: { amount: 7, from: '2027-04-01' } } })], []);
    expect(storageOf(subs).map(one => [one.sub.name, one.sizeGb, one.usedGb, one.fullOn])).toEqual([['iCloud+', 2000, 300, null], ['Google', 5000, undefined, null]]);
    expect(risesAhead(subs, TODAY).map(one => [one.sub.name, one.now, one.next, one.percent])).toEqual([['Example Stream', 6, 7, 17], ['iCloud+', 50, 55, 10]]);
  });
});
