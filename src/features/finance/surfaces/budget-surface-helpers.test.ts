import { describe, expect, it } from 'vitest';
import type { BudgetCategory, MockTransaction } from '@/features/finance/finance-types';
import { isTxInCategory } from './budget-surface-helpers';

const tx = (category: string) => ({ id: 't', name: 'SHOP', category, amount: 5, date: '2026-09-20', isReviewed: false }) as MockTransaction;
const group = (name: string, items: string[]) =>
  ({ id: name, name, items: items.map(item => ({ id: item, name: item })) }) as unknown as BudgetCategory;

describe('isTxInCategory', () => {
  it('keeps unfiled rows out of every group, whatever its items are called', () => {
    expect(isTxInCategory(tx('Uncategorised'), group('Pet', ['Cat']))).toBe(false);
    expect(isTxInCategory(tx(''), group('Home', ['Rent']))).toBe(false);
  });

  it('matches a group, an item, and an item by part of its name', () => {
    expect(isTxInCategory(tx('Home'), group('Home', []))).toBe(true);
    expect(isTxInCategory(tx('rent'), group('Home', ['Rent']))).toBe(true);
    expect(isTxInCategory(tx('Rent & bills'), group('Home', ['Rent']))).toBe(true);
    expect(isTxInCategory(tx('Travel'), group('Home', ['Rent']))).toBe(false);
  });
});
