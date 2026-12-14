import { hasWritesInFlight, writesSettled } from '@/integrations/supabase/write-tracking-fetch';
import { prefersSavedData, whenIdle } from '@/lib/idle';

export type Task = () => Promise<unknown>;
type Priority = 'intent' | 'background' | 'idle';

// Navigation can join an existing query without waiting for a slot.
export function siteQueue(busy = () => false) {
  const intent = new Set<Task>();
  const background = new Set<Task>();
  const idle = new Set<Task>();
  const active = new Set<Task>();
  const idleAfter = Date.now() + 5000;
  const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
  let disposed = false;
  let scheduled: Set<Task> | undefined;
  let cancel = () => {};
  const paused = () => document.hidden || !navigator.onLine || prefersSavedData();
  const next = () => intent.size ? intent : background.size ? background : idle;

  function resume() {
    if (disposed || paused()) return;
    const tasks = next();
    if (!tasks.size || scheduled === tasks) return;
    // Never leave a link waiting behind the idle timer.
    cancel();
    scheduled = undefined;
    const limit = tasks === idle ? 1 : 3;
    if (active.size >= limit) return;
    scheduled = tasks;
    const delay = tasks === idle ? Math.max(300, idleAfter - Date.now()) : 60;
    const timer = setTimeout(() => {
      cancel = whenIdle(() => {
        scheduled = undefined;
        if (disposed || paused()) return;
        if (hasWritesInFlight('')) {
          void writesSettled('').then(resume);
          return;
        }
        const foreground = busy();
        while (active.size < limit) {
          const lane = next();
          if (!lane.size || (lane !== intent && foreground) || (lane === idle && tasks !== idle)) break;
          const task = lane.values().next().value!;
          lane.delete(task);
          active.add(task);
          void task().catch(() => {}).finally(() => {
            active.delete(task);
            resume();
          });
        }
        resume();
      }, tasks === idle ? 400 : 80);
    }, delay);
    cancel = () => clearTimeout(timer);
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  connection?.addEventListener?.('change', resume);
  return {
    add(tasks: Task[], priority: Priority = 'background') {
      if (disposed) return;
      // A press or focus takes precedence over links crossed on the way.
      const previous = priority === 'intent' ? [...intent] : [];
      if (previous.length) intent.clear();
      for (const task of tasks) {
        if (active.has(task) || intent.has(task)) continue;
        if (priority === 'intent') {
          background.delete(task);
          idle.delete(task);
          intent.add(task);
        } else if (priority === 'background') {
          idle.delete(task);
          background.add(task);
        } else if (!background.has(task)) idle.add(task);
      }
      for (const task of previous) intent.add(task);
      resume();
    },
    stop() {
      disposed = true;
      cancel();
      intent.clear();
      background.clear();
      idle.clear();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      connection?.removeEventListener?.('change', resume);
    },
  };
}
