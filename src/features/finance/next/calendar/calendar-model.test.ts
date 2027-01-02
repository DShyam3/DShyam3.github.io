import { describe, expect, it } from 'vitest';
import type { DayBill, DayExpected, MoneyDay } from '@/lib/finance/money-calendar';
import { shopId } from '../spending/activity-model';
import type { ThingKey } from '../links/things';
import { bubblePath, bubblePlace, cellOf, dayRows, dayWords, dueNext, logoOf, monthLists, monthTotal, PAY, shadeDays, stackOf } from './calendar-model';

const TODAY = '2026-12-22';
const day = (date: string, over: Partial<MoneyDay> = {}): MoneyDay =>
  ({ date, out: 0, in: 0, payments: [], bills: [], expected: [], pay: null, left: null, off: null, bankHoliday: null, ...over }) as MoneyDay;
const bill = (billId: string, amount: number, state: DayBill['state'], paymentId?: string): DayBill => ({ billId, amount, state, paymentId });

describe('cellOf', () => {
  it('puts pay before bills, and tells pay that came from pay still expected', () => {
    const cell = cellOf(day('2026-12-24', { pay: { amount: 2000, landed: false }, bills: [bill('phone', 14, 'due')] }), TODAY);
    expect(cell).toEqual({ marks: [PAY, 'bill:phone'], fades: [PAY], done: false, late: [], figure: { text: '+£2k', look: 'expected' } });
    expect(cellOf(day('2026-12-21', { in: 2000, pay: { amount: 2000, landed: true } }), TODAY)).toMatchObject({ done: true, figure: { text: '+£2k', look: 'in' } });
  });

  it('ticks a day only once every bill on it is paid', () => {
    expect(cellOf(day('2026-12-05', { out: 148, bills: [bill('tax', 148, 'paid', 't')] }), TODAY)).toMatchObject({ done: true, figure: { text: '£148', look: 'spent' } });
    expect(cellOf(day(TODAY, { out: 10, bills: [bill('a', 32, 'due'), bill('b', 5, 'paid', 't')] }), TODAY)).toMatchObject({ done: false, figure: { text: '£32', look: 'due' } });
    expect(cellOf(day('2026-12-24', { pay: { amount: 2000, landed: false } }), TODAY).done).toBe(false);
    expect(cellOf(day('2026-12-05', { out: 5 }), TODAY).done).toBe(false);
  });

  it('shows a late bill over anything spent that day', () => {
    expect(cellOf(day('2026-12-20', { out: 50, bills: [bill('gas', 40, 'late')] }), TODAY)).toMatchObject({ late: ['bill:gas'], done: false, figure: { text: '£40', look: 'late' } });
    expect(cellOf(day('2026-12-01', { pay: { amount: 2000, landed: true, payslipId: 'p' }, bills: [bill('gas', 40, 'late')] }), TODAY).figure).toEqual({ text: '£40', look: 'late' });
  });

  it('leaves out pay and everyday spending when it draws bills alone', () => {
    const cell = cellOf(day('2026-12-05', { out: 60, in: 9, pay: { amount: 2000, landed: false }, bills: [bill('tax', 20, 'paid', 't')] }), TODAY, 'bills');
    expect(cell).toMatchObject({ marks: ['bill:tax'], done: true, figure: { text: '£20', look: 'spent' } });
    expect(cellOf(day('2026-12-06', { out: 60 }), TODAY, 'bills').figure).toBeNull();
  });

  it('marks a bill once when two weeks of it land together, and never rounds pennies to nothing', () => {
    expect(cellOf(day('2026-12-05', { out: 60, bills: [bill('c', 30, 'paid', 'a'), bill('c', 30, 'paid', 'b')] }), TODAY).marks).toEqual(['bill:c']);
    expect(cellOf(day('2026-12-05', { out: 0.2 }), TODAY).figure?.text).toBe('<£1');
    expect(cellOf(day('2026-12-05', { out: 12_345 }), TODAY).figure?.text).toBe('£12k');
  });
});

describe('monthTotal', () => {
  it('counts what is late and due this month, what is due later, and what went before', () => {
    const days = [day('2026-12-01', { out: 900.1, bills: [bill('rent', 900.1, 'paid', 't')] }), day('2026-12-20', { bills: [bill('gas', 40.2, 'late')] }), day('2026-12-28', { bills: [bill('tv', 12.99, 'due')] })];
    expect(monthTotal(days, '2026-12', TODAY)).toEqual({ amount: 53.19, words: 'still to pay in December' });
    expect(monthTotal([day('2027-01-01', { bills: [bill('rent', 900.1, 'due')] })], '2027-01', TODAY)).toEqual({ amount: 900.1, words: 'due in January 2027' });
    const past = [day('2026-11-01', { out: 950, bills: [bill('rent', 900, 'paid', 't')] })];
    expect(monthTotal(past, '2026-11', TODAY)).toEqual({ amount: 950, words: 'spent in November' });
    expect(monthTotal(past, '2026-11', TODAY, 'bills')).toEqual({ amount: 900, words: 'paid in November' });
    const missed = [...past, day('2026-11-28', { bills: [bill('gas', 40, 'late')] })];
    expect(monthTotal(missed, '2026-11', TODAY, 'bills').amount).toBe(900);
    expect(monthTotal(days, '2026-12', TODAY, undefined, new Set(['tv'])).words).toBe('still to pay in December, £12.99 of it to cards');
  });
});

describe('dueNext', () => {
  const row = (date: string, look: 'late' | 'due') => ({ key: `${date}${look}`, date, thing: null, amount: 1, look });

  it('never folds a late one, and shows only the next date of the rest', () => {
    const { next, later } = dueNext([row('2026-12-01', 'late'), row('2026-12-24', 'due'), row('2026-12-24', 'due'), row('2026-12-30', 'due'), row('2026-12-31', 'late')]);
    expect(next.map(r => r.date.slice(8))).toEqual(['01', '24', '24', '31']);
    expect(later.map(r => r.date.slice(8))).toEqual(['30']);
  });
});

describe('monthLists', () => {
  const NONE = { ledger: [], repeated: new Set<string>() };
  const spent = (id: string, date: string, amount: number, name = 'Corner Hardware') => ({ id, date, amount, name });
  const brief = (rows: { date: string; thing: string | null; look: string }[]) => rows.map(r => [r.date.slice(8), r.thing, r.look]);

  it('splits this month into what is still to come and what has been', () => {
    const days = [
      day('2026-12-01', { bills: [bill('rent', 900, 'paid', 't')] }), day('2026-12-20', { bills: [bill('gas', 40, 'late')] }),
      day('2026-12-21', { pay: { amount: 50, landed: true } }), day('2026-12-24', { pay: { amount: 2000, landed: false }, bills: [bill('tv', 12, 'due')] }),
    ];
    const lists = monthLists(days, '2026-12', TODAY, NONE);
    expect(brief(lists.coming)).toEqual([['20', 'bill:gas', 'late'], ['24', null, 'expected'], ['24', 'bill:tv', 'due']]);
    expect(brief(lists.been)).toEqual([['01', 'bill:rent', 'paid'], ['21', null, 'pay']]);
    const bills = monthLists(days, '2026-12', TODAY, { ...NONE, only: 'bills' });
    expect([bills.coming, bills.been].map(rows => rows.map(r => r.look))).toEqual([['late', 'due'], ['paid']]);
  });

  it('adds subscriptions with no bill to a month that is over, by date, and lists each payment once', () => {
    const days = [day('2026-11-05', { bills: [bill('rent', 900, 'paid', 'rent-tx')] }), day('2026-11-24', { pay: { amount: 2000, landed: true, payslipId: 'p1' } })];
    const ledger = [spent('rent-tx', '2026-11-05', 900, 'Example Lettings'), spent('sub', '2026-11-02', 9, 'Example Stream'), spent('sofa', '2026-11-09', 300)];
    const lists = monthLists(days, '2026-11', TODAY, { ledger, repeated: new Set(['sub', 'rent-tx']) });
    expect(lists.coming).toEqual([]);
    expect(brief(lists.been)).toEqual([['02', 'payment:sub', 'paid'], ['05', 'bill:rent', 'paid'], ['24', 'payslip:p1', 'pay']]);
    expect(brief(lists.largest)).toEqual([['09', 'payment:sofa', 'paid']]);
  });

  it('keeps what repeats with no bill in the lists once it is paid, whatever it is for', () => {
    const lists = monthLists([], '2026-12', TODAY, { ...NONE, ledger: [spent('water', '2026-12-20', 38, 'Example Water'), spent('sofa', '2026-12-09', 300)], repeated: new Set(['water']) });
    expect([brief(lists.been), brief(lists.largest)]).toEqual([[['20', 'payment:water', 'paid']], [['09', 'payment:sofa', 'paid']]]);
  });

  it('lists the payments of that month, largest first, never money in or a day to come', () => {
    const ledger = [
      ...[10, 70, 30, 50, 60, 20, 40].map(amount => spent(`a${amount}`, '2026-12-03', amount)),
      spent('in', '2026-12-04', -500), spent('later', '2026-12-30', 800), spent('before', '2026-11-30', 900),
    ];
    expect(monthLists([], '2026-12', TODAY, { ...NONE, ledger }).largest.map(r => r.amount)).toEqual([70, 60, 50, 40, 30, 20, 10]);
    expect(monthLists([], '2026-12', TODAY, { ...NONE, ledger, only: 'bills' }).largest).toEqual([]);
  });
});

describe('what usually comes', () => {
  const usual = (id: string, amount: number | null, over: Partial<DayExpected> = {}): DayExpected => ({ id, name: id, amount, comesBack: false, paymentId: `${id}-tx`, ...over });
  const stream = usual('Example Stream', 9);
  const fee = usual('Example Fee', 5, { comesBack: true });
  const card = usual('Example Card', 120, { cardId: 'card1' });
  const on = (over: Partial<MoneyDay>) => day('2027-01-08', over);

  it('fades its logos after pay and bills, and its amount where no bill or pay has one', () => {
    expect(cellOf(on({ expected: [stream, fee, card] }), TODAY)).toMatchObject({
      marks: ['payment:Example Stream-tx', 'payment:Example Fee-tx', 'account:card1'], fades: ['payment:Example Stream-tx', 'payment:Example Fee-tx', 'account:card1'], figure: { text: '£9', look: 'expected' },
    });
    expect(cellOf(on({ expected: [stream], bills: [bill('gas', 40, 'due')] }), TODAY)).toMatchObject({ marks: ['bill:gas', 'payment:Example Stream-tx'], fades: ['payment:Example Stream-tx'], figure: { text: '£49', look: 'due' } });
    expect(cellOf(on({ expected: [stream], pay: { amount: 2000, landed: false } }), TODAY).figure?.text).toBe('+£2k');
    expect(cellOf(on({ expected: [stream] }), TODAY, 'bills').figure?.text).toBe('£9');
    expect(cellOf(day(TODAY, { bills: [bill('gas', 40, 'paid', 't')], expected: [stream] }), TODAY).done).toBe(false);
  });

  it('gives no amount to what comes back, and the card its own', () => {
    expect(cellOf(on({ expected: [fee] }), TODAY).figure).toBeNull();
    expect(cellOf(on({ expected: [fee, card] }), TODAY).figure).toEqual({ text: '£120', look: 'expected' });
    expect(cellOf(on({ expected: [{ ...card, amount: null }] }), TODAY).figure).toBeNull();
  });

  it('is in the total over a month to come, and said so', () => {
    const next = (over: Partial<MoneyDay>) => monthTotal([on(over)], '2027-01', TODAY);
    expect(next({ expected: [stream, fee, card] })).toEqual({ amount: 9, words: 'expected in January 2027, and £120.00 to cards' });
    expect(next({ expected: [stream], bills: [bill('gas', 40, 'due')] })).toEqual({ amount: 49, words: 'due or expected in January 2027' });
    expect(next({ expected: [card], bills: [bill('gas', 40, 'due')] })).toEqual({ amount: 40, words: 'due in January 2027, and £120.00 to cards' });
    expect(monthTotal([day('2026-12-28', { expected: [stream] })], '2026-12', TODAY).words).toBe('still expected in December');
  });

  it('is listed with what is coming, and in its day, and read out', () => {
    const rows = monthLists([on({ expected: [card, stream, fee] })], '2027-01', TODAY, { ledger: [], repeated: new Set() }).coming;
    expect(rows.map(r => [r.thing, r.name, r.amount, r.look])).toEqual([
      ['account:card1', 'Example Card', 120, 'card'], ['payment:Example Stream-tx', 'Example Stream', 9, 'repeat'], ['payment:Example Fee-tx', 'Example Fee', 5, 'back'],
    ]);
    expect(dayRows(on({ expected: [stream] }), () => undefined).map(r => r.look)).toEqual(['repeat']);
    expect(dayWords(on({ expected: [stream, fee] }), TODAY)).toBe('Fri 8 Jan 2027: 2 payments expected, £9.00');
  });

  it('keeps a known card statement solid and marks its row as a statement due', () => {
    const known = usual('Example Card', 412.5, { cardId: 'card1', cardBasis: 'statement' });
    expect(cellOf(on({ expected: [known] }), TODAY)).toMatchObject({
      marks: ['account:card1'],
      fades: [],
      figure: { text: '£413', look: 'expected' },
    });
    const rows = monthLists([on({ expected: [known] })], '2027-01', TODAY, { ledger: [], repeated: new Set() }).coming;
    expect(rows.map(r => [r.thing, r.amount, r.look])).toEqual([['account:card1', 412.5, 'statement']]);
  });
});

describe('dayRows', () => {
  const ledger = [{ id: 'wage', date: '2026-12-21', amount: -2000, name: 'EXAMPLE EMPLOYER' }, { id: 'bonus', date: '2026-12-21', amount: -200, name: 'EXAMPLE EMPLOYER' }, { id: 'shoes', date: '2026-12-21', amount: 60, name: 'Shoes' }, { id: 'phone', date: '2026-12-21', amount: 14, name: 'Phone' }];
  const rows = (over: Partial<MoneyDay>) => dayRows(day('2026-12-21', over), id => ledger.find(tx => tx.id === id)).map(r => [r.thing, r.amount, r.look]);

  it('lists pay once, bills the bank does not show, then payments', () => {
    const payments = ['wage', 'shoes', 'phone'];
    const bills = [bill('gas', 40, 'late'), bill('phone', 14, 'paid', 'phone')];
    const rest = [['payment:shoes', 60, 'paid'], ['payment:phone', 14, 'paid']];
    expect(rows({ pay: { amount: 2000, landed: true, payslipId: 'p1' }, bills, payments })).toEqual([['payslip:p1', 2000, 'pay'], ['bill:gas', 40, 'late'], ...rest]);
    expect(rows({ pay: { amount: 2000, landed: true }, bills, payments })).toEqual([['bill:gas', 40, 'late'], ['payment:wage', 2000, 'pay'], ...rest]);
    expect(rows({ pay: { amount: 2000, landed: false } })).toEqual([[null, 2000, 'expected']]);
    // Two pays on one day are one sum in the day's pay, and their own rows here.
    const both = { pay: { amount: 2200, landed: true }, payments: ['wage', 'bonus'] };
    expect(rows(both)).toEqual([['payment:wage', 2000, 'pay'], ['payment:bonus', 200, 'pay']]);
    expect(rows({ ...both, pay: { ...both.pay, payslipId: 'p1' } })).toEqual([['payslip:p1', 2200, 'pay']]);
    expect(rows({})).toEqual([]);
  });
});

describe('the pictures in a day', () => {
  it('knows a logo by a brand, a saved shop or an employer, and never by a plain name', () => {
    const saved = new Map([['netflix', 'n.png'], ['shop:corner-hardware', 'c.png']]);
    const orgs = [{ name: 'Example Robotics', logoUrl: 'e.png' }];
    expect(['Netflix', 'Corner Hardware', 'Example Robotics', 'Sam Example', null].map(name => logoOf({ name }, saved, orgs) !== null)).toEqual([true, true, true, false, false]);
    expect(logoOf({ name: 'Netflix' }, new Map(), [])).toBeNull();
    // Money that went to no shop wears its bank, and an account is only its bank.
    const bank = new Map([['monzo', 'm.png']]);
    expect([{ name: 'Internet transfer', bank: 'Monzo' }, { name: null, bank: 'Monzo' }, { name: 'Sam Example', bank: 'Monzo' }].map(of => logoOf(of, bank, []))).toEqual(['m.png', 'm.png', null]);
  });

  it('stacks the first three with a logo, pay among them, and falls back to one quiet mark', () => {
    const known = (thing: string) => (thing.includes(':logo') ? thing.split(':')[1]!.slice(0, 5) : null);
    const of = (...marks: ThingKey[]) => ({ marks, late: [] });
    expect(stackOf(of('bill:plain', 'bill:logo1', 'bill:logo2', 'bill:logo3', 'bill:logo4'), known)).toEqual(['bill:logo1', 'bill:logo2', 'bill:logo3']);
    expect(stackOf(of(PAY, 'bill:plain', 'bill:logo1'), known)).toEqual([PAY, 'bill:logo1']);
    // A late one shows whether it has a logo or not.
    expect(stackOf({ marks: ['bill:plain', 'bill:logo1'], late: ['bill:plain'] }, known)).toEqual(['bill:plain', 'bill:logo1']);
    expect(stackOf(of('bill:plain', 'bill:other'), known)).toEqual(['bill:plain']);
    expect(stackOf(of(), known)).toEqual([]);
  });

  it('adds what was bought after the bills, one logo for each shop', () => {
    const known = (thing: string) => ({ 'bill:tv': 'tv', 'payment:a': 'cafe', 'payment:b': 'cafe', 'payment:c': 'shop', 'payment:d': 'tv' })[thing] ?? null;
    const bought: ThingKey[] = ['payment:none', 'payment:d', 'payment:a', 'payment:b', 'payment:c'];
    expect(stackOf({ marks: [], late: [] }, known, bought)).toEqual(['payment:d', 'payment:a', 'payment:c']);
    expect(stackOf({ marks: ['bill:tv'], late: [] }, known, bought)).toEqual(['bill:tv', 'payment:a', 'payment:c']);
    // A bill with no logo is not lost behind a shop that has one.
    expect(stackOf({ marks: ['bill:rent'], late: [] }, known, ['payment:a'])).toEqual(['bill:rent', 'payment:a']);
    expect(stackOf({ marks: [], late: [] }, known, ['payment:none'])).toEqual([]);
  });
});

describe('the bubble', () => {
  const [sides, view, size] = [{ left: 0, right: 392 }, { top: 60, bottom: 860 }, { w: 320, h: 300 }];

  it('sits over its day, or under it when there is no room, and inside the calendar', () => {
    expect(bubblePlace({ x: 196, y: 500, r: 20 }, sides, view, size)).toMatchObject({ up: true, left: 36, top: 172, h: 300, x: 160, y: 328 });
    expect(bubblePlace({ x: 28, y: 200, r: 20 }, sides, view, size)).toMatchObject({ up: false, left: 0, top: 228, x: 28, y: -28 });
    expect(bubblePlace({ x: 364, y: 500, r: 20 }, sides, view, size)).toMatchObject({ left: 72, x: 292 });
    // A short screen: cut to the side with more room.
    expect(bubblePlace({ x: 196, y: 200, r: 20 }, sides, { top: 60, bottom: 360 }, size)).toMatchObject({ up: false, h: 132 });
  });

  it('is one closed line that ends round the day', () => {
    for (const x of [19, 28, 160, 292, 301]) {
      const path = bubblePath(320, 300, x, 20);
      expect(path).toMatch(/^M22 0[^MZ]+Z$/);
      expect(path).not.toMatch(/NaN|undefined/);
    }
    // In the middle a curved neck on both sides; by an edge that side has none.
    expect(bubblePath(320, 300, 160, 20).match(/A12 12/g)).toHaveLength(2);
    expect(bubblePath(320, 300, 28, 20).match(/A12 12/g)).toHaveLength(1);
  });
});

describe('dayWords', () => {
  it('says everything a square draws', () => {
    expect(dayWords(day('2026-12-25', { bankHoliday: 'Christmas Day', bills: [bill('tv', 12, 'due')] }), TODAY)).toBe('Fri 25 Dec: Christmas Day, 1 bill due, £12.00');
    expect(dayWords(day('2026-12-05', { out: 148, bills: [bill('tax', 148, 'paid', 't')] }), TODAY)).toBe('Sat 5 Dec: £148.00 spent, 1 bill paid');
    expect(dayWords(day('2026-12-26'), TODAY)).toBe('Sat 26 Dec: nothing');
    expect(dayWords(day('2026-12-05', { out: 148, pay: { amount: 2000, landed: false }, bills: [bill('tax', 20, 'paid', 't')] }), TODAY, 'bills')).toBe('Sat 5 Dec: 1 bill paid');
  });
});

describe('shadeDays', () => {
  const off = (sick = false, half?: true) => ({ off: { label: 'Trip', sick, half } });
  const shaded = (...days: MoneyDay[]) => [...shadeDays(days)].map(([date, look]) => `${date.slice(8)} ${look}`);

  it('runs leave into the weekend and bank holiday beside it, on either side', () => {
    // Fri 25 Dec to Mon 28 Dec are free; leave starts on the Tuesday.
    expect(shaded(day('2026-12-24'), day('2026-12-25', { bankHoliday: 'Christmas Day' }), day('2026-12-26'), day('2026-12-27'), day('2026-12-28', { bankHoliday: 'Boxing Day' }), day('2026-12-29', off()), day('2026-12-30')))
      .toEqual(['25 off', '26 off', '27 off', '28 off', '29 off']);
    expect(shaded(day('2026-12-11', off()), day('2026-12-12'), day('2026-12-13'), day('2026-12-14'))).toEqual(['11 off', '12 off', '13 off']);
  });

  it('shades a bank holiday alone, and no weekend that only follows one, a half day or a sick day', () => {
    expect(shaded(day('2026-12-25', { bankHoliday: 'Christmas Day' }), day('2026-12-26'), day('2026-12-27'), day('2026-12-28'))).toEqual(['25 off']);
    expect(shaded(day('2026-12-11', off(false, true)), day('2026-12-12'))).toEqual(['11 half']);
    expect(shaded(day('2026-12-11', off(true)), day('2026-12-12'))).toEqual(['11 sick']);
    expect(shaded(day('2026-12-12'), day('2026-12-13'), day('2026-12-14'))).toEqual([]);
  });
});
