import { BUREAU_BANDS, type BureauKey } from '@/lib/finance/credit';
import type { CreditScoreEntry } from '@/lib/finance/types';

/** The least of the drawing a band at its edge gets, in percent: enough for its name to fit. */
const EDGE = 16;
const YEARS = 2;

export interface ScoreChart {
  /** One bureau's bands, bottom first, in percent of the drawing. */
  stripes: { name: string; bottom: number; height: number }[];
  /** Oldest first, in percent of the drawing. */
  points: { entry: CreditScoreEntry; x: number; y: number }[];
}

/** Where a bureau's last two years of scores sit among its own bands. Takes them oldest first. */
export function scoreChart(bureau: BureauKey, entries: readonly CreditScoreEntry[]): ScoreChart {
  const newest = entries[entries.length - 1];
  if (!newest) return { stripes: [], points: [] };
  const from = `${Number(newest.date.slice(0, 4)) - YEARS}${newest.date.slice(4)}`;
  const shown = entries.filter(e => e.date >= from);
  const bands = BUREAU_BANDS[bureau];
  const values = shown.map(e => e.score);
  const [least, most] = [Math.min(...values), Math.max(...values)];
  const room = Math.max(8, (most - least) * 0.08);
  let [low, high] = [least - room, most + room];
  const first = bands.findIndex(b => least <= b.max);
  const last = bands.filter(b => most >= b.min).length - 1;
  const bottomEnds = bands[first + 1]?.min;
  const topStarts = bands[last]!.min;
  // Making room at one end shrinks the other, so go round until both fit.
  for (let i = 0; i < 4; i++) {
    const need = ((high - low) * EDGE) / 100;
    if (bottomEnds !== undefined && bottomEnds > low) low = Math.min(low, bottomEnds - need);
    high = Math.max(high, topStarts + need);
  }
  // Never into the next band along: it would show as a sliver with no name.
  low = Math.max(bands[first]?.min ?? 0, low);
  high = Math.min(bands[last + 1]?.min ?? Math.max(bands[last]!.max, most), high);
  const at = (score: number) => ((score - low) / (high - low)) * 100;
  const day = (date: string) => Date.parse(date);
  const span = day(newest.date) - day(shown[0]!.date);
  return {
    stripes: bands.flatMap((band, i) => {
      const bottom = Math.max(0, at(band.min));
      const top = Math.min(100, at(bands[i + 1]?.min ?? (most > band.max ? band.max : high)));
      return top > bottom ? [{ name: band.name, bottom, height: top - bottom }] : [];
    }),
    points: shown.map(entry => ({ entry, x: span ? ((day(entry.date) - day(shown[0]!.date)) / span) * 100 : 100, y: at(entry.score) })),
  };
}
