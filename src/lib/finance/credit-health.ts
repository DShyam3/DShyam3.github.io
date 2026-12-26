/**
 * What the cards, accounts and bureau scores say about the owner's credit, by rule.
 *
 * Pure: `today` is passed in.
 */

import type { BankAccount } from '@/features/finance/finance-types';
import { CREDIT_UTILISATION_THRESHOLD_PERCENT, creditUse } from './alerts';
import { BUREAU_BANDS, getBandForScore, type BureauKey } from './credit';
import { BUREAU_NAMES, scoreLines } from './credit-history';
import type { CreditScores } from './types';

// The five below are our own rules of thumb, not guidance from a lender or bureau.
/** A share of a limit this high reads as nearly full. */
const NEAR_LIMIT_PERCENT = 90;
/** An average account age this long counts for you. */
const OLD_YEARS = 5;
/** An average account age under this is young. */
const YOUNG_YEARS = 2;
/** This many accounts opened in a year is worth watching. */
const MANY_NEW = 2;
/** A score that moved less than this, inside its band, says nothing. */
const SCORE_MOVE = 10;

export type SignTone = 'bad' | 'watch' | 'good';
export interface CreditSign { key: string; tone: SignTone; text: string }
export type EstimateWord = 'Very strong' | 'Strong' | 'Fair' | 'Weak';

const TONES: SignTone[] = ['bad', 'watch', 'good'];
const BUREAUS = Object.keys(BUREAU_BANDS) as BureauKey[];

const wholeMonths = (since: string, today: string): number => {
  const [y1, m1, d1] = since.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = today.split('-').map(Number) as [number, number, number];
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
};

/** `3y 2m`, `6y`, `5m`. */
export const ageWords = (months: number): string => {
  const [y, m] = [Math.floor(months / 12), months % 12];
  return y === 0 ? `${m}m` : m === 0 ? `${y}y` : `${y}y ${m}m`;
};

/** The open credit cards' limits added up, what is left of them, and the cards that have none saved. */
export function cardLimits(accounts: readonly BankAccount[]) {
  const cards = accounts.filter(a => !a.closedOn && a.type === 'credit');
  const use = creditUse(cards.map(a => ({ id: a.id, name: a.name, balance: a.balance, creditLimit: a.creditLimit ?? null })));
  const missing = cards
    .filter(a => !use?.cards.some(c => c.id === a.id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { use, missing, left: use ? Math.max(0, Math.round((use.limit - use.owed) * 100) / 100) : 0 };
}

export function creditHealth({ accounts, firstPayment, scores, today }: {
  accounts: readonly BankAccount[];
  firstPayment: ReadonlyMap<string, string>;
  scores: CreditScores;
  today: string;
}) {
  const open = accounts.filter(a => !a.closedOn);
  const { use, missing, left } = cardLimits(accounts);
  // In pence times 100, so the raw ratio is compared exactly: 30% is not over, 30.4% is.
  const excess = use ? Math.round(use.owed * 100) * 100 - Math.round(use.limit * 100) * CREDIT_UTILISATION_THRESHOLD_PERCENT : 0;
  const toGoal = excess > 0 ? Math.ceil(excess / 10_000) : 0;
  const nearly = (c: { owed: number; limit: number }) => c.owed * 100 >= c.limit * NEAR_LIMIT_PERCENT;
  const first = use?.cards[0];
  const fullest = first ? { id: first.id, name: first.name, percent: first.percent, nearLimit: nearly(first) } : null;

  const aged = open.filter(a => a.type === 'checking' || a.type === 'credit');
  const known = (date: string | null | undefined) => (date && date.slice(0, 10) <= today ? date.slice(0, 10) : null);
  const dated = aged.flatMap(a => {
    const opened = known(a.openedOn);
    const since = opened ?? known(firstPayment.get(a.id));
    return since ? [{ id: a.id, name: a.name, months: wholeMonths(since, today), opened: opened !== null }] : [];
  });
  const oldest = [...dated].sort((a, b) => b.months - a.months || a.name.localeCompare(b.name))[0];
  const age = oldest
    ? {
      months: Math.floor(dated.reduce((sum, a) => sum + a.months, 0) / dated.length),
      oldest: { id: oldest.id, name: oldest.name, months: oldest.months },
      counted: dated.length,
      atLeast: dated.some(a => !a.opened),
    }
    : null;
  const opened = dated.filter(a => a.opened && a.months < 12).length;

  const lines = BUREAUS.flatMap(bureau => {
    const [line] = scoreLines(bureau, scores[bureau]);
    return line ? [{ bureau, line }] : [];
  });
  // A band position, because the three bureaus' scales are not one scale.
  const positions = lines.map(({ bureau, line }) => {
    const bands = BUREAU_BANDS[bureau];
    const band = getBandForScore(bureau, line.entry.score);
    if (band) return bands.indexOf(band) / (bands.length - 1);
    return line.entry.score > bands[bands.length - 1]!.max ? 1 : 0;
  });
  const mean = positions.reduce((sum, p) => sum + p, 0) / positions.length;
  const word: EstimateWord = mean >= 0.8 ? 'Very strong' : mean >= 0.55 ? 'Strong' : mean >= 0.3 ? 'Fair' : 'Weak';
  const estimate = lines.length
    ? { word, bureaus: lines.map(l => BUREAU_NAMES[l.bureau]), date: lines.map(l => l.line.entry.date).sort()[0]! }
    : null;

  const signs: CreditSign[] = [];
  const sign = (key: string, tone: SignTone, text: string) => signs.push({ key, tone, text });
  if (use) {
    // Rounded, a little over the line would read as on it.
    const using = `Using ${toGoal > 0 && use.percent <= CREDIT_UTILISATION_THRESHOLD_PERCENT ? `just over ${CREDIT_UTILISATION_THRESHOLD_PERCENT}` : use.percent}% of your limits`;
    if (toGoal === 0) sign('use', 'good', `${using}, under the ${CREDIT_UTILISATION_THRESHOLD_PERCENT}% lenders like`);
    else sign('use', nearly(use) ? 'bad' : 'watch', `${using}. Pay off £${toGoal.toLocaleString('en-GB')} to get to ${CREDIT_UTILISATION_THRESHOLD_PERCENT}%`);
    use.cards
      .filter(c => nearly(c) || (toGoal === 0 && c.owed * 100 > c.limit * CREDIT_UTILISATION_THRESHOLD_PERCENT))
      .slice(0, 2)
      .forEach(c => sign(`card:${c.id}`, nearly(c) ? 'bad' : 'watch', nearly(c) ? `${c.name} is ${c.percent}% full` : `${c.name} alone is ${c.percent}% full`));
  }
  for (const a of open) if (a.type === 'checking' && a.balance < 0) sign(`overdrawn:${a.id}`, 'watch', `${a.name} is overdrawn`);
  if (age) {
    if (age.months >= OLD_YEARS * 12) sign('age', 'good', `Accounts are ${Math.floor(age.months / 12)} years old on average`);
    // With a first payment standing in, an account may be older than it looks.
    else if (age.months < YOUNG_YEARS * 12 && !age.atLeast) sign('age', 'watch', `Accounts are young, ${ageWords(age.months)} on average`);
  }
  if (opened >= MANY_NEW) sign('new', 'watch', `${opened} accounts opened in the last year`);
  else if (opened === 0 && aged.length > 0 && aged.every(a => known(a.openedOn))) sign('new', 'good', 'No new accounts in the last year');
  for (const { bureau, line } of lines) {
    const change = line.change ?? 0;
    if (change === 0 || (line.moved === 0 && Math.abs(change) < SCORE_MOVE)) continue;
    sign(`score:${bureau}`, change > 0 ? 'good' : 'watch', `${BUREAU_NAMES[bureau]} ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}${line.was ? `, now ${line.band}` : ''}`);
  }
  signs.sort((a, b) => TONES.indexOf(a.tone) - TONES.indexOf(b.tone));

  return { use, missing, toGoal, left, fullest, age, opened, estimate, signs };
}
