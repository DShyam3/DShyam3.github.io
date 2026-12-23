import { describe, expect, it } from 'vitest';
import { detectBudgetDrift, usualSpend } from './budget-drift';

describe('detectBudgetDrift', () => {
  it('detects sustained upward and downward category shifts and computes net monthly delta', () => {
    const proposal = detectBudgetDrift(
      [
        { id: 'gas', name: 'Fuel', budgeted: 250, items: [] },
        { id: 'transit', name: 'Transport', budgeted: 50, items: [] },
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

  const months = ['2026-09', '2026-10', '2026-11'];
  const paid = (category: string, amounts: number[]) => amounts.map((amount, i) => ({ date: `${months[i]}-10`, amount, category }));

  it('counts what is filed under the lines of a category, as its budget does', () => {
    const food = { id: 'food', name: 'Food', budgeted: 300, group: 'needs' as const, items: [{ name: 'Groceries' }, { name: 'Eating out' }] };
    const fits = [...paid('Food', [20, 20, 20]), ...paid('groceries', [200, 210, 190]), ...paid('Eating out', [80, 70, 90])];
    expect(detectBudgetDrift([food], fits, '2026-12-09')).toBeNull();
    const [up] = detectBudgetDrift([food], [...fits, ...paid('Groceries', [100, 100, 100])], '2026-12-09')!.suggestions;
    expect([up!.currentBudget, up!.suggestedBudget]).toEqual([300, 400]);
  });

  it('leaves money put away alone', () => {
    const pots = { id: 'pots', name: 'Pots', budgeted: 50, group: 'savings' as const, items: [] };
    expect(detectBudgetDrift([pots], paid('Pots', [200, 200, 200]), '2026-12-09')).toBeNull();
  });
});

describe('usualSpend', () => {
  const spent = (by: Record<string, number>) => (month: string) => by[month] ?? 0;

  it('averages the last three finished months to the nearest £5', () => {
    expect(usualSpend(spent({ '2026-08': 900, '2026-09': 310, '2026-10': 320, '2026-11': 333, '2026-12': 40 }), '2026-12-09')).toBe(320);
  });
  it('goes back over a year end', () => {
    expect(usualSpend(spent({ '2025-10': 60, '2025-11': 60, '2025-12': 60 }), '2026-01-31')).toBe(60);
  });
  it('says nothing after one month, or when the last three were empty', () => {
    expect(usualSpend(spent({ '2026-11': 300 }), '2026-12-09')).toBeNull();
    expect(usualSpend(spent({ '2026-06': 300, '2026-07': 300 }), '2026-12-09')).toBeNull();
  });
});
