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

export const forgetAll = (): void => {
  try { localStorage.removeItem(KEY); } catch { /* Nothing was kept. */ }
};
