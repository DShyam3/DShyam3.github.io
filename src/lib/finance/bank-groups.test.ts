import { describe, expect, it } from 'vitest';
import { bankOf, groupByBank } from './bank-groups';
import type { BankAccount, InvestmentHolding } from './types';

const account = (id: string, issuer: string, type: BankAccount['type'], balance: number, name = id): BankAccount =>
  ({ id, issuer, type, balance, name, annualFee: 0 });
const holding = (accountId: string | undefined, shares: number, currentPrice: number, currentPriceKnown = true) =>
  ({ id: `h-${accountId}-${shares}`, accountId, name: 'Fund', shares, avgPrice: 1, currentPrice, currentPriceKnown, category: 'ETF' }) as InvestmentHolding;

describe('bankOf', () => {
  it('reads one bank from its different names', () => {
    for (const name of ['Barclays', ' BARCLAYS PERSONAL', 'uk-ob-barclays']) expect(bankOf(name)).toEqual({ key: 'barclays', name: 'Barclays' });
  });
  it('keeps a bank it does not know under its own name, whatever the case or spacing', () => {
    expect(bankOf('Larkfield  Bank').key).toBe(bankOf('larkfield bank').key);
    expect(bankOf('uk-ob-larkfield')).toEqual({ key: 'larkfield', name: 'Larkfield' });
    expect(bankOf('First Lark')).not.toEqual(bankOf('Second Lark'));
  });
});

describe('groupByBank', () => {
  it('keeps what is owed beside what is held, never taken from it', () => {
    const [bank] = groupByBank([
      account('card', 'Larkfield', 'credit', -420.1),
      account('main', 'Larkfield', 'checking', 2480.2),
      account('spare', 'larkfield', 'checking', -85.2),
      account('saver', 'Larkfield', 'savings', 6000),
    ], []);
    expect(bank).toMatchObject({ name: 'Larkfield', held: 8480.2, owed: 505.3 });
    expect(bank!.accounts.map(a => a.account.id)).toEqual(['main', 'spare', 'saver', 'card']);
  });

  it('counts shares with the account they are in, and one with no known price as nothing', () => {
    const [bank] = groupByBank([account('isa', 'Fernway', 'investment', 50)], [
      holding('isa', 10, 12.5), holding('isa', 3, 99, false), holding('other', 1, 1000), holding(undefined, 1, 1000),
    ]);
    expect(bank).toMatchObject({ held: 175, owed: 0 });
    expect(bank!.accounts[0]).toMatchObject({ held: 175, shares: 125, owed: 0 });
  });

  it('puts the bank holding the most first, then the one owed the most', () => {
    const banks = groupByBank([
      account('a', 'Ash', 'credit', -10), account('b', 'Beech', 'checking', 5), account('c', 'Cedar', 'credit', -900), account('d', 'Dogwood', 'savings', 70),
    ], []);
    expect(banks.map(b => b.name)).toEqual(['Dogwood', 'Beech', 'Cedar', 'Ash']);
  });

  it('stands an account with no bank under its own name', () => {
    const banks = groupByBank([account('x', '', 'savings', 5, 'Jam jar'), account('y', ' ', 'savings', 4, 'Shoe box')], []);
    expect(banks.map(b => b.name)).toEqual(['Jam jar', 'Shoe box']);
  });

  it('has nothing to show for no accounts', () => expect(groupByBank([], [])).toEqual([]));
});
