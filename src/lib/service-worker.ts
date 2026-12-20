import { prefersSavedData } from './idle';

/**
 * Registers /sw.js (emitted by `serviceWorkerPlugin` in vite.config.ts), which
 * keeps the app shell and the Watchlist's code in the browser so the site
 * reopens offline. Production only: the dev server serves modules, not files.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    // Keep offline Watchlist available on a direct visit, including on Data Saver.
    if (prefersSavedData() && !location.pathname.startsWith('/watchlist')) return;
    // 'all' lets the browser look for a new worker in its 10-minute copy, as it does for index.html.
    // Asking the server on every page load opens a connection the worker does not know about.
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'all' }).catch(() => {
      // Unsupported or blocked (private mode): the site works as before, online.
    });
  }, { once: true });
}
