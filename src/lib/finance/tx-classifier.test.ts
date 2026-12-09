import { describe, expect, it } from 'vitest';
import {
  applyMlCategories,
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
  it('trains locally and predicts categories with high confidence for seen merchants', () => {
    const model = trainTransactionClassifier(sampleHistory);
    const pred = predictTransactionCategory(model, {
      id: 'new-1',
      name: 'TESCO EXPRESS 4002',
      category: 'Uncategorised',
      amount: 31.2,
      date: '2026-02-01',
    });
    expect(pred).not.toBeNull();
    expect(pred!.category).toBe('Groceries');
    expect(pred!.confidence).toBeGreaterThan(0.8);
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
});
