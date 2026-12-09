import { describe, expect, it } from 'vitest';
import { detectBudgetDrift } from './budget-drift';

describe('detectBudgetDrift', () => {
  it('detects sustained upward and downward category shifts and computes net monthly delta', () => {
    const proposal = detectBudgetDrift(
      [
        { id: 'gas', name: 'Fuel', budgeted: 250 },
        { id: 'transit', name: 'Transport', budgeted: 50 },
      ],
      [
        { date: '2026-09-10', amount: 45, category: 'Fuel' },
        { date: '2026-10-10', amount: 55, category: 'Fuel' },
        { date: '2026-11-10', amount: 50, category: 'Fuel' },
        { date: '2026-09-12', amount: 115, category: 'Transport' },
        { date: '2026-10-12', amount: 125, category: 'Transport' },
        { date: '2026-11-12', amount: 120, category: 'Transport' },
      ],
      '2026-12-09',
    );
    expect(proposal).not.toBeNull();
    expect(proposal!.suggestions).toHaveLength(2);
    expect(proposal!.netMonthlyDelta).toBe(-130);
    const fuel = proposal!.suggestions.find(s => s.categoryId === 'gas')!;
    const transit = proposal!.suggestions.find(s => s.categoryId === 'transit')!;
    expect(fuel.suggestedBudget).toBe(50);
    expect(transit.suggestedBudget).toBe(120);
  });
});
