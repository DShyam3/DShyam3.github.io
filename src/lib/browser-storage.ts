/** A browser that blocks storage throws on the word itself: then nothing is kept, and the page still opens. */
type Kind = 'localStorage' | 'sessionStorage';

export const readStored = (kind: Kind, key: string): string | null => {
  try { return window[kind].getItem(key); } catch { return null; }
};

export const store = (kind: Kind, key: string, value: string): void => {
  try { window[kind].setItem(key, value); } catch { /* Blocked or full. */ }
};
