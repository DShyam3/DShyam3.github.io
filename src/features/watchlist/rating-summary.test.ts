import { expect, it } from 'vitest';
import { averageScore } from './rating-summary';

it('averages the episodes that have a score and says how many that is', () => {
  expect(averageScore([])).toBeNull();
  expect(averageScore([null, undefined, 0, NaN])).toBeNull();
  expect(averageScore([8, null, 9, undefined])).toEqual({ average: 8.5, rated: 2, total: 4 });
  expect(averageScore([8.1, 8.2, 8.2])).toEqual({ average: 8.2, rated: 3, total: 3 });
});
