import { describe, expect, it } from 'vitest';
import {
  findAutoInternalSingleLegs,
  findCrossCurrencyTransferCandidates,
  findSingleLegTransferCandidates,
  findTransferCycles,
  findTransferPairCandidates,
  findUnlandedCardPayments,
  isHighConfidenceTransferPair,
  TRANSFER_MATCH_WINDOW_DAYS,
  transferExcludedTransactionIds,
  transferPairKey,
  type ConfirmedTransferLink,
  type SingleLegVerdict,
  type TransferCandidateTransaction,
  type TransferPairCandidate,
} from './transfer-detection';

const tx = (overrides: Partial<TransferCandidateTransaction> = {}): TransferCandidateTransaction => ({
  id: 'out',
  date: '2026-01-01',
  name: 'PAYMENT',
  amount: 500,
  accountId: 'current',
  ...overrides,
});

describe('findTransferPairCandidates', () => {
  it('returns an empty array for empty input', () => {
    expect(findTransferPairCandidates([])).toEqual([]);
  });

  it('pairs an outflow on one account with a matching inflow on another', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'out1', amount: 500, accountId: 'current' }),
      tx({ id: 'in1', amount: -500, accountId: 'savings' }),
    ]);

    expect(candidates).toEqual([
      expect.objectContaining({
        outflowId: 'out1', inflowId: 'in1', amount: 500, fromAccountId: 'current', toAccountId: 'savings', daysApart: 0,
      }),
    ]);
  });

  it('pairs when the inflow posts before the outflow', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'out1', date: '2026-01-05', amount: 500, accountId: 'current' }),
      tx({ id: 'in1', date: '2026-01-03', amount: -500, accountId: 'savings' }),
    ]);

    expect(candidates).toEqual([
      expect.objectContaining({ outflowId: 'out1', inflowId: 'in1', daysApart: 2 }),
    ]);
  });

  it('includes a pair straddling the window boundary at exactly the window and excludes one day beyond', () => {
    const withinWindow = findTransferPairCandidates([
      tx({ id: 'out1', date: '2026-01-01', amount: 500, accountId: 'current' }),
      tx({ id: 'in1', date: '2026-01-04', amount: -500, accountId: 'savings' }), // 3 days
    ]);
    expect(withinWindow).toHaveLength(1);
    expect(withinWindow[0]?.daysApart).toBe(TRANSFER_MATCH_WINDOW_DAYS);

    const beyondWindow = findTransferPairCandidates([
      tx({ id: 'out2', date: '2026-01-01', amount: 500, accountId: 'current' }),
      tx({ id: 'in2', date: '2026-01-05', amount: -500, accountId: 'savings' }), // 4 days
    ]);
    expect(beyondWindow).toEqual([]);
  });

  it('respects a custom window when supplied', () => {
    const candidates = findTransferPairCandidates(
      [
        tx({ id: 'out1', date: '2026-01-01', amount: 500, accountId: 'current' }),
        tx({ id: 'in1', date: '2026-01-08', amount: -500, accountId: 'savings' }), // 7 days
      ],
      7,
    );
    expect(candidates).toHaveLength(1);
  });

  it('compares amounts as pence, so 0.1 + 0.2 still matches -0.3', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'out1', amount: 0.1 + 0.2, accountId: 'current' }),
      tx({ id: 'in1', amount: -0.3, accountId: 'savings' }),
    ]);

    expect(candidates).toEqual([
      expect.objectContaining({ outflowId: 'out1', inflowId: 'in1', amount: 0.3 }),
    ]);
  });

  it('never pairs amounts a penny apart, same-account rows, null-account rows, or an unmatched salary credit', () => {
    const candidates = findTransferPairCandidates([
      // A penny apart.
      tx({ id: 'penny-out', amount: 500, accountId: 'current' }),
      tx({ id: 'penny-in', amount: -499.99, accountId: 'savings' }),
      // Same account on both legs.
      tx({ id: 'same-out', amount: 200, accountId: 'current' }),
      tx({ id: 'same-in', amount: -200, accountId: 'current' }),
      // No account attributed to either row.
      tx({ id: 'null-out', amount: 300, accountId: null }),
      tx({ id: 'null-in', amount: -300, accountId: null }),
      // A genuine salary credit with no outflow counterpart anywhere.
      tx({ id: 'salary', name: 'ACME PAYROLL', amount: -2300, accountId: 'current' }),
    ]);

    expect(candidates).toEqual([]);
  });

  it('never pairs a zero-amount row', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'zero-out', amount: 0, accountId: 'current' }),
      tx({ id: 'zero-in', amount: 0, accountId: 'savings' }),
    ]);
    expect(candidates).toEqual([]);
  });

  it('skips rows with an unparseable date rather than throwing', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'out1', date: '01/01/2026', amount: 500, accountId: 'current' }),
      tx({ id: 'in1', date: '2026-01-01', amount: -500, accountId: 'savings' }),
    ]);
    expect(candidates).toEqual([]);
  });

  it('resolves competing candidates deterministically, one-to-one', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'out1', date: '2026-01-01', amount: 500, accountId: 'current' }),
      tx({ id: 'inA', date: '2026-01-01', amount: -500, accountId: 'savings-a' }),
      tx({ id: 'inB', date: '2026-01-01', amount: -500, accountId: 'savings-b' }),
    ]);

    // Both `inA` and `inB` are equally valid matches for `out1`; the
    // lexicographically smallest inflow id wins, and `inB` is left unpaired
    // rather than silently matched to something else.
    expect(candidates).toEqual([
      expect.objectContaining({ outflowId: 'out1', inflowId: 'inA' }),
    ]);
  });

  it('pairs two same-day, same-amount transfers between the same accounts one-to-one', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'out1', date: '2026-01-01', amount: 500, accountId: 'current' }),
      tx({ id: 'out2', date: '2026-01-01', amount: 500, accountId: 'current' }),
      tx({ id: 'in1', date: '2026-01-01', amount: -500, accountId: 'savings' }),
      tx({ id: 'in2', date: '2026-01-01', amount: -500, accountId: 'savings' }),
    ]);

    expect(candidates).toHaveLength(2);
    expect(candidates.map(c => [c.outflowId, c.inflowId])).toEqual([
      ['out1', 'in1'],
      ['out2', 'in2'],
    ]);
  });

  it('emits and orders signals as specified', () => {
    const candidates = findTransferPairCandidates([
      tx({
        id: 'out1', date: '2026-01-01', name: 'Transfer to savings', amount: 500,
        accountId: 'current', providerCategory: 'transfer',
      }),
      tx({
        id: 'in1', date: '2026-01-01', name: 'FROM CURRENT', amount: -500,
        accountId: 'savings', category: 'Savings',
      }),
    ]);

    expect(candidates[0]?.signals).toEqual([
      'exact_amount',
      'same_day',
      'provider_says_transfer',
      'name_suggests_transfer',
      'savings_category',
    ]);
  });

  it('emits only exact_amount for a plain match with no other evidence', () => {
    const candidates = findTransferPairCandidates([
      tx({ id: 'out1', date: '2026-01-01', name: 'PAYMENT', amount: 500, accountId: 'current' }),
      tx({ id: 'in1', date: '2026-01-03', name: 'RECEIPT', amount: -500, accountId: 'savings' }),
    ]);

    expect(candidates[0]?.signals).toEqual(['exact_amount']);
  });

  it('never proposes a dismissed pair again', () => {
    const candidates = findTransferPairCandidates(
      [
        tx({ id: 'out1', amount: 500, accountId: 'current' }),
        tx({ id: 'in1', amount: -500, accountId: 'savings' }),
      ],
      TRANSFER_MATCH_WINDOW_DAYS,
      new Set([transferPairKey('out1', 'in1')]),
    );
    expect(candidates).toEqual([]);
  });

  it('lets a row whose closest pairing was dismissed pair with its next-best partner', () => {
    const rows = [
      tx({ id: 'out1', date: '2026-01-01', amount: 500, accountId: 'current' }),
      tx({ id: 'inNear', date: '2026-01-01', amount: -500, accountId: 'savings' }),
      tx({ id: 'inFar', date: '2026-01-03', amount: -500, accountId: 'isa' }),
    ];

    expect(findTransferPairCandidates(rows)).toEqual([
      expect.objectContaining({ outflowId: 'out1', inflowId: 'inNear' }),
    ]);
    // Dismissed before assignment, not filtered after it: the rejected
    // pairing does not keep `out1` claimed.
    expect(findTransferPairCandidates(rows, TRANSFER_MATCH_WINDOW_DAYS, new Set([transferPairKey('out1', 'inNear')])))
      .toEqual([expect.objectContaining({ outflowId: 'out1', inflowId: 'inFar', daysApart: 2 })]);
  });

  it('matches only exact amounts across a mixed ledger, whatever order rows arrive in', () => {
    const rows = [
      tx({ id: 'in-250', amount: -250, accountId: 'savings' }),
      tx({ id: 'out-500', amount: 500, accountId: 'current' }),
      tx({ id: 'in-499', amount: -499.99, accountId: 'savings' }),
      tx({ id: 'out-250', amount: 250, accountId: 'current' }),
      tx({ id: 'in-500', amount: -500, accountId: 'isa' }),
    ];
    const pairs = (input: TransferCandidateTransaction[]) =>
      findTransferPairCandidates(input).map(c => [c.outflowId, c.inflowId]);

    expect(pairs(rows)).toEqual([['out-250', 'in-250'], ['out-500', 'in-500']]);
    expect(pairs([...rows].reverse())).toEqual(pairs(rows));
  });
});

describe('findTransferCycles', () => {
  const pair = (overrides: Partial<TransferPairCandidate> = {}): TransferPairCandidate => ({
    outflowId: 'o',
    inflowId: 'i',
    amount: 100,
    fromAccountId: 'A',
    toAccountId: 'B',
    daysApart: 0,
    signals: ['exact_amount'],
    ...overrides,
  });

  it('returns an empty array for empty input', () => {
    expect(findTransferCycles([])).toEqual([]);
  });

  it('finds an A -> B -> A round trip as a single cycle', () => {
    const pairs = [
      pair({ outflowId: 'o1', inflowId: 'i1', fromAccountId: 'A', toAccountId: 'B', amount: 100 }),
      pair({ outflowId: 'o2', inflowId: 'i2', fromAccountId: 'B', toAccountId: 'A', amount: 100 }),
    ];

    const cycles = findTransferCycles(pairs);

    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.accountPath).toEqual(['A', 'B', 'A']);
    expect(cycles[0]?.pairs.map(p => p.outflowId)).toEqual(['o1', 'o2']);
    expect(cycles[0]?.totalMoved).toBe(200);
  });

  it('finds a three-account loop A -> B -> C -> A', () => {
    const pairs = [
      pair({ outflowId: 'o1', inflowId: 'i1', fromAccountId: 'A', toAccountId: 'B', amount: 50 }),
      pair({ outflowId: 'o2', inflowId: 'i2', fromAccountId: 'B', toAccountId: 'C', amount: 50 }),
      pair({ outflowId: 'o3', inflowId: 'i3', fromAccountId: 'C', toAccountId: 'A', amount: 50 }),
    ];

    const cycles = findTransferCycles(pairs);

    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.accountPath).toEqual(['A', 'B', 'C', 'A']);
    expect(cycles[0]?.totalMoved).toBe(150);
  });

  it('does not report a cycle for a chain of pairs with no path back to the start', () => {
    const pairs = [
      pair({ outflowId: 'o1', inflowId: 'i1', fromAccountId: 'A', toAccountId: 'B', amount: 50 }),
      pair({ outflowId: 'o2', inflowId: 'i2', fromAccountId: 'B', toAccountId: 'C', amount: 50 }),
    ];

    expect(findTransferCycles(pairs)).toEqual([]);
  });

  it('does not reuse a pair across two reported cycles', () => {
    // A <-> B round trip, plus a spare pair from B that goes nowhere back to A.
    const shared = pair({ outflowId: 'o1', inflowId: 'i1', fromAccountId: 'A', toAccountId: 'B', amount: 100 });
    const pairs = [
      shared,
      pair({ outflowId: 'o2', inflowId: 'i2', fromAccountId: 'B', toAccountId: 'A', amount: 100 }),
    ];

    const cycles = findTransferCycles(pairs);
    const usedIds = cycles.flatMap(c => c.pairs.map(p => p.outflowId));
    expect(new Set(usedIds).size).toBe(usedIds.length);
  });
});

describe('findSingleLegTransferCandidates', () => {
  const NO_EXCLUDED: ReadonlySet<string> = new Set();

  it('returns an empty array for empty input', () => {
    expect(findSingleLegTransferCandidates([], NO_EXCLUDED)).toEqual([]);
  });

  it('proposes a row on provider signal alone', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'PAYMENT', amount: 500, providerCategory: 'transfer' })],
      NO_EXCLUDED,
    );
    expect(candidates).toEqual([
      expect.objectContaining({ transactionId: 'out1', signals: ['provider_says_transfer'] }),
    ]);
  });

  it('proposes a row on name signal alone', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'Transfer to ISA', amount: 500 })],
      NO_EXCLUDED,
    );
    expect(candidates).toEqual([
      expect.objectContaining({ transactionId: 'out1', signals: ['name_suggests_transfer'] }),
    ]);
  });

  it('orders both signals provider then name when both are present', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'Transfer to ISA', amount: 500, providerCategory: 'transfer' })],
      NO_EXCLUDED,
    );
    expect(candidates[0]?.signals).toEqual(['provider_says_transfer', 'name_suggests_transfer']);
  });

  it('does not propose a row with no signal', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'TESCO STORES', amount: 500 })],
      NO_EXCLUDED,
    );
    expect(candidates).toEqual([]);
  });

  it('does not use the Savings category as a signal', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'TESCO STORES', amount: 500, category: 'Savings' })],
      NO_EXCLUDED,
    );
    expect(candidates).toEqual([]);
  });

  it('skips a row whose id is in excludedIds', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'Transfer to ISA', amount: 500 })],
      new Set(['out1']),
    );
    expect(candidates).toEqual([]);
  });

  it('skips a zero-amount row', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'Transfer to ISA', amount: 0 })],
      NO_EXCLUDED,
    );
    expect(candidates).toEqual([]);
  });

  it('reports direction out for a positive amount and in for a negative amount, absolute and 2dp', () => {
    const candidates = findSingleLegTransferCandidates(
      [
        tx({ id: 'out1', name: 'Transfer out', amount: 250.5 }),
        tx({ id: 'in1', name: 'Transfer in', amount: -250.5 }),
      ],
      NO_EXCLUDED,
    );
    // Same date, so the id tie-break puts 'in1' before 'out1'; that ordering
    // is exercised on its own below, this test only cares about direction
    // and amount.
    expect(candidates).toEqual([
      expect.objectContaining({ transactionId: 'in1', direction: 'in', amount: 250.5 }),
      expect.objectContaining({ transactionId: 'out1', direction: 'out', amount: 250.5 }),
    ]);
  });

  it('still proposes a row with a null accountId', () => {
    const candidates = findSingleLegTransferCandidates(
      [tx({ id: 'out1', name: 'Transfer to ISA', amount: 500, accountId: null })],
      NO_EXCLUDED,
    );
    expect(candidates).toEqual([
      expect.objectContaining({ transactionId: 'out1', accountId: null }),
    ]);
  });

  it('orders newest date first, ties broken by id ascending, unparseable dates last', () => {
    const candidates = findSingleLegTransferCandidates(
      [
        tx({ id: 'z-old', name: 'Transfer', amount: 100, date: '2026-01-01' }),
        tx({ id: 'b-new', name: 'Transfer', amount: 100, date: '2026-01-10' }),
        tx({ id: 'a-new', name: 'Transfer', amount: 100, date: '2026-01-10' }),
        tx({ id: 'bad-date', name: 'Transfer', amount: 100, date: '10/01/2026' }),
      ],
      NO_EXCLUDED,
    );
    expect(candidates.map(c => c.transactionId)).toEqual(['a-new', 'b-new', 'z-old', 'bad-date']);
  });
});

describe('transferExcludedTransactionIds', () => {
  const link = (overrides: Partial<ConfirmedTransferLink> = {}): ConfirmedTransferLink => ({
    outflowTransactionId: 'out1',
    inflowTransactionId: 'in1',
    ...overrides,
  });

  it('returns an empty set for empty input', () => {
    expect(transferExcludedTransactionIds([])).toEqual(new Set());
  });

  it('includes both legs of every confirmed link', () => {
    expect(transferExcludedTransactionIds([link()])).toEqual(new Set(['out1', 'in1']));
  });

  it('includes a single leg verdicted internal', () => {
    const singleLegs: { transactionId: string; verdict: SingleLegVerdict }[] = [
      { transactionId: 'solo1', verdict: 'internal' },
    ];
    expect(transferExcludedTransactionIds([], singleLegs)).toEqual(new Set(['solo1']));
  });

  it('excludes nothing for a single leg verdicted external', () => {
    const singleLegs: { transactionId: string; verdict: SingleLegVerdict }[] = [
      { transactionId: 'solo1', verdict: 'external' },
    ];
    expect(transferExcludedTransactionIds([], singleLegs)).toEqual(new Set());
  });

  it('combines confirmed links and internal single legs, leaving external ones out', () => {
    const singleLegs: { transactionId: string; verdict: SingleLegVerdict }[] = [
      { transactionId: 'solo-internal', verdict: 'internal' },
      { transactionId: 'solo-external', verdict: 'external' },
    ];
    expect(transferExcludedTransactionIds([link()], singleLegs))
      .toEqual(new Set(['out1', 'in1', 'solo-internal']));
  });

  it('keeps the old behaviour when the second parameter is omitted', () => {
    expect(transferExcludedTransactionIds([link()])).toEqual(new Set(['out1', 'in1']));
  });

  it('also excludes high-confidence auto pairs and auto-internal single legs', () => {
    const autoPair: TransferPairCandidate = {
      outflowId: 'auto-out',
      inflowId: 'auto-in',
      amount: 100,
      fromAccountId: 'current',
      toAccountId: 'amex',
      daysApart: 0,
      signals: ['exact_amount', 'same_day', 'card_repayment'],
    };
    expect(transferExcludedTransactionIds([], [], [autoPair], ['t212-1']))
      .toEqual(new Set(['auto-out', 'auto-in', 't212-1']));
  });
});

describe('isHighConfidenceTransferPair', () => {
  it('marks checking -> credit card repayments as high confidence', () => {
    const [pair] = findTransferPairCandidates([
      tx({ id: 'out', amount: 450, accountId: 'lloyds', accountType: 'checking', name: 'AMEX DIRECT DEBIT' }),
      tx({ id: 'in', amount: -450, accountId: 'amex', accountType: 'credit', name: 'PAYMENT RECEIVED' }),
    ]);
    expect(pair).toBeDefined();
    expect(pair!.signals).toContain('card_repayment');
    expect(isHighConfidenceTransferPair(pair!)).toBe(true);
  });

  it('still pairs a transfer whose reference says refund', () => {
    expect(findTransferPairCandidates([
      tx({ id: 'out', amount: 50, accountId: 'chase', name: 'To Example Bank', providerCategory: 'transfer' }),
      tx({ id: 'in', amount: -50, accountId: 'lloyds', name: 'Trip refund', providerCategory: 'transfer' }),
    ])).toHaveLength(1);
  });

  it('never pairs money a shop or bank gave back with a purchase', () => {
    for (const name of ['CLUB LLOYDS WAIVED', '(Refund) - Example Shop']) {
      expect(findTransferPairCandidates([
        tx({ id: 'out', amount: 5, accountId: 'chase', accountType: 'checking', name: 'Example Photo Booth' }),
        tx({ id: 'in', amount: -5, accountId: 'lloyds', accountType: 'credit', accountName: 'Club Lloyds', name }),
      ])).toEqual([]);
    }
  });

  it('marks account-name matches as high confidence', () => {
    const [pair] = findTransferPairCandidates([
      tx({ id: 'out', amount: 200, accountId: 'hsbc', accountName: 'HSBC Current', name: 'To Revolut' }),
      tx({ id: 'in', amount: -200, accountId: 'rev', accountName: 'Revolut', name: 'Top up' }),
    ]);
    expect(pair).toBeDefined();
    expect(pair!.signals).toContain('account_name_match');
    expect(isHighConfidenceTransferPair(pair!)).toBe(true);
  });

  it('leaves plain exact-amount pairs without corroborating signals as ambiguous', () => {
    const [pair] = findTransferPairCandidates([
      tx({ id: 'out', amount: 25, accountId: 'a', name: 'COFFEE SHOP', date: '2026-01-01' }),
      tx({ id: 'in', amount: -25, accountId: 'b', name: 'CASHBACK', date: '2026-01-02' }),
    ]);
    expect(pair).toBeDefined();
    expect(isHighConfidenceTransferPair(pair!)).toBe(false);
  });
});

describe('findAutoInternalSingleLegs', () => {
  it('detects unambiguous self-investment platforms and respects excludedIds', () => {
    const rows = [
      tx({ id: 't1', amount: 500, name: 'TRADING 212 UK LTD' }),
      tx({ id: 't2', amount: 250, name: 'VANGUARD ASSET MANAGEMENT' }),
      tx({ id: 't3', amount: 30, name: 'TESCO STORES' }),
    ];
    const detected = findAutoInternalSingleLegs(rows, new Set(['t2']));
    expect(detected.map(d => d.transactionId)).toEqual(['t1']);
  });

  it('knows the broker names banks print instead of the brand', () => {
    const rows = [
      tx({ id: 't212', amount: 500, name: 'Trading TwoOneTwo 13zN69szK8' }),
      tx({ id: 'kraken', amount: 250, name: 'Payward Services L8400f933611a88a3PL' }),
    ];
    expect(findAutoInternalSingleLegs(rows, new Set()).map(d => d.transactionId).sort()).toEqual(['kraken', 't212']);
  });

  describe('with the owner named', () => {
    const owner = { fullName: 'Jane Doe', accountNames: ['Boosted Savings', 'Current Account'], accountIssuers: ['Chase', 'Amex'] };
    const found = (names: string[]) => findAutoInternalSingleLegs(
      names.map((name, i) => tx({ id: String(i), amount: i % 2 ? -100 : 100, name })),
      new Set(),
      owner,
    ).map(d => names[Number(d.transactionId)]);

    it('counts money paid to or from the owner by any bank spelling as their own', () => {
      const own = [
        'Jane Doe Chase Savings',
        'From Doe J - Chase',
        'From Doe J - Chase Savings',
        'To Jane Doe - Chase',
        'From J Doe',
        'DOE J 4659430291043748',
        'Payment from Jane Doe',
        'DOE JANE',
        'Jane Doe sent from Shares',
      ];
      expect(found(own)).toEqual(own);
    });

    it('leaves a friend paying the owner, a relative, and the surname alone counted', () => {
      expect(found([
        'From A Friend - Jane Doe',
        'To Joe Doe - Chase',
        'Doe Appa Home',
        'To Doe',
        'Sandwich Shop Jane Doe',
        'JANEDOE LTD',
        'Two One Two Cafe',
      ])).toEqual([]);
    });

    it('leaves an initial with anything else after it counted: a relative prints the same', () => {
      expect(found([
        'DOE J JANE FEES',
        'DOE J CODE CLUB',
        'MRS J DOE',
        'From Mrs J Doe',
        'MR J DOE NOTTINGHAM BUILDIN',
      ])).toEqual([]);
    });

    it('counts the bank\'s wording for one of the owner\'s accounts', () => {
      expect(found(['To Boosted account', 'From Boosted account', 'To Gold account', 'To Box account'])).toEqual([
        'To Boosted account',
        'From Boosted account',
      ]);
    });

    it('needs both names: a one-word name never matches', () => {
      const rows = [tx({ id: 'x', amount: 10, name: 'From Jane - Chase' })];
      expect(findAutoInternalSingleLegs(rows, new Set(), { fullName: 'Jane' })).toEqual([]);
    });
  });
});

describe('findUnlandedCardPayments', () => {
  const pay = (id: string, date: string, more: Partial<TransferCandidateTransaction> = {}) => tx({ id, date, name: 'OTTER CARD 4021', amount: 80, accountType: 'checking', ...more });
  const land = (id: string, date: string, more: Partial<TransferCandidateTransaction> = {}) => tx({ id, date, name: 'Thank you', amount: -80, accountId: 'card', accountType: 'credit', ...more });
  const rows = [pay('p1', '2026-01-20'), land('l1', '2026-01-21'), pay('p2', '2026-02-20'), land('l2', '2026-02-21'), pay('p3', '2026-03-20')];
  const pairs = [{ outflowId: 'p1', inflowId: 'l1' }, { outflowId: 'p2', inflowId: 'l2' }];
  const answered = new Set(['p1', 'l1', 'p2', 'l2']);
  const found = (more: TransferCandidateTransaction[] = rows, known = pairs, done = answered) => findUnlandedCardPayments(more, known, done).map(c => c.transactionId);

  it('counts a card payment as own money before the card shows it, when two earlier ones did', () => {
    expect(found()).toEqual(['p3']);
    expect(found(rows, pairs.slice(0, 1))).toEqual([]);
    expect(found(rows, pairs, new Set([...answered, 'p3']))).toEqual([]);
  });

  it('asks instead once the card has later rows, or when two cards share the wording', () => {
    expect(found([...rows, land('buy', '2026-03-22', { amount: 12, name: 'Cafe' })])).toEqual([]);
    expect(found(rows.map(row => (row.id === 'l2' ? { ...row, accountId: 'other-card' } : row)))).toEqual([]);
  });

  it('is not fooled by a loan from the same bank, unless the owner said that was theirs too', () => {
    const loan = (id: string, date: string) => pay(id, date, { name: 'OTTER CARD LOAN 77', amount: 150 });
    const both = [...rows, loan('n1', '2026-02-05'), loan('n2', '2026-03-22')];
    expect(found(both)).toEqual([]);
    expect(findUnlandedCardPayments(both, pairs, answered, new Set(['n1'])).map(c => [c.transactionId, c.cardId])).toEqual([['p3', 'card'], ['n2', 'card']]);
    // One already answered as their own money still paid the card.
    expect(findUnlandedCardPayments(rows, pairs, new Set([...answered, 'p3']), new Set(['p3'])).map(c => c.cardId)).toEqual(['card']);
  });

  it('stops once the card has had no rows for two months', () => {
    expect(found([...rows, pay('p4', '2026-04-22'), pay('p5', '2026-04-23')])).toEqual(['p3', 'p4']);
  });

  it('says nothing about another shop, or the same words on another account', () => {
    expect(found([...rows.slice(0, 4), pay('x', '2026-03-20', { name: 'OTTER CAFE' }), pay('y', '2026-03-20', { accountId: 'joint' })])).toEqual([]);
  });
});

describe('findCrossCurrencyTransferCandidates', () => {
  it('proposes near-match transfer pairs within 5% FX tolerance when transfer evidence exists', () => {
    const candidates = findCrossCurrencyTransferCandidates([
      tx({ id: 'gbp', amount: 100, accountId: 'hsbc', name: 'Transfer to Revolut', date: '2026-03-01', providerCategory: 'transfer' }),
      tx({ id: 'eur', amount: -97.5, accountId: 'rev', name: 'FX Top up', date: '2026-03-02' }),
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.outflowId).toBe('gbp');
    expect(candidates[0]!.inflowId).toBe('eur');
  });
});
