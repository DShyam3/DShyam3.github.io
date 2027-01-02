import { describe, expect, it } from 'vitest';
import type { BudgetCategory } from '@/lib/finance/types';
import { buildAddedRecurringBill } from './finance-lazy-surfaces';

const subscriptionsBudget: BudgetCategory[] = [
  { id: 'subscriptions', name: 'Subscriptions', group: 'wants', emoji: '🔁', budgeted: 40, items: [] },
];

describe('buildAddedRecurringBill', () => {
  it('skips creating a budget line when a stopped bill is added as inactive', () => {
    const result = buildAddedRecurringBill(
      {
        name: 'Otter Mobile',
        amount: 15,
        dueDate: 12,
        frequency: 'monthly',
        isPaid: false,
        status: 'inactive',
        lastPaidDate: '2025-04-12',
      },
      subscriptionsBudget,
      [],
      '2026-10-02',
    );

    expect(result.created.status).toBe('inactive');
    expect(result.created.linkedBudgetItemId).toBeUndefined();
    expect(result.budgetChanged).toBe(false);
    expect(result.updatedBudget[0]!.items).toEqual([]);
  });

  it('creates a linked budget line for an active bill', () => {
    const result = buildAddedRecurringBill(
      {
        name: 'Otter Mobile',
        amount: 15,
        dueDate: 12,
        frequency: 'monthly',
        isPaid: false,
        status: 'active',
      },
      subscriptionsBudget,
      [],
      '2026-10-02',
    );

    expect(result.created.status).toBe('active');
    expect(result.budgetChanged).toBe(true);
    expect(result.updatedBudget[0]!.items).toHaveLength(1);
    expect(result.created.linkedBudgetItemId).toBe(result.updatedBudget[0]!.items[0]!.id);
  });
});
