import { expect, it } from 'vitest';
import { chosenThisPeriod } from './useTimeBasedTheme';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 5, day, hour, minute);

it('keeps a choice until the next 7 o\'clock', () => {
  expect(chosenThisPeriod(at(10, 12).getTime(), at(10, 18, 59))).toBe(true);
  expect(chosenThisPeriod(at(10, 12).getTime(), at(10, 19))).toBe(false);
  expect(chosenThisPeriod(at(10, 20).getTime(), at(11, 6, 59))).toBe(true);
  expect(chosenThisPeriod(at(10, 20).getTime(), at(11, 7))).toBe(false);
  expect(chosenThisPeriod(at(10, 12).getTime(), at(11, 12))).toBe(false);
  expect(chosenThisPeriod(0, at(10, 12))).toBe(false);
});
