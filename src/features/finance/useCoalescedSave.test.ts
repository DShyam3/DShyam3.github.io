import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCoalescedSave } from './useCoalescedSave';

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** The hook's own function, drawn once: no test here has a page. */
const saverOf = (save: (value: string) => Promise<boolean>) => {
  let saver: ((value: string, wait?: number) => Promise<boolean>) | undefined;
  const Host = () => { saver = useCoalescedSave(save); return null; };
  renderToStaticMarkup(createElement(Host));
  return saver!;
};

it('answers every edit of a burst with the one write that held them', async () => {
  const save = vi.fn(async () => true);
  const later = saverOf(save);
  const answers = Promise.all([later('one'), later('one, two')]);
  await vi.advanceTimersByTimeAsync(799);
  expect(save).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(save.mock.calls).toEqual([['one, two']]);
  expect(await answers).toEqual([true, true]);
});

it('says no when the write failed or broke, and waits only as long as asked', async () => {
  for (const save of [async () => false, async () => { throw new Error('no answer'); }]) {
    const answer = saverOf(save)('one', 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(await answer).toBe(false);
  }
});
