import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { withWriteTracking } from '@/integrations/supabase/write-tracking-fetch';
import { siteQueue } from './site-queue';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('navigator', { onLine: true, connection: Object.assign(new EventTarget(), { saveData: false }) });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('promotes intent, deduplicates, pauses and stops queued tasks on sign-out', async () => {
  Object.assign(document, { hidden: true });
  const queue = siteQueue();
  const order: number[] = [];
  const tasks = [1, 2, 3, 4].map(n => async () => { order.push(n); });
  queue.add(tasks);
  queue.add([tasks[3]], 'intent');
  await vi.advanceTimersByTimeAsync(500);
  expect(order).toEqual([]);
  Object.assign(document, { hidden: false });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(150);
  expect(order).toEqual([4, 1, 2]);
  queue.stop();
  await vi.runAllTimersAsync();
  expect(order).toEqual([4, 1, 2]);
});

it('interrupts the idle delay for links, yields to page reads and spaces out idle work', async () => {
  let loading = true;
  const queue = siteQueue(() => loading);
  const order: number[] = [];
  const tasks = [1, 2, 3, 4].map(n => async () => { order.push(n); });
  queue.add(tasks, 'idle');
  queue.add([tasks[3]], 'intent');
  queue.add([tasks[2]]);
  await vi.advanceTimersByTimeAsync(500);
  expect(order).toEqual([4]);
  loading = false;
  await vi.advanceTimersByTimeAsync(4400);
  expect(order).toEqual([4, 3]);
  await vi.advanceTimersByTimeAsync(600);
  expect(order).toEqual([4, 3, 1]);
  await vi.runAllTimersAsync();
  expect(order).toEqual([4, 3, 1, 2]);
  queue.stop();
});

it('resumes after starting on Data Saver and prioritises the latest link', async () => {
  const { connection } = navigator as Navigator & { connection: EventTarget & { saveData: boolean } };
  connection.saveData = true;
  const queue = siteQueue();
  const order: number[] = [];
  const tasks = [1, 2, 3, 4].map(n => async () => { order.push(n); });
  queue.add(tasks);
  await vi.advanceTimersByTimeAsync(500);
  expect(order).toEqual([]);
  connection.saveData = false;
  connection.dispatchEvent(new Event('change'));
  queue.add(tasks.slice(0, 3), 'intent');
  queue.add([tasks[3], tasks[2]], 'intent');
  await vi.runAllTimersAsync();
  expect(order).toEqual([4, 3, 1, 2]);
  queue.stop();
});

it('waits for connectivity, Data Saver and pending writes even on link intent', async () => {
  const queue = siteQueue();
  const read = vi.fn(async () => {});
  queue.add([read], 'intent');
  const { connection } = navigator as Navigator & { connection: EventTarget & { saveData: boolean } };
  connection.saveData = true;
  await vi.advanceTimersByTimeAsync(500);
  expect(read).not.toHaveBeenCalled();
  Object.assign(navigator, { onLine: false });
  connection.saveData = false;
  connection.dispatchEvent(new Event('change'));
  await vi.advanceTimersByTimeAsync(500);
  expect(read).not.toHaveBeenCalled();
  const url = 'https://example.supabase.co';
  const write = withWriteTracking(() => new Promise<Response>(resolve => setTimeout(() => resolve(new Response()), 500)), url);
  const saving = write(url + '/rest/v1/books', { method: 'POST' });
  Object.assign(navigator, { onLine: true });
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(550);
  expect(read).not.toHaveBeenCalled();
  await saving;
  await vi.runAllTimersAsync();
  expect(read).toHaveBeenCalledTimes(1);
  queue.stop();
});
