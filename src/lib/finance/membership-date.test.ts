import { describe, expect, it } from 'vitest';
import { membershipDate } from './membership-date';

describe('membershipDate', () => {
  const next = (renewsOn: string, today: string) => membershipDate(renewsOn, true, today)?.on;

  it('shows a date to come, and today, as typed', () => {
    expect(membershipDate('2027-01-14', true, '2026-12-23')).toEqual({ on: '2027-01-14', ranOut: false });
    expect(membershipDate('2026-12-23', true, '2026-12-23')).toEqual({ on: '2026-12-23', ranOut: false });
    expect(membershipDate('2026-12-23', false, '2026-12-23')).toEqual({ on: '2026-12-23', ranOut: false });
  });

  it('moves a paid one on by whole years, however long ago it was typed', () => {
    expect(next('2026-12-22', '2026-12-23')).toBe('2027-12-22');
    expect(next('2021-12-31', '2026-12-23')).toBe('2026-12-31');
    expect(next('2021-03-01', '2026-12-23')).toBe('2027-03-01');
  });

  it('says a free one ran out, on the day typed', () => {
    expect(membershipDate('2026-03-31', false, '2026-12-23')).toEqual({ on: '2026-03-31', ranOut: true });
  });

  it('keeps 29 February on a real day, and returns to it in a leap year', () => {
    expect(next('2024-02-29', '2026-12-23')).toBe('2027-02-28');
    expect(next('2024-02-29', '2027-02-28')).toBe('2027-02-28');
    expect(next('2024-02-29', '2027-03-01')).toBe('2028-02-29');
    expect(next('2024-02-29', '2028-02-29')).toBe('2028-02-29');
  });

  it('has nothing to show for no date or one that does not exist', () => {
    expect(membershipDate(undefined, true, '2026-12-23')).toBeNull();
    expect(membershipDate('2026-02-30', true, '2026-12-23')).toBeNull();
  });
});
