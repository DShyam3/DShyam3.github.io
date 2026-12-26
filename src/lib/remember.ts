/**
 * Where a page was left, kept on this device so that coming back carries on from there. Addresses and row
 * ids only, never a name or an amount. Forgotten after a day, and on signing out.
 */
const KEY = 'remembered';
const KEEP_MS = 24 * 60 * 60 * 1000;

type Store = Record<string, readonly [value: string, at: number]>;

const read = (now: number): Store => {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Store;
    return Object.fromEntries(Object.entries(stored).filter(([, entry]) => typeof entry?.[0] === 'string' && now - entry[1] < KEEP_MS));
  } catch { return {}; }
};

export const recall = (key: string, now = Date.now()): string | null => read(now)[key]?.[0] ?? null;

/** Null forgets it. */
export const remember = (key: string, value: string | null, now = Date.now()): void => {
  const { [key]: _old, ...rest } = read(now);
  try {
    localStorage.setItem(KEY, JSON.stringify(value === null ? rest : { ...rest, [key]: [value, now] }));
  } catch { /* Storage may be off or full: the page then starts from the top. */ }
};

/**
 * Everything of the owner's that signing out takes off this device: whole keys, or what they start with.
 * A new one is added here. Left on purpose: how the site looks, which is the device's own, and what has
 * no other copy: the leave planner's choices, and Watchlist's offline marks and answers.
 */
const OWNERS = [KEY, 'admin-answer', 'finance:biggest-purchases', 'finance-figures', 'truelayer-', 'warm-visits:', 'watchlist-subscriptions:'];

export const forgetAll = (): void => {
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    try {
      const kept = globalThis[kind];
      const keys = Array.from({ length: kept.length }, (_, i) => kept.key(i) ?? '');
      for (const key of keys) if (OWNERS.some((owned) => key.startsWith(owned))) kept.removeItem(key);
    } catch { /* Storage is off: nothing was kept. */ }
  }
};
