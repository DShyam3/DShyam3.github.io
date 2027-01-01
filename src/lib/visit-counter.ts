/** Named in vite.config.ts, where the visit counter's script is added. */
const HOOK = 'beforeVisitIsCounted';

/**
 * The counter is another company's, and a draft's address is made of its title. So nothing the owner opens in
 * Thoughts is counted, nor the visit after it, which names where it came from. `owner` is the kept yes of AuthContext.
 */
export const visitToCount = <T,>(payload: T, owner: boolean): T | false =>
  owner && /\/thoughts\/./.test(JSON.stringify(payload)) ? false : payload;

export function installVisitCounterRule() {
  (window as unknown as Record<string, unknown>)[HOOK] = (_type: string, payload: unknown) => {
    let owner = true;
    try { owner = localStorage.getItem('admin-answer') !== null; } catch { /* Storage is off, so it cannot be told: not counted. */ }
    return visitToCount(payload, owner);
  };
}
