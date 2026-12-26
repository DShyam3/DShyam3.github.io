import { expect, it, vi } from 'vitest';
import { askAgain } from './ask-again';

const no = { data: null, error: { message: 'timeout' } };

it('returns the first answer, after as many tries as it takes', async () => {
  const ask = vi.fn().mockResolvedValueOnce(no).mockResolvedValueOnce({ data: false, error: null });
  const failed = vi.fn();
  expect(await askAgain(ask, [0, 0], () => true, failed)).toEqual({ data: false });
  expect(failed.mock.calls).toEqual([['timeout']]);
});

it('gives up after the last try, and at once when no longer wanted', async () => {
  const ask = vi.fn().mockResolvedValue(no);
  expect(await askAgain(ask, [0, 0], () => true, () => {})).toBeNull();
  expect(ask).toHaveBeenCalledTimes(3);
  expect(await askAgain(ask, [0, 0], () => false, () => {})).toBeNull();
  expect(ask).toHaveBeenCalledTimes(4);
});
