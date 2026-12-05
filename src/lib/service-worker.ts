/**
 * Registers /sw.js (emitted by `serviceWorkerPlugin` in vite.config.ts), which
 * keeps the app shell and the Watchlist's code in the browser so the site
 * reopens offline. Production only: the dev server serves modules, not files.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Unsupported or blocked (private mode): the site works as before, online.
    });
  }, { once: true });
}
