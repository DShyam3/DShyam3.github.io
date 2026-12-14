// Keep only coarse counts for known destinations. No history, URLs or record IDs.
function counts(owner: string, paths: readonly string[]) {
  const scores = new Map<string, number>();
  try {
    const stored = JSON.parse(localStorage.getItem('warm-visits:' + owner) ?? '{}');
    for (const path of paths) {
      const value = stored?.[path];
      if (Number.isInteger(value) && value > 0 && value <= 16) scores.set(path, value);
    }
  } catch { /* Storage is optional. */ }
  return scores;
}

export function recordVisit(owner: string, paths: readonly string[], path: string) {
  if (!paths.includes(path)) return;
  const scores = counts(owner, paths);
  // Let new habits displace old favourites without storing dates.
  if (scores.get(path) === 16) {
    for (const [key, value] of scores) scores.set(key, Math.floor(value / 2));
  }
  scores.set(path, (scores.get(path) ?? 0) + 1);
  try {
    localStorage.setItem('warm-visits:' + owner, JSON.stringify(Object.fromEntries(scores)));
  } catch { /* A full or disabled store should never block navigation. */ }
}

export function frequentPages(owner: string, paths: readonly string[]) {
  return [...counts(owner, paths)]
    .filter(([, visits]) => visits >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([path]) => path);
}
