import type { BeliefRow } from './belief';

const ROUND = 3;
const EVERY_MS = 90 * 24 * 60 * 60 * 1000;

type Dates = Pick<BeliefRow, 'created_at' | 'worded_at' | 'reviewed_at' | 'retired_at'>;

/** When it was last written, reworded or looked at. */
const lastLook = (belief: Dates) =>
  Math.max(...[belief.created_at, belief.worded_at, belief.reviewed_at].map((at) => (at ? Date.parse(at) : 0)));

/**
 * The ones to look at again: those left alone for 90 days, longest first, three in any 90 days. Each answer
 * uses up one of the three, so answering them all is the end of it rather than the start of the next three.
 */
export function lookAgain<T extends Dates>(beliefs: T[], now = Date.now()): T[] {
  const since = now - EVERY_MS;
  // Rewording an older one from its card is an answer too.
  // shortcut: a deleted belief gives its place back, so another is offered; store the round's date if that nags.
  const answered = beliefs.filter(
    ({ created_at, worded_at, reviewed_at }) =>
      (reviewed_at && Date.parse(reviewed_at) > since) ||
      (worded_at && Date.parse(worded_at) > since && Date.parse(created_at) <= since),
  ).length;
  return beliefs
    .filter((belief) => !belief.retired_at && lastLook(belief) <= since)
    .sort((a, b) => lastLook(a) - lastLook(b))
    .slice(0, Math.max(0, ROUND - answered));
}
