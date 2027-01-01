/** Which folded parts of News are open, kept in `?show=` as on Finance's Accounts. */

export type Fold = 'leaderboard' | 'releases' | 'run';

/** What an address can ask of each part: its anchor, and the choices made inside it. */
const PARTS: Record<Fold, { anchor: string; keys: readonly string[] }> = {
  leaderboard: { anchor: '#news-leaderboard', keys: ['scores', 'benchmark', 'licence', 'ranked'] },
  releases: { anchor: '#news-new-models', keys: ['catalogue'] },
  run: { anchor: '#news-run-it-yourself', keys: ['models', 'sizes', 'machine', 'fits'] },
};

const listed = (shown: string) => shown.split(',').filter((part) => Object.hasOwn(PARTS, part)) as Fold[];
/** "none" stays in the address, so a part closed by hand is not opened again by the choices left in it. */
const written = (open: readonly Fold[]) => open.join() || 'none';

export const isOpen = (shown: string, fold: Fold) => listed(shown).includes(fold);

export const toggleFold = (shown: string, fold: Fold) =>
  written(isOpen(shown, fold) ? listed(shown).filter((other) => other !== fold) : [...listed(shown), fold]);

/** The new `show` for an address that reaches into a closed part, or null when it asks for nothing more. */
export function askedShow(search: string, hash: string): string | null {
  const params = new URLSearchParams(search);
  const shown = params.get('show');
  const open = listed(shown ?? '');
  const asked = (Object.keys(PARTS) as Fold[]).filter((fold) =>
    !open.includes(fold) && (hash === PARTS[fold].anchor || (shown === null && PARTS[fold].keys.some((key) => params.has(key)))));
  return asked.length ? written([...open, ...asked]) : null;
}
