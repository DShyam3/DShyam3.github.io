import { describe, expect, it } from 'vitest';
import type { NetWorthHistoryPoint } from '@/lib/finance/net-worth-history';
import { toISODate } from '@/lib/finance/dates';
import { statementTransactionId } from '@/lib/finance/statement-import';
import type { BankAccount, MockTransaction, TrueLayerConnection } from '../../finance-types';
import { priceOf } from '../../utils/calculations';
import { accountTail, bankLink, banksBehind, banksShortOf, compact, datedPoints, dueWords, feedOf, filesBehind, filesByBank, followedAccounts, lastPaymentDay, lastPayments, linkNote, linksByBank, linkSentence, listFeedOf, milestoneLabel, nextFileDay, pounds, rateOf, spacedMilestones, splitWords, stampTyped, typedBalance, upkeepOf, wholeCash } from './accounts-model';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const connection = (id: string, provider_name: string, consent_expires_at: string | null, created_at?: string): TrueLayerConnection => ({
  id, provider_id: id, provider_name, provider_logo_uri: null, consent_expires_at, last_synced_at: null, backfilled_from: null, backfill_complete: true, expires_at: null, created_at,
});
const point = (month: string, netWorth: number): NetWorthHistoryPoint => ({ month, netWorth, assets: netWorth, liabilities: 0, source: 'reconstructed' });

describe('amounts', () => {
  it('rounds to whole pounds, but never makes a small debt nothing', () => {
    expect([1234.56, -85.4, 0, 0.3, -0.3].map(pounds)).toEqual(['£1,235', '−£85', '£0', '£0.30', '−£0.30']);
  });
  it('fits a column', () => expect([0, 0.42, 0.996, 949.6, 999.7, 1000, 1240, 9940, 12_600].map(compact)).toEqual(['£0', '42p', '£1', '£950', '£1k', '£1k', '£1.2k', '£9.9k', '£13k']));
});

describe('what is typed in a card', () => {
  it('asks a card for what is owed and keeps it as money below nought', () => {
    expect(typedBalance('credit', 120.5)).toBe(-120.5);
    expect(typedBalance('credit', typedBalance('credit', -120.5))).toBe(-120.5);
    expect(typedBalance('credit', -20)).toBe(20);
    expect(Object.is(typedBalance('credit', 0), 0)).toBe(true);
    expect(typedBalance('checking', -40)).toBe(-40);
  });
  it('tells a blank from something that is not a rate', () => {
    expect(['', ' ', '4.1', '0', '100', '101', '-1', 'x'].map(rateOf)).toEqual([null, null, 4.1, 0, 100, undefined, undefined, undefined]);
  });
  it('tells a price that is not known from nought', () => {
    expect(['', '£', '0', '1,234.5678', '-1', 'x'].map(priceOf)).toEqual([null, null, 0, 1234.5678, undefined, undefined]);
  });
});

describe('wholeCash', () => {
  const account = (type: BankAccount['type'], balance: number): BankAccount => ({ id: type, name: type, type, issuer: 'Larkfield', balance, annualFee: 0 });
  it('adds up as shown, with cards and overdrafts owed', () => {
    expect(wholeCash([account('checking', 100.5), account('credit', -50.4)])).toEqual({ cash: 101, owed: 50, net: 51 });
    expect(wholeCash([account('checking', -85.5), account('savings', 20), account('credit', -10), account('investment', 900)])).toEqual({ cash: 20, owed: 96, net: -76 });
  });
});

describe('accountTail', () => {
  it('says only what is known', () => {
    const account = { id: 'a', name: 'Saver', type: 'savings', issuer: 'Larkfield', balance: 1, annualFee: 0 } as BankAccount;
    expect(accountTail(account)).toBe('Savings');
    expect(accountTail({ ...account, interestRate: 0, accountNumberLast4: '2041' })).toBe('Savings · 0% · ••2041');
    expect(accountTail({ ...account, type: 'investment', name: 'Workplace pension' })).toBe('Pension');
  });
});

describe('bank links', () => {
  it('tells stopped, ending and working apart', () => {
    const states = ['2026-12-02T09:00:00Z', '2026-12-24T09:00:00Z', '2027-01-06T12:00:00Z', '2027-01-07T12:00:00Z'].map(end => bankLink(connection('c', 'Lark', end), NOW));
    expect(states.map(s => [s.state, s.daysLeft])).toEqual([['stopped', 0], ['soon', 1], ['soon', 14], ['ok', 15]]);
    expect(states.slice(0, 2).map(linkNote)).toEqual(['stopped 2 Dec', 'renew soon']);
    expect(states.slice(0, 2).map(linkSentence)).toEqual(['Stopped sharing on 2 Dec', 'Sharing ends in 1 day']);
  });
  it('counts 90 days from the start where the bank gave no end, and claims nothing without either', () => {
    expect(bankLink(connection('c', 'Lark', null, '2026-09-28T12:00:00Z'), NOW)).toMatchObject({ state: 'soon', daysLeft: 4 });
    expect(bankLink(connection('c', 'Lark', null), NOW)).toMatchObject({ state: 'ok', daysLeft: null });
  });
  it('finds a bank by any of its names and keeps the link that ends first', () => {
    const links = linksByBank([
      connection('later', 'uk-ob-barclays', '2027-03-01T00:00:00Z'), connection('first', 'Barclays Personal', '2026-12-30T00:00:00Z'), connection('none', 'Barclays', null),
    ], NOW);
    expect([...links].map(([key, link]) => [key, link.connectionId])).toEqual([['barclays', 'first']]);
  });
});

describe('feedOf', () => {
  const account = (id: string): BankAccount => ({ id, name: 'Everyday', type: 'checking', issuer: 'Lark', balance: 1, annualFee: 0 });
  const link = (end: string) => bankLink(connection('c', 'Lark', end), NOW);
  it('says who keeps an account up to date', () => {
    const [ok, soon, stopped] = ['2027-03-01T00:00:00Z', '2026-12-30T00:00:00Z', '2026-12-01T00:00:00Z'].map(link);
    expect([ok, soon, stopped, undefined].map(l => feedOf(account('tl_1'), l))).toEqual(['linked', 'linked', 'stopped', 'stopped']);
    expect(feedOf(account('a_1'), ok)).toBe('hand');
    expect(feedOf(account('a_1'), ok, true)).toBe('payments');
  });
  it('tells an account fed from a file apart from one kept by hand', () => {
    const [file, hand] = ['2026-12-20', undefined].map(fileOn => ({ on: '2026-12-20', fileOn }));
    expect([file, hand, undefined].map(last => feedOf(account('a_1'), undefined, false, last))).toEqual(['file', 'hand', 'hand']);
    // A bank that stopped is still worth saying, and so is a balance that follows payments.
    expect(feedOf(account('tl_1'), undefined, false, file)).toBe('stopped');
    expect(feedOf(account('a_1'), undefined, true, file)).toBe('payments');
  });
  it('collapses list row badges to Linked, By hand, or Not updating', () => {
    expect((['linked', 'payments', 'file', 'hand', 'stopped'] as const).map(listFeedOf)).toEqual([
      'linked', 'linked', 'hand', 'hand', 'stopped',
    ]);
  });
});

describe('banksShortOf', () => {
  const account = (id: string, issuer: string, type = 'checking') => ({ id, name: id, issuer, type, balance: 0 }) as BankAccount;
  const synced = (bank: string, at: string, end = '2027-03-01T00:00:00Z') => ({ ...connection(bank, bank, end), last_synced_at: at });
  const short = (connections: ReturnType<typeof synced>[], accounts: BankAccount[], files: Record<string, string> = {}) =>
    banksShortOf('2026-12', connections, accounts, new Map(Object.entries(files).map(([id, on]) => [id, { on, fileOn: on }])));
  it('counts a linked bank from its last sync, not from the day sharing ended', () => {
    const lark = [account('tl_1', 'Lark')];
    expect(short([synced('Lark', '2026-12-05T05:00:00Z', '2027-01-03T00:00:00Z')], lark)).toEqual([{ name: 'Lark', on: '2026-12-05' }]);
    expect(short([synced('Lark', '2026-12-31T05:00:00Z')], lark)).toHaveLength(1);
    expect(short([synced('Lark', '2027-01-01T05:00:00Z')], lark)).toEqual([]);
    // Linked twice, the newer sync has the month. One that keeps no account here has nothing to miss.
    expect(short([synced('Lark', '2027-01-02T05:00:00Z'), synced('Lark', '2026-12-05T05:00:00Z')], lark)).toEqual([]);
    expect(short([synced('Wren', '2026-12-05T05:00:00Z')], lark)).toEqual([]);
  });
  it('lets a file end a week early, and passes over savings, a linked bank and one out of use', () => {
    const wren = [account('a', 'Wren')];
    expect([short([], wren, { a: '2026-12-24' }), short([], wren, { a: '2026-12-25' }), short([], wren, { a: '2026-11-28' }), short([], wren, { a: '2026-10-31' })].map(found => found.map(bank => bank.on))).toEqual([['2026-12-24'], [], ['2026-11-28'], []]);
    expect(short([], [account('a', 'Wren', 'savings')], { a: '2026-12-01' })).toEqual([]);
    expect(short([synced('Wren', '2027-01-02T05:00:00Z')], [...wren, account('tl_1', 'Wren')], { a: '2026-12-01' })).toEqual([]);
  });
});

describe('filesBehind', () => {
  const account = (id: string, issuer: string, more: Partial<BankAccount> = {}) => ({ id, name: id, issuer, type: 'checking', balance: 0, ...more }) as BankAccount;
  const last = (on: string, fromFile = true) => ({ on, fileOn: fromFile ? on : undefined });
  it('names a bank once, by its newest file, and leaves out linked, closed and recent ones', () => {
    const accounts = [account('a', 'Monzo'), account('b', 'Monzo'), account('tl_c', 'HSBC'), account('d', 'Starling', { closedOn: '2026-11-30' }), account('e', 'Example Bank')];
    const days = new Map([['a', last('2026-11-20')], ['b', last('2026-12-01')], ['tl_c', last('2026-10-01')], ['d', last('2026-10-01')], ['e', last('2026-12-15')]]);
    expect(filesBehind(accounts, days, '2026-12-23')).toEqual([{ name: 'Monzo', on: '2026-12-01' }]);
    expect(filesBehind(accounts, days, '2026-12-15')).toEqual([]);
    // A bank that is linked as well is up to date.
    expect(filesBehind([...accounts, account('tl_f', 'Monzo')], days, '2026-12-23')).toEqual([]);
  });
});

describe('lastPayments', () => {
  const TODAY = '2026-12-23';
  const fileId = statementTransactionId('a', { date: '2026-12-20', amount: 4.5, description: 'Example Cafe', sourceRow: 1 });
  const paid = (date: string, over: Partial<MockTransaction> = {}): MockTransaction =>
    ({ id: 'manual-1', name: 'Example Shop', category: '', amount: 4.5, date, isReviewed: true, bankAccountId: 'a', ...over });
  const lastOf = (...rows: MockTransaction[]) => lastPayments(rows, TODAY).get('a');

  it('takes the newest day in any order, money in or out', () => {
    expect(lastOf(paid('2026-12-01'), paid('2026-12-19', { amount: -900 }), paid('2026-11-30'))).toEqual({ on: '2026-12-19' });
  });
  it('counts today and leaves out what is dated ahead', () => {
    expect(lastOf(paid('2026-12-02'), paid(TODAY), paid('2026-12-24'))?.on).toBe(TODAY);
    expect(lastOf(paid('2027-01-05'))).toBeUndefined();
  });
  it('has nothing for an account with no payments, or a payment with no account', () => {
    expect(lastPayments([], TODAY).size).toBe(0);
    expect(lastPayments([paid('2026-12-01', { bankAccountId: undefined })], TODAY).size).toBe(0);
  });
  it('files a payment under the account it was moved to, as the rest of Finance does', () => {
    const last = lastPayments([paid('2026-12-01', { bankAccountId: 'b', accountId: 'a' }), paid('2026-12-02', { bankAccountId: undefined, accountId: 'c' })], TODAY);
    expect([...last.keys()]).toEqual(['b', 'c']);
  });
  it('knows a file by the id the import gives, whatever became of its tag', () => {
    expect(lastOf(paid('2026-12-20', { id: fileId, tags: undefined }), paid('2026-12-01'))?.fileOn).toBe('2026-12-20');
    expect(lastOf(paid('2026-12-01', { id: fileId }), paid('2026-12-20', { tags: ['statement-import'] }))?.fileOn).toBe('2026-12-01');
  });
  it('says a file when one of the last day came from one, in either order', () => {
    const rows = [paid('2026-12-20', { id: fileId }), paid('2026-12-20')];
    expect([lastOf(...rows), lastOf(...rows.reverse())].map(last => last?.fileOn)).toEqual(['2026-12-20', '2026-12-20']);
  });
  it('gives the year only when the day alone could mean another one', () => {
    const shown = (on: string, today: string) => lastPaymentDay({ on }, today);
    expect([shown('2026-12-20', TODAY), shown('2026-12-31', '2027-01-02'), shown('2025-12-20', TODAY), shown('2026-01-03', '2027-01-02')])
      .toEqual(['20 Dec', '31 Dec', '20 Dec 2025', '3 Jan 2026']);
  });
});

describe('upkeepOf', () => {
  const account = (over: Partial<BankAccount> = {}): BankAccount => ({ id: 'a', name: 'Everyday', type: 'checking', issuer: 'Lark', balance: 10, annualFee: 0, ...over });
  const file = (fileOn: string) => ({ on: fileOn, fileOn });
  const ofFile = (fileOn: string, today: string, over: Partial<BankAccount> = {}, bankFileOn = fileOn) =>
    upkeepOf({ account: account(over), shares: 0 }, 'file', file(fileOn), new Map([['lark', bankFileOn]]), today);

  it('asks for a file about a month after the newest payment in the last one', () => {
    expect(['2026-03-10', '2026-03-31', '2026-12-15'].map(nextFileDay)).toEqual(['2026-04-12', '2026-05-03', '2027-01-17']);
    expect(ofFile('2026-03-31', '2026-05-02')).toEqual({ feed: 'file', nextFile: '2026-05-03' });
    expect(ofFile('2026-03-31', '2026-05-03')).toEqual({ feed: 'file', due: 'file' });
  });
  it('leaves an empty account alone once its bank has newer files, but not one with money in it', () => {
    expect(ofFile('2026-01-15', '2026-05-10', { balance: 0 }, '2026-03-20')).toEqual({ feed: 'file' });
    expect(ofFile('2026-01-15', '2026-05-10', { balance: 5 }, '2026-03-20').due).toBe('file');
    expect(ofFile('2026-03-12', '2026-05-10', { balance: 0 }, '2026-03-20').due).toBe('file');
    expect(ofFile('2026-01-15', '2026-05-10', { balance: 0, type: 'credit' }, '2026-03-20').due).toBe('file');
  });
  it('waits for the next file of the bank for savings, which can be weeks without a payment', () => {
    expect(ofFile('2026-03-10', '2026-04-20', { type: 'savings' }, '2026-03-31')).toEqual({ feed: 'file', nextFile: '2026-05-03' });
    expect(ofFile('2026-03-10', '2026-04-20', {}, '2026-03-31').due).toBe('file');
  });
  it('asks for a balance typed over a month ago or on no known day, never for a card or for shares', () => {
    const byHand = (over: Partial<BankAccount>, shares: number | null = 0) => upkeepOf({ account: account(over), shares }, 'hand', undefined, new Map(), '2027-01-02').due;
    expect([byHand({}), byHand({ balanceTypedOn: '2026-12-01' }), byHand({ balanceTypedOn: '2026-12-02' })]).toEqual(['balance', 'balance', undefined]);
    expect([byHand({ type: 'credit' }), byHand({ type: 'investment' }, 50), byHand({ type: 'investment' }, null)]).toEqual([undefined, undefined, undefined]);
  });
  it('asks nothing of an account that keeps itself', () => {
    for (const feed of ['linked', 'payments', 'stopped'] as const) expect(upkeepOf({ account: account(), shares: 0 }, feed, file('2026-01-01'), new Map(), '2027-01-02')).toEqual({ feed });
  });
  it('remembers how far the files go when a payment is typed after them', () => {
    const id = statementTransactionId('a', { date: '2026-03-20', amount: 4.5, description: 'Example Cafe', sourceRow: 1 });
    const row = (rowId: string, date: string): MockTransaction => ({ id: rowId, name: 'Example Shop', category: '', amount: 4.5, date, isReviewed: true, bankAccountId: 'a' });
    for (const rows of [[row(id, '2026-03-20'), row('manual', '2026-04-05')], [row('manual', '2026-04-05'), row(id, '2026-03-20')]]) {
      const last = lastPayments(rows, '2027-01-02');
      expect(last.get('a')).toEqual({ on: '2026-04-05', fileOn: '2026-03-20' });
      expect(feedOf(account(), undefined, false, last.get('a'))).toBe('file');
      expect([...filesByBank([account(), account({ id: 'b' })], last)]).toEqual([['lark', '2026-03-20']]);
      expect(filesByBank([account({ closedOn: '2026-12-01' })], last).size).toBe(0);
    }
  });
  it('counts what is due in words', () => {
    expect([dueWords('file'), dueWords('file', 2), dueWords('balance', 3)]).toEqual(['File to add', '2 files to add', '3 balances to update']);
  });
});

describe('net worth words', () => {
  it('dates each month at its last day and the running one today', () => {
    expect(datedPoints([point('2026-02', 1), point('2026-12', 2)], '2026-12-23').map(p => p.capturedOn)).toEqual(['2026-02-28', '2026-12-23']);
  });
  it('says where a change came from, either way', () => {
    expect(splitWords({ saved: 5200, rest: 4400 }, true)).toBe('£5,200 saved, £4,400 from markets and debt');
    expect(splitWords({ saved: -200, rest: -300 }, true)).toBe('£200 more spent than came in, £300 lost to markets and debt');
  });
  it('names no cause when the start was worked back, and nothing when nothing is left over', () => {
    expect(splitWords({ saved: 3000, rest: -5000 }, false)).toBe('£3,000 saved, −£5,000 other changes');
    expect(splitWords({ saved: 3000, rest: 0.02 }, false)).toBe('£3,000 saved');
  });
  it('keeps milestones far enough apart to read', () => {
    const series = Array.from({ length: 10 }, (_, i) => point(`2026-${String(i + 1).padStart(2, '0')}`, i));
    const at = (month: string, netWorth = Number(month.slice(5)) - 1) => ({ month, kind: 'new_level' as const, level: 10_000, netWorth });
    const kept = (...milestones: ReturnType<typeof at>[]) => spacedMilestones(milestones, series).map(m => m.month);
    expect(kept(at('2026-01'), at('2026-05'), at('2026-07'), at('2026-08'), at('2020-01'))).toEqual(['2026-08', '2026-05', '2026-01']);
    // Level with each other, words side by side need more room, and words that face need nearly all of it.
    expect(kept(at('2026-06', 9), at('2026-10', 9))).toEqual(['2026-10']);
    expect(kept(at('2026-02', 9), at('2026-10', 9))).toEqual(['2026-10']);
    expect(kept(at('2026-01', 9), at('2026-10', 9))).toEqual(['2026-10', '2026-01']);
  });
  it('names a milestone in a few words', () => {
    expect(milestoneLabel({ month: '2026-03', kind: 'new_level', level: -10_000, netWorth: 0 })).toBe('−£10k Mar 2026');
    expect(milestoneLabel({ month: '2026-03', kind: 'crossed_zero', level: 0, netWorth: 0 })).toBe('Above £0 Mar 2026');
    expect(milestoneLabel({ month: '2026-03', kind: 'largest_rise', level: 4210, netWorth: 0 })).toBe('+£4.2k Mar 2026');
  });
});

describe('a balance typed by hand', () => {
  const account = { type: 'savings' as BankAccount['type'], balance: 250 };
  const today = toISODate(new Date());
  it('is remembered with its day, 0 included', () => {
    expect(stampTyped(account, undefined)).toEqual({ ...account, balanceTyped: 250, balanceTypedOn: today });
    expect(stampTyped({ ...account, balance: 0 }, 'a_1', 250)).toMatchObject({ balanceTyped: 0, balanceTypedOn: today });
    expect(stampTyped(account, 'a_1')).toMatchObject({ balanceTyped: 250 });
  });
  it('is not restamped by a form that left the balance alone, nor kept for cards or linked accounts', () => {
    expect(stampTyped(account, 'a_1', 250)).toBe(account);
    expect(stampTyped(account, 'tl_acc_1')).toBe(account);
    expect(stampTyped({ ...account, type: 'credit' }, 'a_1')).not.toHaveProperty('balanceTypedOn');
  });
});

describe('followedAccounts', () => {
  const account = (patch: Partial<BankAccount>): BankAccount => ({ id: 'a_1', name: 'Boosted Saver', type: 'savings', issuer: 'Larkfield', balance: 1, annualFee: 0, balanceTyped: 1, balanceTypedOn: '2026-12-10', ...patch });
  const linked = account({ id: 'tl_acc_1', name: 'Everyday', type: 'checking', issuer: 'larkfield' });
  const paid = (patch: Partial<MockTransaction> = {}): MockTransaction => ({ id: 't', name: 'To Boosted account', category: '', amount: 5, date: '2026-12-11', isReviewed: false, bankAccountId: 'tl_acc_1', ...patch });
  const follows = (patch: Partial<BankAccount>, tx = paid()) => followedAccounts([account(patch), linked], [tx]).size === 1;
  it('needs the right name at the same named bank, from a linked account', () => {
    expect(follows({})).toBe(true);
    expect(follows({}, paid({ name: 'From Boosted account' }))).toBe(true);
    expect(follows({ issuer: 'Otherbank' })).toBe(false);
    expect(follows({ name: 'Rainy day' })).toBe(false);
    expect(follows({}, paid({ date: '2026-12-01' }))).toBe(true);
    expect(followedAccounts([account({ issuer: '' }), { ...linked, issuer: '' }], [paid()]).size).toBe(0);
    expect(follows({}, paid({ bankAccountId: 'a_2' }))).toBe(false);
  });
  it('is only for an open hand-kept savings account with a typed balance', () => {
    expect(follows({ id: 'tl_acc_2' })).toBe(false);
    expect(follows({ closedOn: '2026-12-20' })).toBe(false);
    expect(follows({ type: 'checking' })).toBe(false);
    expect(follows({ balanceTyped: null, balanceTypedOn: null })).toBe(false);
  });
});

describe('banksBehind', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const link = (provider_name: string, last_synced_at: string | null, more = {}) =>
    ({ id: provider_name, provider_name, last_synced_at, consent_expires_at: '2027-02-01T00:00:00Z', created_at: '2026-11-01T00:00:00Z', ...more }) as TrueLayerConnection;
  const at = (issuer: string, more = {}) => ({ id: `tl_${issuer}`, issuer, name: issuer, type: 'checking', balance: 0, ...more }) as BankAccount;

  it('waits for two missed nights, and says when sharing ended', () => {
    const accounts = ['Acorn', 'Birch', 'Cedar', 'Dogwood', 'Elm'].map(name => at(name));
    expect(banksBehind([
      link('Acorn', '2026-12-09T05:00:00Z'),
      link('Birch', '2026-12-08T05:00:00Z'),
      link('Cedar', '2026-12-10T05:00:00Z', { consent_expires_at: '2026-12-10T06:00:00Z' }),
      link('Dogwood', null),
      link('Elm', null, { backfilled_from: '2026-12-10T11:59:00Z' }),
      link('Birch', '2026-12-01T05:00:00Z'),
    ], accounts, now)).toEqual([
      { name: 'Birch', why: 'late', since: '2026-12-08T05:00:00Z' },
      { name: 'Cedar', why: 'stopped', since: '2026-12-10T06:00:00Z' },
      { name: 'Dogwood', why: 'late', since: '2026-11-01T00:00:00Z' },
    ]);
  });

  it('says nothing of a bank with no open account here that it keeps up to date', () => {
    const old = link('Acorn', '2026-11-01T00:00:00Z');
    expect(banksBehind([old], [at('Acorn', { closedOn: '2026-10-01' }), at('Acorn', { id: 'typed' }), at('Birch')], now)).toEqual([]);
  });
});
