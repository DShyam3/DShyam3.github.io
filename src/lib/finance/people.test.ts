import { describe, expect, it } from 'vitest';
import {
  answeredOnly,
  hideFingerprint,
  matchFingerprint,
  parsePayee,
  cardAccountIdsOf,
  shareTolerance,
  settledFingerprint,
  summarisePeople,
  type PeopleInput,
  type PeopleTransaction,
} from './people';

const TODAY = '2026-12-12';

const tx = (id: string, name: string, amount: number, date: string, extra: Partial<PeopleTransaction> = {}): PeopleTransaction => ({
  id, name, amount, date, category: 'Other', ...extra,
});

const run = (transactions: PeopleTransaction[], extra: Partial<PeopleInput> = {}) =>
  summarisePeople({
    transactions,
    excludedIds: new Set(),
    cardAccountIds: new Set(),
    netting: [],
    dismissed: new Set(),
    today: TODAY,
    ...extra,
  });

const parent = (id = 'p1', amount = 1863.02, name = 'AIR INDIA TICKETS', date = '2026-10-01') =>
  tx(id, name, amount, date);
const inflow = (id: string, who: string, amount: number, date: string, ref = 'India flights') =>
  tx(id, ref ? `From ${who} - ${ref}` : `From ${who}`, -amount, date);

describe('parsePayee', () => {
  it('P1 from/to with reference', () => {
    expect(parsePayee({ name: 'From Aaron Smith - CINEMA', amount: -10 }, false))
      .toEqual({ key: 'SMITH A', name: 'Aaron Smith', reference: 'CINEMA' });
    expect(parsePayee({ name: 'To Jo Park - Chase', amount: 10 }, true)?.reference).toBe('Chase');
    expect(parsePayee({ name: 'Payment to Jo Park', amount: 10 }, true)?.key).toBe('PARK J');
  });

  it('P1 direction must match sign', () => {
    expect(parsePayee({ name: 'From Aaron Smith', amount: 10 }, false)).toBeNull();
    expect(parsePayee({ name: 'To Aaron Smith', amount: -10 }, false)).toBeNull();
  });

  it('P1 rejects own-account and non-name payees', () => {
    expect(parsePayee({ name: 'From Savings', amount: -5 }, false)).toBeNull();
    expect(parsePayee({ name: 'To Boosted account', amount: 5 }, false)).toBeNull();
    expect(parsePayee({ name: 'To Acme Ltd', amount: 5 }, false)).toBeNull();
    expect(parsePayee({ name: 'To Unit 4 Gym', amount: 5 }, false)).toBeNull();
  });

  it('P1 surname-first payee', () => {
    expect(parsePayee({ name: 'From RIVERA S - Debt', amount: -5 }, false))
      .toEqual({ key: 'RIVERA S', name: 'S Rivera', reference: 'Debt' });
    expect(parsePayee({ name: 'To MICHAEL COX', amount: 5 }, false)?.key).toBe('COX M');
  });

  it('P2 surname-first bank format', () => {
    expect(parsePayee({ name: 'RIVERA S India flights', amount: 5 }, false))
      .toEqual({ key: 'RIVERA S', name: 'S Rivera', reference: 'India flights' });
    expect(parsePayee({ name: 'PARK J A Flights', amount: -5 }, false))
      .toEqual({ key: 'PARK J', name: 'J A Park', reference: 'Flights' });
    expect(parsePayee({ name: 'CLUB LLOYDS WAIVED', amount: 5 }, false)).toBeNull();
  });

  it('P3 initials-first bank format', () => {
    expect(parsePayee({ name: 'AP N NAIR&CO Sweden trip', amount: -5 }, false))
      .toEqual({ key: 'NAIR&CO A', name: 'AP N Nair&co', reference: 'Sweden trip' });
    expect(parsePayee({ name: 'HM REVENUE & CUSTOMS', amount: 5 }, false)).toBeNull();
  });

  it('bank formats never parse on a card', () => {
    expect(parsePayee({ name: 'RIVERA S Dinner', amount: 5 }, true)).toBeNull();
    expect(parsePayee({ name: 'RIVERA S Dinner', amount: 5 }, false)).not.toBeNull();
  });

  it('never reads a shop the merchant directory knows as a person', () => {
    for (const name of [
      'PRET A MANGER', 'PRET A MANGER Hounslow GB', 'WAITROSE A',
      'To British Gas', 'To Octopus Energy', 'To Thames Water', 'To John Lewis', 'Payment to Virgin Media',
      // Bank-printed initials forms of brands: the same shape as "J SMITH", so only the directory tells them apart.
      'J SAINSBURY PLC', 'W M MORRISON', 'W H SMITH', 'To HMRC Self Assessment',
    ]) {
      expect(parsePayee({ name, amount: 5 }, false), name).toBeNull();
      expect(parsePayee({ name, amount: 5 }, true), `${name} (card)`).toBeNull();
    }
    expect(parsePayee({ name: '', merchant: 'To British Gas', amount: 5 }, false)).toBeNull();
    // Still a person: not in the directory.
    expect(parsePayee({ name: 'To Jane Smith', amount: 5 }, false)?.key).toBe('SMITH J');
    // Still a person: a first name that is also a brand is not the brand.
    expect(parsePayee({ name: 'To Zara Smith', amount: 5 }, false)?.key).toBe('SMITH Z');
    expect(parsePayee({ name: 'From Chase Brown', amount: -5 }, false)?.key).toBe('BROWN C');
  });

  it('reads a brand that is also a surname, with lone initials, as the person', () => {
    expect(parsePayee({ name: 'COSTA J', amount: 5 }, false)).toEqual({ key: 'COSTA J', name: 'J Costa', reference: '' });
    // The same key as the person's other rows, so they add up in one place.
    expect(parsePayee({ name: 'COSTA J A Dinner', amount: 5 }, false)?.key).toBe('COSTA J');
    expect(parsePayee({ name: 'From Jamie Costa', amount: -5 }, false)?.key).toBe('COSTA J');
    for (const name of ['COSTA', 'COSTA COFFEE', 'COSTA LEEDS', 'COSTA 4 LEEDS']) {
      expect(parsePayee({ name, amount: 5 }, false), name).toBeNull();
    }
    expect(parsePayee({ name: 'COSTA J', amount: 5 }, true)).toBeNull();
  });

  it('never reads a trade as a surname', () => {
    for (const name of [
      'A B HARDWARE', 'A J WINES', 'A J WINES Leeds', 'J J FOOD SERVICE', 'KEBAB K', 'CAFE J', 'HILL TAXIS A', 'NEXT A LUNCH', 'To Hill Motors',
    ]) {
      expect(parsePayee({ name, amount: 5 }, false), name).toBeNull();
    }
    // The reference is the payer's own words, so a trade there says nothing about who was paid.
    expect(parsePayee({ name: 'RIVERA S Pizza', amount: 5 }, false)?.key).toBe('RIVERA S');
    expect(parsePayee({ name: 'S RIVERA Taxis', amount: 5 }, false)?.key).toBe('RIVERA S');
    // Trades that are common surnames stay people.
    expect(parsePayee({ name: 'BAKER J', amount: 5 }, false)?.key).toBe('BAKER J');
    expect(parsePayee({ name: 'J BARBER', amount: 5 }, false)?.key).toBe('BARBER J');
  });

  it('falls back to merchant and collapses spaces', () => {
    expect(parsePayee({ name: '', merchant: 'To   Jo   Park', amount: 5 }, false)?.key).toBe('PARK J');
  });

  it('formats and bank rows share a key', () => {
    const a = parsePayee({ name: 'To Sam Rivera - Chase', amount: 5 }, false);
    const b = parsePayee({ name: 'RIVERA S India flights', amount: 5 }, false);
    expect(a?.key).toBe('RIVERA S');
    expect(b?.key).toBe(a?.key);
  });
});

describe('fingerprints', () => {
  it('have the agreed shapes', () => {
    expect(matchFingerprint('i', 'p')).toBe('people-match:i>p');
    expect(hideFingerprint('PARK J')).toBe('people-hide:PARK J');
    expect(settledFingerprint('p')).toBe('people-settled:p');
  });
});

describe('summarisePeople: people', () => {
  it('empty input gives empty arrays', () => {
    expect(run([])).toEqual({ people: [], hidden: [], suggestions: [], openShares: [] });
  });

  it('single row, totals, and display name from the longest first-name-first form', () => {
    const s = run([
      tx('a', 'To Sam Rivera - Chase', 20.5, '2026-12-01'),
      tx('b', 'RIVERA S India flights', -7.25, '2026-12-05'),
    ]);
    expect(s.people).toHaveLength(1);
    expect(s.people[0]).toMatchObject({ key: 'RIVERA S', name: 'Sam Rivera', paidIn: 7.25, paidOut: 20.5 });
    expect(s.people[0].payments.map(p => p.id)).toEqual(['b', 'a']);
    expect(s.people[0].payments[0]).toMatchObject({ direction: 'in', amount: 7.25 });
  });

  it('uses the bank-format name when no first-name-first form exists', () => {
    expect(run([tx('a', 'RIVERA S x', 5, '2026-12-01')]).people[0].name).toBe('S Rivera');
  });

  it('sorts by total then name', () => {
    const s = run([
      tx('a', 'To Jo Park', 10, '2026-12-01'),
      tx('b', 'To Priya Nair', 30, '2026-12-01'),
      tx('c', 'To Aaron Smith', 10, '2026-12-01'),
    ]);
    expect(s.people.map(p => p.name)).toEqual(['Priya Nair', 'Aaron Smith', 'Jo Park']);
  });

  it('excluded rows and card-account bank-format rows never become people', () => {
    const rows = [
      tx('a', 'To Jo Park', 10, '2026-12-01'),
      tx('b', 'RIVERA S flights', 10, '2026-12-01', { accountId: 'card1' }),
      tx('c', 'PARK J A x', 10, '2026-12-01', { bankAccountId: 'card1' }),
    ];
    expect(run(rows, { excludedIds: new Set(['a']), cardAccountIds: new Set(['card1']) }).people).toEqual([]);
  });

  it('window: only-old person dropped, boundary day kept, NaN and bad dates skipped', () => {
    const s = run([
      tx('old', 'To Jo Park', 10, '2025-12-12'),
      tx('edge', 'To Priya Nair', 10, '2025-12-13'),
      tx('nan', 'To Aaron Smith', Number.NaN, '2026-12-01'),
      tx('bad', 'To Sam Rivera', 10, 'not-a-date'),
      tx('zero', 'To Michael Cox', 0, '2026-12-01'),
      tx('future', 'To Dev Rao', 10, '2026-12-13'),
    ]);
    expect(s.people.map(p => p.name)).toEqual(['Priya Nair']);
  });

  it('hidden person is removed from people and suggestions', () => {
    const rows = [parent('p1', 100, 'AIR INDIA', '2026-11-01'), inflow('i1', 'Jo Park', 50, '2026-11-05')];
    expect(run(rows).suggestions).toHaveLength(1);
    const hidden = run(rows, { dismissed: new Set([hideFingerprint('PARK J')]) });
    expect(hidden.people).toEqual([]);
    expect(hidden.suggestions).toEqual([]);
    expect(hidden.hidden).toEqual([{ key: 'PARK J', name: 'Jo Park', recent: true }]);
  });

  it('lists everyone hidden by name, even with no recent or no loaded payment', () => {
    const s = run([
      tx('a', 'To Sam Rivera - Chase', 20, '2026-12-01'),
      tx('b', 'PARK J rent', 20, '2026-12-01'),
      tx('old', 'To Priya Nair', 10, '2025-01-05'),
    ], {
      dismissed: new Set([
        hideFingerprint('RIVERA S'), hideFingerprint('NAIR P'), hideFingerprint('COX M'),
        settledFingerprint('a'), matchFingerprint('a', 'b'),
      ]),
    });
    expect(s.people.map(p => p.key)).toEqual(['PARK J']);
    expect(s.hidden).toEqual([
      { key: 'COX M', name: 'COX M', recent: false },
      { key: 'NAIR P', name: 'Priya Nair', recent: false },
      { key: 'RIVERA S', name: 'Sam Rivera', recent: true },
    ]);
  });
});

describe('summarisePeople: suggestions', () => {
  it('suggests two people against a 3-way spend and caps at k-1', () => {
    const s = run([
      parent(),
      inflow('i1', 'Sam Rivera', 621.01, '2026-11-02'),
      inflow('i2', 'Priya Nair', 621.0, '2026-11-03'),
      inflow('i3', 'Jo Park', 621.0, '2026-11-20'), // later payer, not in the group: the split is already full
    ]);
    expect(s.suggestions.map(m => m.inflowId).sort()).toEqual(['i1', 'i2']);
    expect(s.people.find(p => p.key === 'PARK J')?.matches).toEqual([]);
    expect(s.suggestions.every(m => m.split === 3 && m.referenceFits && m.parentId === 'p1')).toBe(true);
    expect(s.suggestions.find(m => m.inflowId === 'i1')?.daysToRepay).toBe(32);
    expect(s.suggestions.map(m => m.inflowId)).toEqual(['i2', 'i1']);
  });

  it('reads near-equal payments from two people as one cost they each paid half of', () => {
    const s = run([
      parent('p1', 1240.99, 'PAYPAL *BOOKINGCOML BO PAYPAL COM GB', '2026-11-30'),
      inflow('i1', 'Sam Rivera', 621.01, '2026-11-26'),
      inflow('i2', 'Jo Park', 621, '2026-11-26', 'Flights'),
    ]);
    expect(s.suggestions.map(m => [m.inflowId, m.parentId, m.split, m.daysToRepay])).toEqual([['i1', 'p1', 2, 0], ['i2', 'p1', 2, 0]]);
  });

  it('a group can also leave you a share, and three payers can cover a spend in full', () => {
    const share = run([parent('p1', 90, 'DISHOOM', '2026-11-20'), inflow('i1', 'Sam Rivera', 30, '2026-11-21', ''), inflow('i2', 'Jo Park', 30, '2026-11-22', '')]);
    expect(share.suggestions.map(m => m.split)).toEqual([3, 3]);
    const all = run([
      parent(),
      inflow('i1', 'Sam Rivera', 621.01, '2026-10-20'),
      inflow('i2', 'Priya Nair', 621, '2026-10-21'),
      inflow('i3', 'Jo Park', 621, '2026-10-22'),
    ]);
    expect(all.suggestions.map(m => m.split)).toEqual([3, 3, 3]);
  });

  it('allows rounding up to 0.2% of a share, at most £1', () => {
    expect(shareTolerance(62100)).toBe(100);
    expect(shareTolerance(2000)).toBe(4);
    expect(shareTolerance(100)).toBe(1);
    expect(run([parent('p1', 60, 'DISHOOM', '2026-11-20'), inflow('i1', 'Sam Rivera', 21, '2026-11-21', '')]).suggestions).toEqual([]);
  });

  it('matches via the merchant synonym list and the EXPEDIA name', () => {
    const s = run([
      parent('p1', 1863.02, 'EXPEDIA 4471'),
      inflow('i1', 'Sam Rivera', 621.01, '2026-10-31'),
    ]);
    expect(s.suggestions[0].referenceFits).toBe(true);
  });

  it('a £100 dinner split three ways fits both rounding directions', () => {
    const s = run([
      parent('d', 100, 'BELLA ITALIA', '2026-11-01'),
      inflow('i1', 'Sam Rivera', 33.33, '2026-11-03', ''),
      inflow('i2', 'Priya Nair', 33.34, '2026-11-04', ''),
    ]);
    expect(s.suggestions.map(m => m.split)).toEqual([3, 3]);
  });

  it('rejects an inflow that fits no split', () => {
    expect(run([parent('d', 100, 'BELLA ITALIA', '2026-11-01'), inflow('i1', 'Sam Rivera', 41, '2026-11-03', '')]).suggestions).toEqual([]);
  });

  it('respects the lookback and the same-day allowance', () => {
    const rows = (parentDate: string) => [parent('d', 100, 'BELLA ITALIA', parentDate), inflow('i1', 'Sam Rivera', 50, '2026-11-30', 'Bella')];
    expect(run(rows('2026-08-02')).suggestions).toHaveLength(1);
    expect(run(rows('2026-08-01')).suggestions).toHaveLength(0);
    expect(run(rows('2026-12-07')).suggestions).toHaveLength(1); // paid 7 days before the charge posted
    expect(run(rows('2026-12-08')).suggestions).toHaveLength(0);
  });

  it('needs a reference to suggest a lone fit older than 45 days', () => {
    const rows = (parentDate: string) => [parent('d', 100, 'BELLA ITALIA', parentDate), inflow('i1', 'Sam Rivera', 50, '2026-11-30', '')];
    expect(run(rows('2026-10-16')).suggestions).toHaveLength(1);
    expect(run(rows('2026-10-15')).suggestions).toHaveLength(0);
  });

  it('only suggests money that landed in the last 60 days', () => {
    const rows = (inflowDate: string) => [parent('d', 100, 'BELLA ITALIA', '2026-10-01'), inflow('i1', 'Sam Rivera', 50, inflowDate, 'Bella')];
    expect(run(rows('2026-10-13')).suggestions).toHaveLength(1);
    expect(run(rows('2026-10-12')).suggestions).toHaveLength(0);
  });

  it('never takes a card bill, a transfer or a bare account number as the shared spend', () => {
    for (const name of ['AMERICAN EXPRESS', 'INTERNET TRANSFER', '000000 00000000 SOMETHING']) {
      expect(run([parent('d', 100, name, '2026-11-20'), inflow('i1', 'Sam Rivera', 50, '2026-11-30', '')]).suggestions).toEqual([]);
    }
  });

  it('drops a title and a repeated name after a comma, and skips organisations', () => {
    expect(parsePayee({ name: 'From Mrs C Kendal', amount: -5 }, false)?.key).toBe(parsePayee({ name: 'KENDAL C ref', amount: -5 }, false)?.key);
    expect(parsePayee({ name: 'To Ben Hale,ben Ryan Hale - Chase', amount: 5 }, false)?.name).toBe('Ben Hale');
    expect(parsePayee({ name: 'To West Town Medical Group - Chase', amount: 5 }, false)).toBeNull();
  });

  it('capitalises after a hyphen in a name', () => {
    expect(parsePayee({ name: 'From Jo George-jones', amount: -5 }, false)?.name).toBe('Jo George-Jones');
  });

  it('no suggestion when two candidates fit and neither fits the reference', () => {
    const s = run([
      parent('a', 100, 'SHOP ALPHA', '2026-11-01'),
      parent('b', 150, 'SHOP BETA', '2026-11-02'),
      inflow('i1', 'Sam Rivera', 50, '2026-11-05', 'stuff'),
    ]);
    expect(s.suggestions).toEqual([]);
  });

  it('one suggestion when exactly one candidate fits the reference', () => {
    const s = run([
      parent('a', 100, 'SHOP ALPHA', '2026-11-01'),
      parent('b', 150, 'VUE CINEMA', '2026-11-02'),
      inflow('i1', 'Sam Rivera', 50, '2026-11-05', 'cinema'),
    ]);
    expect(s.suggestions.map(m => m.parentId)).toEqual(['b']);
  });

  it('dismissed pair fingerprint removes the suggestion', () => {
    const rows = [parent('p1', 100, 'BELLA ITALIA', '2026-11-01'), inflow('i1', 'Sam Rivera', 50, '2026-11-05', '')];
    expect(run(rows).suggestions).toHaveLength(1);
    expect(run(rows, { dismissed: new Set([matchFingerprint('i1', 'p1')]) }).suggestions).toEqual([]);
  });

  it('inflow already in a refund netting row is not suggested', () => {
    const rows = [parent('p1', 100, 'BELLA ITALIA', '2026-11-01'), inflow('i1', 'Sam Rivera', 50, '2026-11-05', '')];
    const netting = [{ id: 'n1', parentTransactionId: 'p1', inflowTransactionId: 'i1', kind: 'refund' as const }];
    expect(run(rows, { netting }).suggestions).toEqual([]);
  });

  it('parents on excluded ids or in Transfers are not candidates', () => {
    const p = parent('p1', 100, 'BELLA ITALIA', '2026-11-01');
    const i = inflow('i1', 'Sam Rivera', 50, '2026-11-05', '');
    expect(run([p, i], { excludedIds: new Set(['p1']) }).suggestions).toEqual([]);
    expect(run([{ ...p, category: 'Transfers' }, i]).suggestions).toEqual([]);
  });

  it('a person gets at most one link per parent', () => {
    const s = run([
      parent('p1', 300, 'BELLA ITALIA', '2026-11-01'),
      inflow('i1', 'Sam Rivera', 100, '2026-11-05', ''),
      inflow('i2', 'Sam Rivera', 100, '2026-11-06', ''),
    ]);
    expect(s.suggestions).toHaveLength(1);
  });
});

describe('summarisePeople: confirmed links and open shares', () => {
  const link = (id: string, p: string, i: string) =>
    ({ id, parentTransactionId: p, inflowTransactionId: i, kind: 'reimbursement' as const });

  it('confirmed matches, odd and even medians, and an open share', () => {
    const rows = [
      parent('p1', 90, 'BELLA ITALIA', '2026-11-01'),
      parent('p2', 90, 'BELLA ITALIA', '2026-11-10'),
      parent('p3', 90, 'BELLA ITALIA', '2026-11-20'),
      inflow('i1', 'Sam Rivera', 30, '2026-11-03', ''),
      inflow('i2', 'Sam Rivera', 30, '2026-11-17', ''),
      inflow('i3', 'Sam Rivera', 30, '2026-11-30', ''),
    ];
    const odd = run(rows, { netting: [link('n1', 'p1', 'i1'), link('n2', 'p2', 'i2'), link('n3', 'p3', 'i3')] });
    expect(odd.people[0].medianDaysToRepay).toBe(7);
    expect(odd.people[0].matches.every(m => m.confirmed)).toBe(true);
    expect(odd.people[0].matches[0]).toMatchObject({ inflowId: 'i3', nettingId: 'n3', split: 3 });

    const even = run(rows, { netting: [link('n1', 'p1', 'i1'), link('n2', 'p2', 'i2')] });
    expect(even.people[0].medianDaysToRepay).toBe(5); // (2 + 7) / 2 = 4.5 -> 5

    expect(run(rows).people[0].medianDaysToRepay).toBeNull();
  });

  it('open share when 1 of 2 expected repayments has arrived; settled removes it', () => {
    const rows = [
      parent('p1', 90, 'BELLA ITALIA', '2026-11-02'),
      inflow('i1', 'Sam Rivera', 30, '2026-11-05', ''),
    ];
    const netting = [link('n1', 'p1', 'i1')];
    const s = run(rows, { netting });
    expect(s.openShares).toEqual([{
      parentId: 'p1', parentName: 'BELLA ITALIA', parentAmount: 90, parentDate: '2026-11-02',
      split: 3, paidShares: 1, shareAmount: 30, daysOpen: 40,
    }]);
    expect(run(rows, { netting, dismissed: new Set([settledFingerprint('p1')]) }).openShares).toEqual([]);
  });

  it('answeredOnly keeps confirmed repayments and asks nothing', () => {
    const rows = [
      parent('p1', 90, 'BELLA ITALIA', '2026-11-02'),
      inflow('i1', 'Sam Rivera', 30, '2026-11-05', ''),
      parent('p2', 40, 'BELLA ITALIA', '2026-11-20'),
      inflow('i2', 'Priya Nair', 20, '2026-11-21', ''),
    ];
    const full = run(rows, { netting: [link('n1', 'p1', 'i1')] });
    expect(full.suggestions.map(m => m.inflowId)).toEqual(['i2']);
    expect(full.openShares).toHaveLength(1);
    const held = answeredOnly(full);
    expect(held.suggestions).toEqual([]);
    expect(held.openShares).toEqual([]);
    // The held-back payment reads as unmatched, so it can still be linked by hand.
    expect(Object.fromEntries(held.people.map(x => [x.key, x.matches.map(m => m.inflowId)]))).toEqual({ 'RIVERA S': ['i1'], 'NAIR P': [] });
    expect(held.people.map(x => x.payments)).toEqual(full.people.map(x => x.payments));
  });

  it('no open share once k-1 repayments have arrived', () => {
    const rows = [
      parent('p1', 90, 'BELLA ITALIA', '2026-11-02'),
      inflow('i1', 'Sam Rivera', 30, '2026-11-05', ''),
      inflow('i2', 'Priya Nair', 30, '2026-11-06', ''),
    ];
    expect(run(rows, { netting: [link('n1', 'p1', 'i1'), link('n2', 'p1', 'i2')] }).openShares).toEqual([]);
  });

  it('ignores reimbursement links whose inflow is not a person or parent is missing', () => {
    const rows = [parent('p1', 90, 'BELLA ITALIA', '2026-11-02'), tx('x', 'SALARY CO', -30, '2026-11-05')];
    const s = run(rows, { netting: [link('n1', 'p1', 'x'), link('n2', 'gone', 'x')] });
    expect(s.openShares).toEqual([]);
    expect(s.people).toEqual([]);
  });
});

describe('cardAccountIdsOf', () => {
  it('picks credit accounts and tl_card_ ids only', () => {
    const ids = cardAccountIdsOf([
      { id: 'a', type: 'credit' }, { id: 'tl_card_1' }, { id: 'b', type: 'checking' }, { id: 'c' },
    ]);
    expect([...ids].sort()).toEqual(['a', 'tl_card_1']);
    expect(cardAccountIdsOf([]).size).toBe(0);
  });
});
