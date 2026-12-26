import { describe, expect, it } from 'vitest';
import type { BankAccount } from '@/features/finance/finance-types';
import { ageWords, cardLimits, creditHealth } from './credit-health';
import type { CreditScores } from './types';

const TODAY = '2026-12-20';
const account = (id: string, type: BankAccount['type'], balance: number, extra: Partial<BankAccount> = {}): BankAccount =>
  ({ id, name: id, type, issuer: 'Larkfield', balance, annualFee: 0, ...extra });
const card = (id: string, owed: number, limit: number | null = 1000, extra: Partial<BankAccount> = {}) =>
  account(id, 'credit', -owed, { creditLimit: limit, ...extra });
const NONE: CreditScores = { experian: [], transunion: [], equifax: [] };
const entry = (score: number, date = '2026-12-01', id = `${date}-${score}`) => ({ id, date, score });
const run = (accounts: BankAccount[], scores: Partial<CreditScores> = {}, firstPayment: [string, string][] = []) =>
  creditHealth({ accounts, firstPayment: new Map(firstPayment), scores: { ...NONE, ...scores }, today: TODAY });
const signs = (...args: Parameters<typeof run>) => run(...args).signs.map(s => `${s.tone}: ${s.text}`);

describe('limit used', () => {
  it('needs no payment at exactly 30%', () => {
    const health = run([card('a', 300)]);
    expect([health.toGoal, health.left]).toEqual([0, 700]);
    expect(health.signs[0]).toMatchObject({ tone: 'good', text: 'Using 30% of your limits, under the 30% lenders like' });
  });
  it('judges just over 30% on the raw ratio, rounded up to a pound', () => {
    const health = run([card('a', 304)]);
    expect([health.use!.percent, health.toGoal]).toEqual([30, 4]);
    expect(run([card('a', 300.01)]).toGoal).toBe(1);
    expect(signs([card('a', 1400, 4000)])).toContain('watch: Using 35% of your limits. Pay off £200 to get to 30%');
  });
  it('counts a card in credit as owing nothing', () => {
    expect(run([card('a', -50)]).use).toMatchObject({ owed: 0, percent: 0 });
  });
  it('never leaves less than nothing on a card over its limit', () => {
    const health = run([card('a', 1200)]);
    expect([health.left, health.toGoal, health.fullest!.percent, health.fullest!.nearLimit]).toEqual([0, 900, 120, true]);
  });
  it('knows nothing with no cards or no limits', () => {
    expect(run([account('c', 'checking', 5)])).toMatchObject({ use: null, fullest: null, toGoal: 0, left: 0, missing: [] });
    const health = run([card('b', 5, null), card('a', 5, 0), card('c', 5, NaN)]);
    expect([health.use, health.missing.map(a => a.id)]).toEqual([null, ['a', 'b', 'c']]);
  });
  it('leaves a card with no limit, and a closed one, out of the total', () => {
    const health = run([card('a', 100), card('b', 500, null), card('z', 900, 1000, { closedOn: '2026-01-01' })]);
    expect(health.use).toMatchObject({ owed: 100, limit: 1000 });
    expect(health.missing.map(a => a.id)).toEqual(['b']);
  });
  it('gives Today the same sums', () => {
    const accounts = [card('a', 250.4), card('b', 100, 2000), card('c', 5, null), account('d', 'checking', 900)];
    const { use, missing, left } = run(accounts);
    expect(cardLimits(accounts)).toEqual({ use, missing, left });
    expect([use!.owed, use!.limit, left, missing.length]).toEqual([350.4, 3000, 2649.6, 1]);
  });
});

describe('card and overdraft signs', () => {
  it('calls 90% full bad, and over 90% in all bad too', () => {
    expect(signs([card('a', 900), card('b', 0, 9000)]).slice(0, 2)).toEqual(['bad: a is 90% full', 'good: Using 9% of your limits, under the 30% lenders like']);
    expect(run([card('a', 900)]).signs[0]).toMatchObject({ key: 'use', tone: 'bad' });
    expect(run([card('a', 899)]).signs[0]!.tone).toBe('watch');
  });
  it('names a card over 30% only while the total is not, two at most, fullest first', () => {
    const accounts = [card('a', 400), card('b', 620), card('c', 500), card('d', 0, 10_000)];
    expect(signs(accounts).filter(s => s.includes('alone'))).toEqual(['watch: b alone is 62% full', 'watch: c alone is 50% full']);
    expect(signs([card('a', 300), card('d', 0, 10_000)]).filter(s => s.includes('alone'))).toEqual([]);
    expect(signs([card('a', 620)]).filter(s => s.includes('alone'))).toEqual([]);
  });
  it('says which current account is below nought', () => {
    expect(signs([account('Everyday', 'checking', -1), account('Spare', 'checking', 0), account('Saver', 'savings', -1)]))
      .toContain('watch: Everyday is overdrawn');
    expect(run([account('Spare', 'checking', 0)]).signs.filter(s => s.key.startsWith('overdrawn'))).toEqual([]);
  });
});

describe('age and new accounts', () => {
  const opened = (id: string, openedOn: string) => account(id, 'checking', 0, { openedOn });
  it('averages whole months and names the oldest', () => {
    const health = run([opened('a', '2020-12-20'), card('b', 0, 1000, { openedOn: '2024-12-21' })]);
    expect(health.age).toEqual({ months: 47, oldest: { id: 'a', name: 'a', months: 72 }, counted: 2, atLeast: false });
    expect([ageWords(47), ageWords(72), ageWords(5)]).toEqual(['3y 11m', '6y', '5m']);
  });
  it('falls back to the first payment, and ignores dates after today', () => {
    const health = run([opened('a', '2027-01-01'), account('b', 'credit', 0), account('s', 'savings', 0, { openedOn: '2000-01-01' })], {}, [['a', '2025-12-20'], ['b', '2027-02-01']]);
    expect(health.age).toMatchObject({ months: 12, counted: 1, atLeast: true });
    expect(run([opened('a', '2027-01-01')]).age).toBeNull();
  });
  it('calls five years good, under two young, and says nothing between', () => {
    expect(signs([opened('a', '2021-12-20')])).toContain('good: Accounts are 5 years old on average');
    expect(signs([opened('a', '2025-09-20')])).toContain('watch: Accounts are young, 1y 3m on average');
    expect(run([opened('a', '2024-12-20')]).signs.map(s => s.key)).not.toContain('age');
    expect(run([account('a', 'checking', 0)], {}, [['a', '2026-01-01']]).signs.map(s => s.key)).not.toContain('age');
  });
  it('watches two new accounts, praises none only when every date is known', () => {
    expect(signs([opened('a', '2026-01-01'), opened('b', '2025-12-21')])).toContain('watch: 2 accounts opened in the last year');
    expect(run([opened('a', '2026-01-01')]).signs.map(s => s.key)).not.toContain('new');
    expect(signs([opened('a', '2025-12-20')])).toContain('good: No new accounts in the last year');
    expect(run([opened('a', '2020-01-01'), account('b', 'checking', 0)]).signs.map(s => s.key)).not.toContain('new');
  });
});

describe('estimate and score signs', () => {
  it('is null with no scores', () => expect(run([]).estimate).toBeNull());
  it('reads one bureau by its band', () => {
    expect(run([], { experian: [entry(700)] }).estimate).toEqual({ word: 'Weak', bureaus: ['Experian'], date: '2026-12-01' });
    expect(run([], { experian: [entry(900)] }).estimate!.word).toBe('Fair');
    expect(run([], { experian: [entry(1100)] }).estimate!.word).toBe('Strong');
    expect(run([], { experian: [entry(2000)] }).estimate!.word).toBe('Very strong');
  });
  it('averages three bureaus and dates it by the oldest of the newest', () => {
    const health = run([], {
      experian: [entry(100, '2025-01-01'), entry(1200, '2026-11-01')], transunion: [entry(610, '2026-10-05')], equifax: [entry(560, '2026-12-01')],
    });
    expect(health.estimate).toEqual({ word: 'Strong', bureaus: ['Experian', 'TransUnion', 'Equifax'], date: '2026-10-05' });
  });
  it('takes the later one of two on a day', () => {
    expect(run([], { experian: [entry(100), entry(1200)] }).estimate!.word).toBe('Very strong');
  });
  it('speaks of a move of ten or a new band only', () => {
    const moved = (from: number, to: number) => signs([], { experian: [entry(from, '2026-11-01'), entry(to)] });
    expect(moved(900, 909)).toEqual([]);
    expect(moved(900, 916)).toEqual(['good: Experian up 16']);
    expect(moved(875, 850)).toEqual(['watch: Experian down 25, now Fair']);
    expect(moved(860, 861)).toEqual(['good: Experian up 1, now Good']);
  });
  it('orders bad, then watch, then good', () => {
    const health = run([card('a', 950), account('c', 'checking', -5)], { experian: [entry(900, '2026-11-01'), entry(950)] });
    expect(health.signs.map(s => s.tone)).toEqual(['bad', 'bad', 'watch', 'good']);
  });
});
