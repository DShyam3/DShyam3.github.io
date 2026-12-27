/** Episode scores as one for the season, the owner's, IMDb's or TMDB's. Some episodes have none, so it says how many it covers. */
export function averageScore(values: readonly (number | null | undefined)[]): { average: number; rated: number; total: number } | null {
  const scores = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0);
  return scores.length ? { average: Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length * 10) / 10, rated: scores.length, total: values.length } : null;
}
