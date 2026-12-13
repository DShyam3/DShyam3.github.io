import { describe, expect, it } from 'vitest';
import { describeMilestone, netWorthMilestones } from './net-worth-milestones';
import type { NetWorthHistoryPoint } from './net-worth-history';

const pts = (...v: [string, number][]): NetWorthHistoryPoint[] =>
  v.map(([month, netWorth]) => ({ month, netWorth }) as NetWorthHistoryPoint);

describe('netWorthMilestones', () => {
  it('returns nothing for empty or single-point series', () => {
    expect(netWorthMilestones([])).toEqual([]);
    expect(netWorthMilestones(pts(['2026-01', 5000]))).toEqual([]);
  });

  it('emits new_level for a negative series rising', () => {
    const r = netWorthMilestones(pts(['2026-01', -52_300], ['2026-02', -39_800]));
    expect(r.filter(m => m.kind === 'new_level')).toEqual([
      { month: '2026-02', kind: 'new_level', level: -40_000, netWorth: -39_800 },
    ]);
  });

  it('emits one milestone for a multi-level jump', () => {
    const r = netWorthMilestones(pts(['2026-01', 1000], ['2026-02', 35_000]));
    expect(r.filter(m => m.kind === 'new_level').map(m => m.level)).toEqual([30_000]);
  });

  it('does not repeat a level after dip and recovery', () => {
    const r = netWorthMilestones(pts(['2026-01', 5000], ['2026-02', 12_000], ['2026-03', 8000], ['2026-04', 13_000]));
    expect(r.filter(m => m.kind === 'new_level').map(m => m.month)).toEqual(['2026-02']);
  });

  it('flags each crossing of zero', () => {
    const r = netWorthMilestones(pts(['2026-01', -100], ['2026-02', 0], ['2026-03', -50], ['2026-04', 20]));
    expect(r.filter(m => m.kind === 'crossed_zero').map(m => m.month)).toEqual(['2026-02', '2026-04']);
  });

  it('picks the single largest rise, earliest on a tie', () => {
    const r = netWorthMilestones(pts(['2026-01', 0], ['2026-02', 500], ['2026-03', 400], ['2026-04', 900]));
    expect(r.filter(m => m.kind === 'largest_rise')).toEqual([
      { month: '2026-02', kind: 'largest_rise', level: 500, netWorth: 500 },
    ]);
  });

  it('has no largest_rise when nothing ever rises', () => {
    const r = netWorthMilestones(pts(['2026-01', 100], ['2026-02', 50]));
    expect(r).toEqual([]);
  });

  it('sorts by month then kind and tolerates unsorted input', () => {
    const r = netWorthMilestones(pts(['2026-02', 10_500], ['2026-01', -500]));
    expect(r.map(m => [m.month, m.kind])).toEqual([
      ['2026-02', 'crossed_zero'], ['2026-02', 'new_level'], ['2026-02', 'largest_rise'],
    ]);
  });

  it('emits crossed_zero only, not new_level 0, on moving from negative into the 0 band', () => {
    const r = netWorthMilestones(pts(['2026-01', -500], ['2026-02', 2600]));
    expect(r.map(m => m.kind)).toEqual(['crossed_zero', 'largest_rise']);
  });

  it('honours a custom step', () => {
    const r = netWorthMilestones(pts(['2026-01', 100], ['2026-02', 2600]), 1000);
    expect(r.find(m => m.kind === 'new_level')?.level).toBe(2000);
  });
});

describe('describeMilestone', () => {
  const money = (n: number) => (n < 0 ? `-£${Math.abs(n)}` : `£${n}`);
  it('says each kind in words, keeping the sign of a level below zero', () => {
    expect(describeMilestone({ month: '2026-03', kind: 'new_level', level: -40_000, netWorth: -39_800 }, money)).toBe('Reached -£40000');
    expect(describeMilestone({ month: '2026-04', kind: 'crossed_zero', level: 0, netWorth: 120 }, money)).toBe('Net worth went above zero');
    expect(describeMilestone({ month: '2026-05', kind: 'largest_rise', level: 3_200, netWorth: 3_320 }, money)).toBe('Largest monthly rise, +£3200');
  });
});
