import { describe, expect, it } from 'vitest';
import {
  applyMlCategories,
  merchantWords,
  predictTransactionCategory,
  trainTransactionClassifier,
  type ClassifiableTransaction,
} from './tx-classifier';

const sampleHistory: ClassifiableTransaction[] = [
  { id: '1', name: 'TESCO EXPRESS 2841', category: 'Groceries', amount: 24.5, date: '2026-01-05' },
  { id: '2', name: 'TESCO STORES 991', category: 'Groceries', amount: 52.1, date: '2026-01-12' },
  { id: '3', name: 'SAINSBURYS LOCAL', category: 'Groceries', amount: 18.9, date: '2026-01-19' },
  { id: '4', name: 'PRET A MANGER 102', category: 'Restaurants', amount: 6.4, date: '2026-01-08' },
  { id: '5', name: 'UBER EATS', category: 'Restaurants', amount: 28.0, date: '2026-01-14' },
  { id: '6', name: 'UBER EATS', category: 'Restaurants', amount: 31.5, date: '2026-01-21' },
  { id: '7', name: 'TFL TRAVEL CH', category: 'Transport', amount: 5.8, date: '2026-01-09' },
  { id: '8', name: 'TFL TRAVEL CH', category: 'Transport', amount: 7.2, date: '2026-01-16' },
];

describe('tx-classifier', () => {
  it('suggests a merchant seen once and fills one seen twice', () => {
    const model = trainTransactionClassifier(sampleHistory);
    const next = (name: string) => predictTransactionCategory(model, {
      id: 'new-1', name, category: 'Uncategorised', amount: 31.2, date: '2026-02-01',
    });
    const once = next('TESCO EXPRESS 4002');
    expect(once?.category).toBe('Groceries');
    expect(once!.confidence).toBeGreaterThanOrEqual(0.55);
    expect(once!.confidence).toBeLessThan(0.85);
    expect(next('UBER EATS')).toEqual({ category: 'Restaurants', confidence: 1 });
  });

  it('never files a brand\'s bank by its shop', () => {
    const model = trainTransactionClassifier([
      ...sampleHistory,
      { id: '9', name: 'TESCO BANK', category: 'Uncategorised', amount: 5, date: '2026-01-02' },
      { id: '10', name: 'TESCO STORES 991', category: 'Groceries', amount: 5, date: '2026-01-03' },
    ]);
    expect(predictTransactionCategory(model, { id: 'b', name: 'TESCO BANK', category: 'Uncategorised', amount: 80, date: '2026-02-01' })).toBeNull();
  });

  it('learns a town from the end of card text and ignores it mid-text', () => {
    const at = (id: string, name: string, category: string) => ({ id, name, category, amount: 10, date: '2026-01-01' });
    const model = trainTransactionClassifier([
      at('1', 'ALPHA CAFE PLYMOUTH GB', 'Food & Drink'), at('2', 'BETA BOOKS PLYMOUTH', 'Shopping'),
      at('3', 'GAMMA PLYMOUTH GRILL', 'Food & Drink'), at('4', 'DELTA PLYMOUTH DINER', 'Food & Drink'),
      at('5', 'EPSILON PLYMOUTH KITCHEN', 'Food & Drink'), at('6', 'TFL TRAVEL', 'Transport'),
    ]);
    expect(model.places.has('plymouth')).toBe(true);
    expect(predictTransactionCategory(model, at('n', 'PLYMOUTH CITYBUS', 'Uncategorised'))).toBeNull();
  });

  it('learns a town from two-word card text, where digits leave brand and town', () => {
    const at = (id: string, name: string, category: string) => ({ id, name, category, amount: 10, date: '2026-01-01' });
    const model = trainTransactionClassifier([
      at('1', 'COSTA 1234 BASINGSTOKE', 'Food & Drink'), at('2', 'GREGGS 5678 BASINGSTOKE', 'Food & Drink'),
      at('3', 'NANDOS BASINGSTOKE', 'Food & Drink'), at('4', 'BOOTS 991 BASINGSTOKE', 'Self Care'),
    ]);
    expect(predictTransactionCategory(model, at('n', 'BASINGSTOKE GOLF CLUB', 'Uncategorised'))).toBeNull();
  });

  it('keeps a word that ends car parks only, rather than taking it for a town', () => {
    const at = (id: string, name: string, category: string) => ({ id, name, category, amount: 10, date: '2026-01-01' });
    const model = trainTransactionClassifier([
      at('1', 'CITY CENTRE PARKING', 'Transportation'), at('2', 'QUEEN STREET PARKING', 'Transportation'),
      at('3', 'NCP PARKING', 'Transportation'), at('4', 'RINGGO PARKING', 'Transportation'),
      at('5', 'TESCO STORES', 'Food & Drink'),
    ]);
    expect(model.places.has('parking')).toBe(false);
    expect(predictTransactionCategory(model, at('n', 'WESTGATE PARKING', 'Uncategorised'))?.category).toBe('Transportation');
  });

  it('reads past bank wording, so a direct debit is not one merchant', () => {
    const at = (id: string, name: string, category: string) => ({ id, name, category, amount: 10, date: '2026-01-01' });
    const model = trainTransactionClassifier([
      at('1', 'DIRECT DEBIT TO OCTOPUS ENERGY', 'Home'), at('2', 'DIRECT DEBIT TO THAMES WATER', 'Home'),
      at('3', 'DIRECT DEBIT TO COUNCIL TAX', 'Home'), at('4', 'DIRECT DEBIT TO BT GROUP', 'Home'),
      at('5', 'TESCO STORES', 'Food & Drink'),
    ]);
    expect(merchantWords('CARD PAYMENT TO RINGGO')).toEqual(['ringgo']);
    expect(predictTransactionCategory(model, at('n', 'DIRECT DEBIT TO PUREGYM LTD', 'Uncategorised'))).toBeNull();
  });

  it('counts a merchant once however many order references it carries', () => {
    const at = (id: string, name: string, category: string) => ({ id, name, category, amount: 10, date: '2026-01-01' });
    const model = trainTransactionClassifier([
      at('1', 'DELIVEROO AB12CD LONDON', 'Food & Drink'), at('2', 'DELIVEROO XY34ZW LONDON', 'Food & Drink'),
      at('3', 'DELIVEROO QR56ST LONDON', 'Food & Drink'), at('4', 'TFL TRAVEL', 'Transport'),
    ]);
    expect(predictTransactionCategory(model, at('n', 'LONDON ZOO', 'Uncategorised'))).toBeNull();
    expect(predictTransactionCategory(model, at('n', 'DELIVEROO ZZ99YY LONDON', 'Uncategorised'))?.category).toBe('Food & Drink');
  });

  it('keeps money in apart from money out for the same payee', () => {
    const model = trainTransactionClassifier([
      { id: '1', name: 'HMRC', category: 'Income', amount: -300, date: '2026-01-01' },
      { id: '2', name: 'HMRC', category: 'Income', amount: -200, date: '2026-02-01' },
      { id: '3', name: 'TESCO STORES', category: 'Food & Drink', amount: 20, date: '2026-01-01' },
    ]);
    expect(predictTransactionCategory(model, { id: 'n', name: 'HMRC', category: 'Uncategorised', amount: 2000, date: '2026-03-01' })).toBeNull();
  });

  it('never guesses for cash from a machine, however the bank spells it', () => {
    const model = trainTransactionClassifier(sampleHistory);
    expect(predictTransactionCategory(model, {
      id: 'n', name: 'LNK TESCO EXPRESS CD 1234', category: 'Uncategorised', amount: 20, date: '2026-03-01', providerCategory: 'atm',
    })).toBeNull();
  });

  it('fills uncategorised rows above threshold without overriding manual categories', () => {
    const model = trainTransactionClassifier(sampleHistory);
    const result = applyMlCategories(
      [
        { id: 'u1', name: 'TFL TRAVEL CH', category: 'Uncategorised', amount: 6.1, date: '2026-02-02' },
        { id: 'm1', name: 'TFL TRAVEL CH', category: 'Work', amount: 6.1, date: '2026-02-03', userModified: true },
      ],
      model,
      0.7,
    );
    expect(result[0]!.category).toBe('Transport');
    expect(result[0]!.mlPredicted).toBe(true);
    expect(result[1]!.category).toBe('Work');
    expect(result[1]!.mlPredicted).toBeUndefined();
  });

  it('returns null when fewer than 2 categories exist in training data', () => {
    const model = trainTransactionClassifier(sampleHistory.slice(0, 3));
    expect(predictTransactionCategory(model, sampleHistory[0]!)).toBeNull();
  });
  const row = (id: string, name: string, category: string, amount = 10): ClassifiableTransaction =>
    ({ id, name, category, amount, date: '2026-01-01' });
  const guess = (model: ReturnType<typeof trainTransactionClassifier>, name: string, amount = 10) =>
    predictTransactionCategory(model, row('new', name, 'Uncategorised', amount));

  it('learns a word only from different merchants that agree on it', () => {
    const model = trainTransactionClassifier([
      row('1', 'NCP PARKING SOUTHAMPTON GB', 'Transportation'),
      row('2', 'RINGGO PARKING', 'Transportation'),
      row('3', 'APCOA PARKING LTD', 'Transportation'),
      row('4', 'TESCO STORES', 'Food & Drink'),
    ]);
    expect(guess(model, 'CITY PARKING LEEDS GB')).toEqual({ category: 'Transportation', confidence: 0.8 });
    const fourth = trainTransactionClassifier([row('1', 'NCP PARKING', 'Transportation'),
      row('2', 'RINGGO PARKING', 'Transportation'), row('3', 'APCOA PARKING', 'Transportation'),
      row('5', 'EUROPARK PARKING', 'Transportation'), row('4', 'TESCO STORES', 'Food & Drink')]);
    expect(guess(fourth, 'CITY PARKING LEEDS GB')).toEqual({ category: 'Transportation', confidence: 1 });
  });

  it('does not let one busy shop teach that its town means its category', () => {
    const shop = Array.from({ length: 40 }, (_, i) => row(`t${i}`, 'TESCO STORES 2763 BASINGSTOKE GB', 'Food & Drink'));
    const model = trainTransactionClassifier([...shop, row('p', 'SAINSBURYS PETROL BASINGSTOKE GB', 'Transportation')]);
    expect(guess(model, 'AUNTIES ANNES BASINGSTOKE GB')).toBeNull();
    expect(guess(model, 'CAKE BOX BASINGSTOKE')).toBeNull();
  });

  it('keeps the town out of the words, and the words of a supermarket\'s forecourt apart from its shop', () => {
    expect(merchantWords('AUNTIES ANNES BASINGSTOKE GB')).toEqual(['aunties', 'annes']);
    expect(merchantWords('SP CAKE BOX STORE ENFIELD GB')).toEqual(['cake', 'box']);
    expect(merchantWords('PAYPAL TRAINLINE')).toEqual(['trainline']);
    const model = trainTransactionClassifier([
      row('1', 'SAINSBURYS PETROL', 'Transportation'),
      row('2', 'TESCO PETROL', 'Transportation'),
      row('3', 'SAINSBURYS S/MKTS', 'Food & Drink'),
      row('4', 'TESCO STORES', 'Food & Drink'),
    ]);
    expect(guess(model, 'ASDA PETROL KEMPSHOTT GB')?.category).toBe('Transportation');
  });

  it('stays quiet when its evidence points two ways, or only to a merchant filed two ways', () => {
    const model = trainTransactionClassifier([
      row('1', 'ALPHA CAFE', 'Food & Drink'), row('2', 'BETA CAFE', 'Food & Drink'), row('3', 'GAMMA CAFE', 'Food & Drink'),
      row('4', 'ALPHA CINEMA', 'Entertainment'), row('5', 'BETA CINEMA', 'Entertainment'),
      row('6', 'MIXED PLACE', 'Shopping'), row('7', 'MIXED PLACE', 'Food & Drink'),
    ]);
    expect(guess(model, 'CINEMA CAFE')).toBeNull();
    expect(guess(model, 'MIXED PLACE')).toBeNull();
  });

  it('discounts thin evidence below the auto-fill bar, and keeps money in apart from money out', () => {
    const model = trainTransactionClassifier([
      row('1', 'ALPHA PARKING', 'Transportation'), row('2', 'BETA PARKING', 'Transportation'),
      row('3', 'TESCO STORES', 'Food & Drink'),
    ]);
    const thin = guess(model, 'GAMMA PARKING');
    expect(thin?.category).toBe('Transportation');
    expect(thin!.confidence).toBeLessThan(0.85);
    expect(guess(model, 'GAMMA PARKING', -10)).toBeNull();
  });
});
