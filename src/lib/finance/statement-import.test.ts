import { describe, expect, it } from 'vitest';
import {
  detectStatementFormat,
  pairWithSaved,
  parseCsvStatement,
  parseOfxStatement,
  parseStatementDate,
  statementTransactionId,
} from './statement-import';

describe('parseCsvStatement', () => {
  it('parses quoted descriptions and converts bank-signed amounts to ledger signs', () => {
    const parsed = parseCsvStatement(`Date,Description,Amount\n08/09/2026,"TESCO, High Street",-12.34\n09/09/2026,Salary,2500.00`);

    expect(parsed.issues).toEqual([]);
    expect(parsed.transactions).toEqual([
      { date: '2026-09-08', description: 'TESCO, High Street', amount: 12.34, sourceRow: 2, sourceId: undefined },
      { date: '2026-09-09', description: 'Salary', amount: -2500, sourceRow: 3, sourceId: undefined },
    ]);
    expect(parsed.ambiguousDateCount).toBe(2);
  });

  it('uses debit and credit columns over an ambiguous general amount convention', () => {
    const parsed = parseCsvStatement(`Date;Narrative;Debit;Credit\n13/09/2026;Card payment;42.50;\n14/09/2026;Refund;;10.00`);

    expect(parsed.transactions.map(transaction => transaction.amount)).toEqual([42.5, -10]);
  });

  it('lets a user choose month-first for an explicitly US-format export', () => {
    const parsed = parseCsvStatement('Date,Description,Amount\n05/06/2026,Shop,-1.00', { numericDateOrder: 'month-first' });

    expect(parsed.transactions[0].date).toBe('2026-05-06');
  });

  it('reports broken rows without discarding valid transactions', () => {
    const parsed = parseCsvStatement('Date,Description,Amount\ninvalid,No date,-1\n07/09/2026,Valid,-2');

    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.issues).toEqual([{ sourceRow: 2, message: 'Skipped: date is missing or invalid.' }]);
  });
});

describe('parseOfxStatement', () => {
  it('handles classic OFX records without closing field tags', () => {
    const timezone = `${String.fromCharCode(91)}-4:GMT${String.fromCharCode(93)}`;
    const parsed = parseOfxStatement(`<OFX>\n<BANKTRANLIST>\n<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20240812\n<TRNAMT>-7.25\n<FITID>abc-1\n<NAME>Coffee Shop\n<MEMO>Morning coffee\n<STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20240813${timezone}\n<TRNAMT>10.00\n<FITID>abc-2\n<MEMO>Refund\n</BANKTRANLIST>`);

    expect(parsed.issues).toEqual([]);
    expect(parsed.transactions).toEqual([
      { date: '2024-08-12', description: 'Coffee Shop', amount: 7.25, sourceId: 'abc-1', sourceRow: 1 },
      { date: '2024-08-13', description: 'Refund', amount: -10, sourceId: 'abc-2', sourceRow: 2 },
    ]);
  });
});

describe('statement import identity', () => {
  const transaction = { date: '2026-09-08', description: 'Tesco', amount: 12.5, sourceRow: 1 };

  it('is stable on a re-import, but scope protects two accounts from colliding', () => {
    expect(statementTransactionId('account-a', transaction)).toBe(statementTransactionId('account-a', transaction));
    expect(statementTransactionId('account-a', transaction)).not.toBe(statementTransactionId('account-b', transaction));
  });

  it('gives repeated same-day identical rows without a sourceId distinct deterministic IDs per occurrence', () => {
    expect(statementTransactionId('account-a', transaction, 0)).toBe(statementTransactionId('account-a', transaction));
    const second = statementTransactionId('account-a', transaction, 1);
    expect(second).not.toBe(statementTransactionId('account-a', transaction, 0));
    expect(second).toBe(statementTransactionId('account-a', transaction, 1));
    // Rows with a provider sourceId keep a single ID regardless of occurrence.
    const withSource = { ...transaction, sourceId: 'fit-1' };
    expect(statementTransactionId('account-a', withSource, 1)).toBe(statementTransactionId('account-a', withSource, 0));
  });

  it('detects supported file formats and refuses opaque files', () => {
    expect(detectStatementFormat('history.QFX', '')).toBe('ofx');
    expect(detectStatementFormat('history.txt', '<OFX><STMTTRN>')).toBe('ofx');
    expect(detectStatementFormat('history.csv', '')).toBe('csv');
    expect(detectStatementFormat('history.pdf', '')).toBeUndefined();
  });

  it('does not let the platform date parser reinterpret numeric dates', () => {
    expect(parseStatementDate('31/02/2026')).toEqual({ date: undefined, ambiguous: false });
    expect(parseStatementDate('2026-09-08')).toEqual({ date: '2026-09-08', ambiguous: false });
  });
});

describe('the columns UK banks use', () => {
  const read = (text: string) => parseCsvStatement(text).transactions.map(t => [t.date, t.description, t.amount]);

  it('reads Lloyds, Halifax and Bank of Scotland', () => {
    expect(read('Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance\n14/09/2026,DEB,\'00-00-00,00000000,CORNER SHOP,4.50,,95.50\n15/09/2026,FPI,\'00-00-00,00000000,A FRIEND,,20.00,115.50'))
      .toEqual([['2026-09-14', 'CORNER SHOP', 4.5], ['2026-09-15', 'A FRIEND', -20]]);
  });

  it('reads Nationwide, below its lines about the account', () => {
    expect(read('"Account Name:","Current ****00000"\n"Account Balance:","£95.50"\n\n"Date","Transaction type","Description","Paid out","Paid in","Balance"\n"14 Sep 2026","Visa purchase","CORNER SHOP","£4.50","","£95.50"\n"15 Sep 2026","Bank credit","A FRIEND","","£20.00","£115.50"'))
      .toEqual([['2026-09-14', 'CORNER SHOP', 4.5], ['2026-09-15', 'A FRIEND', -20]]);
  });

  it('reads Starling, naming who was paid rather than the reference', () => {
    expect(read('Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP),Spending Category,Notes\n14/09/2026,Corner Shop,REF 1,CHIP & PIN,-4.50,95.50,GROCERIES,'))
      .toEqual([['2026-09-14', 'Corner Shop', 4.5]]);
  });

  it('reads Revolut: adds the fee, leaves out what did not complete or is not in pounds', () => {
    const parsed = parseCsvStatement([
      'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
      'CARD_PAYMENT,Current,2026-09-13 10:00:00,2026-09-14 09:00:00,Corner Shop,-4.50,0.50,GBP,COMPLETED,95.00',
      'CARD_PAYMENT,Current,2026-09-14 10:00:00,,Cafe,-3.00,0.00,GBP,PENDING,',
      'CARD_PAYMENT,Current,2026-09-14 10:00:00,2026-09-15 09:00:00,Bistro,-12.00,0.00,EUR,COMPLETED,40.00',
    ].join('\n'));
    expect(parsed.transactions.map(t => [t.date, t.description, t.amount])).toEqual([['2026-09-14', 'Corner Shop', 5]]);
    expect(parsed.issues).toHaveLength(2);
  });

  it('reads Barclays, whose only description is a memo', () => {
    expect(read('Number,Date,Account,Amount,Subcategory,Memo\n,14/09/2026,00-00-00 00000000,-4.50,Debit,CORNER SHOP'))
      .toEqual([['2026-09-14', 'CORNER SHOP', 4.5]]);
  });
});

it('reads the signs an OFX file writes as codes', () => {
  const parsed = parseOfxStatement('<OFX><BANKTRANLIST><STMTTRN><DTPOSTED>20260914<TRNAMT>-7.25<NAME>Bread &amp; Butter&apos;s &amp;lt;<FITID>x</STMTTRN></BANKTRANLIST>');
  expect(parsed.transactions[0]!.description).toBe("Bread & Butter's &lt;");
});

describe('pairWithSaved', () => {
  const at = (date: string, amount = 4.5, name = 'Corner Shop') => ({ date, amount, name });
  const pairs = (rows: ReturnType<typeof at>[], saved: ReturnType<typeof at>[]) => [...pairWithSaved(rows, saved)].sort();

  it('pairs a payment the bank words and dates differently', () => {
    expect(pairs([at('2026-09-14', 4.5, 'CARD 0000 CORNER SHOP LONDON')], [at('2026-09-16')])).toEqual([0]);
  });
  it('does not pair another amount, direction, or a date three days off', () => {
    expect(pairs([at('2026-09-14'), at('2026-09-14', 9)], [at('2026-09-14', -4.5), at('2026-09-17'), at('2026-09-14', 9.01)])).toEqual([]);
  });
  it('lets each saved payment answer for one row only, the nearest', () => {
    expect(pairs([at('2026-09-13'), at('2026-09-14')], [at('2026-09-14')])).toEqual([1]);
  });
  it('pairs a run of daily fares the bank dates a day later', () => {
    const days = ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17'];
    expect(pairs(days.map(d => at(d, 1.75)), ['2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18'].map(d => at(d, 1.75)))).toEqual([0, 1, 2, 3]);
  });
});
