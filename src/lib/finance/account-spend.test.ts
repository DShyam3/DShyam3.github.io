import { describe, expect, it } from 'vitest';
import { formatTenureDuration, summarizeAccountSpend } from './account-spend';

describe('formatTenureDuration', () => {
  it('formats sub-month, months-only, years-only, and mixed durations', () => {
    expect(formatTenureDuration(0)).toBe('< 1m');
    expect(formatTenureDuration(-3)).toBe('< 1m');
    expect(formatTenureDuration(5)).toBe('5m');
    expect(formatTenureDuration(24)).toBe('2y');
    expect(formatTenureDuration(74)).toBe('6y 2m');
  });
});

describe('summarizeAccountSpend', () => {
  const today = new Date('2026-12-09T12:00:00Z');

  it('computes all-time, yearly, monthly spend and falls back to earliest transaction for tenure', () => {
    const summary = summarizeAccountSpend(
      [
        { date: '2025-10-15', amount: 100.1 },
        { date: '2025-10-20', amount: 0.2 },
        { date: '2025-12-01', amount: 50 },
        { date: '2026-01-10', amount: 200 },
        // Refund / inflow should not be counted as spending
        { date: '2026-01-12', amount: -40 },
        { date: '2026-12-02', amount: 75.5 },
      ],
      { today },
    );

    expect(summary.tenure).toEqual({
      since: '2025-10-15',
      source: 'first_transaction',
      years: 1,
      months: 1,
      totalMonths: 13,
      label: '1y 1m',
    });
    expect(summary.allTimeSpend).toBe(425.8);
    expect(summary.thisYearSpend).toBe(275.5);
    expect(summary.spendTxCount).toBe(5);
    // Oct 2025 through Dec 2026 inclusive = 15 months
    expect(summary.trackedMonths).toBe(15);
    expect(summary.monthly[0]).toEqual({
      key: '2025-10',
      label: 'Oct 2025',
      shortLabel: 'Oct 25',
      spend: 100.3,
      txCount: 2,
    });
    expect(summary.monthly[1]).toEqual({
      key: '2025-11',
      label: 'Nov 2025',
      shortLabel: 'Nov 25',
      spend: 0,
      txCount: 0,
    });
    expect(summary.peakMonth?.key).toBe('2026-01');
    expect(summary.yearly).toEqual([
      { year: 2026, spend: 275.5, monthsElapsed: 12, avgMonthlySpend: 22.96, txCount: 2 },
      { year: 2025, spend: 150.3, monthsElapsed: 3, avgMonthlySpend: 50.1, txCount: 3 },
    ]);
  });

  it('prefers explicit openedOn over earliest transaction and works with zero transactions', () => {
    const summary = summarizeAccountSpend([], {
      openedOn: '2021-06-01',
      today,
    });

    expect(summary.tenure).toEqual({
      since: '2021-06-01',
      source: 'opened',
      years: 5,
      months: 6,
      totalMonths: 66,
      label: '5y 6m',
    });
    expect(summary.allTimeSpend).toBe(0);
    expect(summary.monthly).toEqual([]);
    expect(summary.yearly).toEqual([]);
    expect(summary.peakMonth).toBeNull();
  });

  it('ignores invalid and future-dated transactions', () => {
    const summary = summarizeAccountSpend(
      [
        { date: 'not-a-date', amount: 999 },
        { date: '2027-01-05', amount: 500 },
        { date: '2026-11-10', amount: 42 },
      ],
      { today },
    );

    expect(summary.allTimeSpend).toBe(42);
    expect(summary.spendTxCount).toBe(1);
    expect(summary.trackedMonths).toBe(2); // Nov 2026, Dec 2026
  });
});
