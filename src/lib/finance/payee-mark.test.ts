import { describe, expect, it } from 'vitest';
import { resolveMerchant } from './merchant';
import { brandOf } from './merchant-category';
import { bankMark, payeeMark, paymentBanks, logoKey } from './payee-mark';

const brandSlug = (raw: string) => {
  const mark = payeeMark(raw);
  return mark.kind === 'brand' ? mark.slug : null;
};

describe('payeeMark', () => {
  it.each([
    ['LIDL GB WOOLSTON LIDL GB WOOLS GB', 'lidl'],
    ['(Refund) - AMZNMktplace amazon.co.uk', 'amazon'],
    ['Apple / iTunes', 'apple'],
    ['APPLE.COM/UK LONDON', 'apple'],
    ['O2 - D1234567', 'o2'],
    ['STEAM PURCHASE SEATTLE DE', 'steam'],
    ['BOLT.EUO2512191403 Tallinn EE', 'bolt'],
  ])('gives %s the logo of its brand', (raw, slug) => {
    expect(brandSlug(raw)).toBe(slug);
  });

  it.each(['THREE GREYHOUNDS LONDON GB', 'Leon Smith', 'The Lime Leaf', 'Forest Road Cafe', 'Hilton Park Services', 'David Lloyd', 'Nisa Khan', 'OVO ARENA WEMBLEY', 'O2 VICTORIA WAREHOUSE MANCHESTER GB', 'Apple Tree Cafe'])(
    'does not lend %s a logo it only shares a word with',
    raw => expect(brandSlug(raw)).toBeNull(),
  );

  it.each([
    ['Round up', 'savings'],
    ['Round-up to Round-up', 'savings'],
    ['From Savings -', 'savings'],
    ['To Chase Saver', 'savings'],
    ["To Sam's Account", 'transfer'],
    ['123456 12345678 INTERNET TRANSFER', 'transfer'],
    ['Interest earned', 'interest'],
    ['Cash withdrawal, Budgens, STEVENAGE', 'cash'],
    ['PAYMENT RECEIVED - THANK YOU', 'card'],
    ['Direct Debit Payment Received', 'card'],
  ])('signs %s as %s', (raw, kind) => {
    expect(payeeMark(raw).kind).toBe(kind);
  });

  it('signs a confirmed move of own money as a transfer, but keeps a bank’s logo', () => {
    expect(payeeMark('SAM SMITH', true).kind).toBe('transfer');
    expect(payeeMark('AMERICAN EXPRESS', true).kind).toBe('brand');
  });

  it('takes initials from the name, not the bank’s wording', () => {
    expect(payeeMark('To Jane Doe - Bills')).toMatchObject({ kind: 'initials', initials: 'JD' });
    expect(payeeMark('Payment from Jane Doe')).toMatchObject({ initials: 'JD' });
    expect(payeeMark('')).toMatchObject({ initials: '?' });
  });
});

describe('logo-only brands', () => {
  it('give a logo without joining separate products into one merchant', () => {
    expect(brandSlug('OPENAI *CHATGPT SUBSCR')).toBe('openai');
    expect(brandSlug('OPENAI API')).toBe('openai');
    expect(resolveMerchant('OPENAI *CHATGPT SUBSCR').slug).not.toBe(resolveMerchant('OPENAI API').slug);
  });
});

describe('bank spellings that hide a brand', () => {
  const slugs = (...names: string[]) => names.map(name => { const mark = payeeMark(name); return mark.kind === 'brand' ? mark.slug : mark.kind; });
  it('finds a brand with accents, or with them spelt out and cut short', () => {
    expect(new Set(slugs('Stadtsparkasse München', 'STADTSPARKASSE MUENCHE SPARK.STR. DE'))).toEqual(new Set(['stadtsparkasse-munchen']));
    expect(slugs('Caffè Nero', 'Kölner Verkehrs-Betriebe', 'Koelner Verkehrs-Betri, Koeln')).toEqual(['caffe-nero', 'kolner-verkehrs-betriebe', 'kolner-verkehrs-betriebe']);
  });
  it('finds a brand with a number run into it', () => {
    expect(slugs('SUBWAY12345 EXAMPLETOWN GB', 'Subway12345-0, Subway.Com/EN', 'PAYPAL *PAPAJOHNSG01234567890', 'PAYPAL *HOTTER SHO01234567890', '123456789KEYSIGHT'))
      .toEqual(['subway', 'subway', 'papa-johns', 'hotter', 'keysight']);
    expect(slugs("INT'L 0012345678 APPLE.COM/BILL EXAMPLE", 'Payward Services L0a1b2c3d4PL', '7-Eleven')).toEqual(['apple', 'kraken', 'eleven']);
  });
  it('keeps people and shops that only share the word as initials', () => {
    expect(slugs('PAYPAL *JANEDOE01234567890', 'Trip to Exampletown', 'Eleven Example Street', 'Leonidas Example', 'Suri A', 'Timpson J', 'Nordström A', 'The Ivy House Exampletown', 'Kokoro Yoga', 'Trip'))
      .toEqual(Array(10).fill('initials'));
  });
  it('changes the picture only, so a lunch is still no subscription', () => {
    for (const name of ['SUBWAY12345 EXAMPLETOWN', 'Gatwick Airport Parking', 'Payward Services L0a1b2c3d4PL']) {
      expect(payeeMark(name).kind).toBe('brand');
      expect(brandOf(name)).toBeNull();
    }
  });
});

describe('paymentBanks', () => {
  const accounts = [
    { id: 'c', name: 'Everyday', issuer: 'Chase' },
    { id: 'h', name: 'Current', issuer: 'HSBC' },
    { id: 'r', name: 'Revolut' },
    { id: 's', name: 'Savings' },
  ];
  const row = (id: string, name: string, bankAccountId: string) => ({ id, name, bankAccountId });
  const rows = [
    row('out', 'To Sam Smith', 'c'), row('in', 'SAM SMITH', 'h'),
    row('sent', 'From Sam Smith - Sent from Revolut', 'c'),
    row('round', 'Round up', 'c'), row('lost', 'Round up', 'gone'),
    row('saved', 'From Savings', 'c'), row('pot', 'Interest earned', 's'),
  ];
  const bankOf = paymentBanks(rows, accounts, [{ outflowTransactionId: 'out', inflowTransactionId: 'in' }]);

  it.each([
    ['the other end of a paired move', 0, 'HSBC'],
    ['the other end, seen from the receiving account', 1, 'Chase'],
    ['a bank the row names', 2, 'Revolut'],
    ['the bank the row is on', 3, 'Chase'],
    ['nothing for an unknown account', 4, undefined],
    ['the row’s bank, not an account that is merely called Savings', 5, 'Chase'],
    ['nothing for an account with no bank', 6, undefined],
  ])('answers with %s', (_, index, bank) => {
    expect(bankOf(rows[index]!)).toBe(bank);
  });
});

describe('bankMark', () => {
  it.each([['LLOYDS', 'lloyds'], ['SANTANDER-PERSONAL', 'santander'], ['AMEX', 'american-express'], ['Trading 212', 'trading212'], ['Chase', 'chase']])(
    'knows %s', (issuer, slug) => expect(bankMark(issuer)).toMatchObject({ kind: 'brand', slug }),
  );
});

describe('logoKey', () => {
  it.each([
    ['a brand by its own slug', 'TESCO STORES 2891', 'tesco'],
    ['a shop by its first two words', 'Harris Barbers Leeds Gb', 'shop:harris-barbers'],
    ['the same shop past bank wording', 'CARD PAYMENT TO Harris Barbers 0042', 'shop:harris-barbers'],
    ['a pub apart from the phone network', 'THREE GREYHOUNDS LONDON', 'shop:three-greyhounds'],
    ['a name that needs a third word', 'University of York', 'shop:university-of-york'],
    ['a saint’s name past the saint', 'St Johns Ambulance', 'shop:st-johns-ambulance'],
    ['nothing for money sent by a person', 'Sent from Jane Doe', ''],
    ['nothing where no shop is named', 'GB', ''],
    ['nothing for money between accounts', 'To Savings', ''],
  ])('files %s', (_, raw, key) => expect(logoKey(payeeMark(raw))).toBe(key));
});
