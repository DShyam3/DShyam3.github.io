import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TAB,
  pathForSurface,
  pathForTab,
  SURFACES,
  TAB_LABELS,
  surfaceForTab,
  tabFromPath,
  type TabKey,
} from './surfaces';

const allTabs = SURFACES.flatMap(s => s.tabs) as TabKey[];

describe('SURFACES', () => {
  it('covers every section exactly once', () => {
    expect(allTabs).toHaveLength(17);
    expect(new Set(allTabs).size).toBe(17);
  });

  it('labels every section', () => {
    for (const tab of allTabs) expect(TAB_LABELS[tab]).toBeTruthy();
  });

  it('keeps Today and Income as the single-section surfaces', () => {
    const single = SURFACES.filter(s => s.tabs.length === 1);
    expect(single.map(s => s.key)).toEqual(['home', 'income']);
  });
});

describe('the menu', () => {
  it('has five items, in order', () => {
    expect(SURFACES.map(s => s.label)).toEqual(['Today', 'Spending', 'Income & tax', 'Net worth', 'Plan']);
  });
});

describe('pathForTab', () => {
  it('gives Today the bare route, with no section segment', () => {
    expect(pathForTab('dashboard')).toBe('/finance');
  });

  it('includes the section for a multi-section surface', () => {
    expect(pathForTab('budget')).toBe('/finance/spending/budget');
    expect(pathForTab('goals')).toBe('/finance/plan/goals');
  });

  it('opens Income on its own page, whose sub pages own the segments below it', () => {
    expect(pathForTab('tax-income')).toBe('/finance/income');
    expect(tabFromPath('income', 'payslips')).toBe('tax-income');
    expect(tabFromPath('income', 'tax-calculator')).toBe('tax-income');
  });
});

describe('pathForSurface', () => {
  it('lands on a surface without naming a section', () => {
    expect(pathForSurface('home')).toBe('/finance');
    expect(pathForSurface('wealth')).toBe('/finance/wealth');
  });
});

describe('tabFromPath', () => {
  it('round-trips every tab through its own URL', () => {
    for (const tab of allTabs) {
      const [, , surfaceSeg, sectionSeg] = pathForTab(tab).split('/');
      expect(tabFromPath(surfaceSeg, sectionSeg)).toBe(tab);
    }
  });

  it('sends the retired /finance/income/time-spent address to the surface’s first section', () => {
    expect(tabFromPath('income', 'time-spent')).toBe('tax-income');
  });

  it('falls back to a surface’s first section when none is named', () => {
    expect(tabFromPath('spending', undefined)).toBe('transactions');
    expect(tabFromPath('wealth', undefined)).toBe('accounts');
    expect(tabFromPath('plan', undefined)).toBe('goals');
  });

  it('falls back to the first section when the section is unknown', () => {
    expect(tabFromPath('plan', 'nonsense')).toBe('goals');
  });

  it('preserves legacy /finance/plan/cash-flow and /finance/wealth/retirement bookmarks', () => {
    expect(tabFromPath('plan', 'cash-flow')).toBe('cash-flow');
    expect(tabFromPath('wealth', 'retirement')).toBe('retirement');
  });

  it('falls back to the default tab for an unknown surface', () => {
    expect(tabFromPath('nonsense', 'budget')).toBe(DEFAULT_TAB);
    expect(tabFromPath(undefined, undefined)).toBe(DEFAULT_TAB);
  });

  it('does not let a section from another surface leak through', () => {
    // /finance/plan/budget is not a real view; budget belongs to Spending.
    expect(tabFromPath('plan', 'budget')).toBe('goals');
  });
});

describe('surfaceForTab', () => {
  it('maps a section back to its surface', () => {
    expect(surfaceForTab('budget')).toBe('spending');
    expect(surfaceForTab('investments')).toBe('wealth');
    expect(surfaceForTab('dashboard')).toBe('home');
  });
});
