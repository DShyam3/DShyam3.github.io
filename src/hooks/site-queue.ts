import { hasWritesInFlight, writesSettled } from '@/integrations/supabase/write-tracking-fetch';
import { prefersSavedData, whenIdle } from '@/lib/idle';

export type Task = () => Promise<unknown>;

// A task is one query or chunk. Navigation uses the same query keys and can
// join a running request without waiting for a slot.
export function siteQueue() {
  const pending = new Set<Task>();
  const active = new Set<Task>();
  let disposed = false;
  let scheduled = false;
  let cancel = () => {};
  const paused = () => document.hidden || !navigator.onLine || prefersSavedData();
  function resume() {
    if (disposed || scheduled || !pending.size || active.size >= 3 || paused()) return;
    scheduled = true;
    const timer = setTimeout(() => {
      cancel = whenIdle(() => {
        scheduled = false;
        if (disposed || paused()) return;
        if (hasWritesInFlight('')) {
          void writesSettled('').then(resume);
          return;
        }
        for (const task of pending) {
          if (active.size >= 3) break;
          pending.delete(task);
          active.add(task);
          void task().catch(() => {}).finally(() => {
            active.delete(task);
            resume();
          });
        }
        resume();
      }, 80);
    }, 60);
    cancel = () => clearTimeout(timer);
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  return {
    add(tasks: Task[], first = false) {
      if (disposed) return;
      const tail = first ? [...pending] : [];
      if (first) pending.clear();
      for (const task of [...tasks, ...tail]) if (!active.has(task)) pending.add(task);
      resume();
    },
    stop() {
      disposed = true;
      cancel();
      pending.clear();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    },
  };
}
