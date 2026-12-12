import { expect, it, vi } from 'vitest';
import { siteQueue } from './site-queue';

it('promotes intent, deduplicates, pauses and stops queued tasks on sign-out', async () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: true });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
  const queue = siteQueue();
  try {
    const order: number[] = [];
    const tasks = [1, 2, 3, 4].map(n => async () => { order.push(n); });
    queue.add(tasks);
    queue.add([tasks[3]], true);
    await vi.advanceTimersByTimeAsync(500);
    expect(order).toEqual([]);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(150);
    expect(order).toEqual([4, 1, 2]);
    queue.stop();
    await vi.runAllTimersAsync();
    expect(order).toEqual([4, 1, 2]);
  } finally {
    queue.stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
