import { describe, expect, it } from 'vitest';
import type { RecurringBill } from '@/features/finance/finance-types';
import { canTick, dayLabel, flowSlots, keptTicks, signedGBP, untilLabel } from './today-model';

const today = '2026-12-21';
const bill = (over: Partial<RecurringBill>): RecurringBill =>
  ({ id: 'b', name: 'Bill', amount: 10, dueDate: 18, isPaid: false, frequency: 'monthly', ...over }) as RecurringBill;

describe('day wording', () => {
  it('names the day', () => {
    expect(dayLabel('2026-12-22')).toBe('Tue 22 Dec');
    expect(dayLabel('2027-01-01')).toBe('Fri 1 Jan');
    expect(dayLabel('2025-12-23', '2026-12-22')).toBe('Tue 23 Dec 2025');
  });
  it('gets less exact words the nearer the day is', () => {
    expect(['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-27', '2026-12-28'].map(d => untilLabel(d, today)))
      .toEqual(['today', 'tomorrow', 'Thursday', 'Sunday', '28 Dec']);
  });
});

describe('signedGBP', () => {
  it('shows a plus only when asked, and never a signed zero', () => {
    expect([signedGBP(-5), signedGBP(5), signedGBP(5, true), signedGBP(0, true), signedGBP(-0)])
      .toEqual(['−£5.00', '£5.00', '+£5.00', '£0.00', '£0.00']);
  });
});

describe('canTick', () => {
  it('allows the date the tick would cover, up to the end of its month', () => {
    expect(canTick(bill({}), '2026-12-18', today)).toBe(true);
    expect(canTick(bill({ dueDate: 26 }), '2026-12-26', today)).toBe(true);
  });
  it('refuses a later date, which the tick would not cover', () => {
    expect(canTick(bill({}), '2027-01-18', today)).toBe(false);
  });
  it('refuses a bill already ticked, where the button would untick it', () => {
    expect(canTick(bill({ isPaid: true }), '2026-12-18', today)).toBe(false);
  });
  it('allows a weekly bill up to today, since a tick covers no later week', () => {
    expect(canTick(bill({ frequency: 'weekly' }), today, today)).toBe(true);
    expect(canTick(bill({ frequency: 'weekly' }), '2026-12-23', today)).toBe(false);
  });
  it('refuses a row with no bill, such as pay', () => {
    expect(canTick(undefined, today, today)).toBe(false);
  });
});

describe('keptTicks', () => {
  it('reaches below zero only where a month did', () => {
    expect(keptTicks([310, 640])).toEqual([0, 250, 500, 750]);
    expect(keptTicks([310, -90])).toEqual([-200, 0, 200, 400]);
    expect(keptTicks([0, 0])).toEqual([]);
  });
});

describe('flowSlots', () => {
  it('keeps ribbons in proportion, slots readable, and all of it inside the drawing', () => {
    const slots = flowSlots([600, 300, 50, 50]);
    expect(slots[0]!.ribbon / slots[1]!.ribbon).toBeCloseTo(2);
    expect(slots[2]!.ribbon).toBeCloseTo(slots[0]!.ribbon / 12);
    expect(slots.every(s => s.height >= 19 && s.height >= s.ribbon)).toBe(true);
    expect(slots[0]!.top).toBeGreaterThanOrEqual(0);
    expect(slots[3]!.top + slots[3]!.height).toBeLessThanOrEqual(100);
    expect(slots[1]!.top).toBeGreaterThan(slots[0]!.top + slots[0]!.height);
  });
  it('fills the height with one part, and stops with nothing to draw', () => {
    expect(flowSlots([5])).toEqual([{ top: 0, height: 100, ribbon: 100 }]);
    expect(flowSlots([0, 0]).map(s => s.ribbon)).toEqual([0, 0]);
    expect(flowSlots([])).toEqual([]);
  });
});
