/**
 * A bureau's scores as a history: what each one changed, and the list as it
 * stands after one is logged or corrected. Pure.
 */

import { getBandForScore, type BureauKey } from './credit';
import type { CreditScoreEntry, CreditScores } from './types';

/** The bureau itself. The stored label is the app the score is read in. */
export const BUREAU_NAMES: Record<BureauKey, string> = { experian: 'Experian', transunion: 'TransUnion', equifax: 'Equifax' };

/** A typed score: null for an empty box, NaN for one this bureau does not give. */
export const typedScore = (text: string, max: number): number | null => {
  const clean = text.trim();
  if (clean === '') return null;
  return /^\d+$/.test(clean) && Number(clean) <= max ? Number(clean) : NaN;
};

/** The band a score falls in. A maximum raised in the settings can let one past them all. */
export const bandName = (bureau: BureauKey, score: number): string => getBandForScore(bureau, score)?.name ?? 'Above the bands';

export interface ScoreLine {
  entry: CreditScoreEntry;
  /** Against the score before it. Null for the first. */
  change: number | null;
  band: string;
  /** The band before, when this score left it, and which way it went. */
  was: string | null;
  moved: -1 | 0 | 1;
}

const byDate = (a: CreditScoreEntry, b: CreditScoreEntry) => a.date.localeCompare(b.date);

/** Newest first, each with what changed since the one before it. */
export const scoreLines = (bureau: BureauKey, entries: readonly CreditScoreEntry[]): ScoreLine[] =>
  [...entries].sort(byDate).map((entry, i, all): ScoreLine => {
    const before = all[i - 1];
    const band = getBandForScore(bureau, entry.score);
    const last = before ? getBandForScore(bureau, before.score) : null;
    const moved = band && last ? (Math.sign(band.min - last.min) as -1 | 0 | 1) : 0;
    return { entry, change: before ? entry.score - before.score : null, band: bandName(bureau, entry.score), was: moved ? last!.name : null, moved };
  }).reverse();

/** The score one on `date` is measured against, leaving out the one being corrected. */
export const scoreBefore = (entries: readonly CreditScoreEntry[], date: string, exceptId?: string): CreditScoreEntry | undefined =>
  entries.filter(e => e.date < date && e.id !== exceptId).sort(byDate).pop();

/** The scores after a change, and the report files that no longer belong to one. */
export interface ScoreChange {
  scores: CreditScores;
  replaced: string[];
}

/** The newest score a bureau has for a day. Two devices can each have logged one. */
export const scoreOn = (entries: readonly CreditScoreEntry[], date: string, exceptId?: string): CreditScoreEntry | undefined =>
  entries.filter(e => e.date === date && e.id !== exceptId).pop();

/** Files one day's scores. A bureau that already has a score that day has it replaced, and keeps its report unless a new one came. */
export const withLoggedScores = (
  scores: CreditScores,
  date: string,
  logged: readonly { bureau: BureauKey; id: string; score: number; storagePath?: string }[],
): ScoreChange => {
  const next = { ...scores };
  const replaced: string[] = [];
  for (const { bureau, id, score, storagePath } of logged) {
    const same = scoreOn(next[bureau], date);
    if (same) {
      if (storagePath && same.storagePath && same.storagePath !== storagePath) replaced.push(same.storagePath);
      next[bureau] = next[bureau].map(e => (e === same ? { ...e, score, storagePath: storagePath ?? e.storagePath } : e));
    } else {
      next[bureau] = [...next[bureau], { id, date, score, storagePath }].sort(byDate);
    }
  }
  return { scores: next, replaced };
};

/** Corrects one score. */
export const withCorrectedScore = (scores: CreditScores, bureau: BureauKey, entry: CreditScoreEntry): ScoreChange => {
  const old = scores[bureau].find(e => e.id === entry.id);
  return {
    scores: { ...scores, [bureau]: scores[bureau].map(e => (e.id === entry.id ? entry : e)).sort(byDate) },
    replaced: old?.storagePath && old.storagePath !== entry.storagePath ? [old.storagePath] : [],
  };
};
