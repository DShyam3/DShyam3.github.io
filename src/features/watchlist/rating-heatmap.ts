import type { Season } from './useWatchlist';

export type RatingSource = 'imdb' | 'rt' | 'metascore' | 'tmdb' | 'mine';

export type RatingBandId =
  | 'absolute'
  | 'awesome'
  | 'great'
  | 'good'
  | 'average'
  | 'bad'
  | 'garbage'
  | 'unrated';

export interface RatingBand {
  id: RatingBandId;
  label: string;
  min: number;
  /** High-contrast cell background + foreground for both light and dark themes. */
  cellClass: string;
  /** Swatch dot for the compact legend. */
  dotClass: string;
}

/** Teal for the best, gold for the middle, claret for the worst: each step also
    changes in lightness, and every cell prints its score. */
export const RATING_BANDS: readonly RatingBand[] = [
  { id: 'absolute', label: 'Absolute Cinema', min: 9.5, cellClass: 'bg-[#17403d] text-[#f8ecd0]', dotClass: 'bg-[#17403d]' },
  { id: 'awesome', label: 'Awesome', min: 9.0, cellClass: 'bg-[#2c5c57] text-[#f8ecd0]', dotClass: 'bg-[#2c5c57]' },
  { id: 'great', label: 'Great', min: 8.0, cellClass: 'bg-[#85a89f] text-[#2d1d10]', dotClass: 'bg-[#85a89f]' },
  { id: 'good', label: 'Good', min: 7.0, cellClass: 'bg-[#dcb768] text-[#2d1d10]', dotClass: 'bg-[#dcb768]' },
  { id: 'average', label: 'Average', min: 6.0, cellClass: 'bg-[#b98532] text-[#2d1d10]', dotClass: 'bg-[#b98532]' },
  { id: 'bad', label: 'Bad', min: 5.0, cellClass: 'bg-[#9c4035] text-[#f8ecd0]', dotClass: 'bg-[#9c4035]' },
  { id: 'garbage', label: 'Garbage', min: 0, cellClass: 'bg-[#5c1512] text-[#f8ecd0]', dotClass: 'bg-[#5c1512]' },
];

export const UNRATED_BAND: RatingBand = {
  id: 'unrated',
  label: 'Unrated',
  min: -1,
  cellClass: 'bg-muted/45 text-muted-foreground',
  dotClass: 'bg-muted',
};

export function ratingBand(score: number | null | undefined, scale: 10 | 100 = 10): RatingBand {
  if (score == null || !Number.isFinite(score)) return UNRATED_BAND;
  const normalized = scale === 100 ? score / 10 : score;
  for (const band of RATING_BANDS) {
    if (normalized >= band.min) return band;
  }
  return RATING_BANDS[RATING_BANDS.length - 1];
}

export function formatHeatmapScore(score: number | null, source: RatingSource): string {
  if (score == null) return '—';
  if (source === 'rt') return `${Math.round(score)}%`;
  if (source === 'metascore') return `${Math.round(score)}`;
  return score.toFixed(1);
}

export function sourceScale(source: RatingSource): 10 | 100 {
  return source === 'rt' || source === 'metascore' ? 100 : 10;
}

export function defaultRatingSource(counts: Readonly<Record<RatingSource, number>>): RatingSource {
  if (counts.imdb > 0) return 'imdb';
  if (counts.rt > 0) return 'rt';
  if (counts.metascore > 0) return 'metascore';
  if (counts.tmdb > 0) return 'tmdb';
  if (counts.mine > 0) return 'mine';
  return 'imdb';
}

export interface EpisodeMatrixCell {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  releaseDate?: string;
  score: number | null;
  watched: boolean;
}

export interface RankedEntry {
  key: string;
  code: string;
  title: string;
  score: number;
  seasonNumber?: number;
  episodeNumber?: number;
}

export interface EpisodeMatrix {
  seasons: number[];
  maxEpisode: number;
  /** Keyed by `${seasonNumber}:${episodeNumber}`. */
  cells: ReadonlyMap<string, EpisodeMatrixCell>;
  seasonAverages: ReadonlyMap<number, number | null>;
  overallAverage: number | null;
  ratedCount: number;
  totalCount: number;
  sourceCounts: Record<RatingSource, number>;
  top3: RankedEntry[];
  bottom3: RankedEntry[];
}

const pickEpisodeScore = (
  ep: {
    imdb_rating?: number | null;
    rt_score?: number | null;
    metascore?: number | null;
    tmdb_rating?: number | null;
    personal_rating?: number | null;
  },
  source: RatingSource,
): number | null => {
  const raw =
    source === 'imdb' ? ep.imdb_rating
      : source === 'rt' ? ep.rt_score
        : source === 'metascore' ? ep.metascore
          : source === 'tmdb' ? ep.tmdb_rating
            : ep.personal_rating;
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

function pickTopAndBottom(ranked: RankedEntry[]): { top3: RankedEntry[]; bottom3: RankedEntry[] } {
  if (ranked.length === 0) return { top3: [], bottom3: [] };
  const byHigh = [...ranked].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const top3 = byHigh.slice(0, 3);
  if (ranked.length < 4) return { top3, bottom3: [] };
  const topKeys = new Set(top3.map((entry) => entry.key));
  const byLow = [...ranked]
    .filter((entry) => !topKeys.has(entry.key))
    .sort((a, b) => a.score - b.score || a.key.localeCompare(b.key))
    .slice(0, 3)
    // Order highest-to-lowest so Highest -> Lowest reads best to worst top-to-bottom.
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return { top3, bottom3: byLow };
}

/**
 * Builds the Season × Episode rating matrix, per-season averages, overall
 * average, and Top 3 / Bottom 3 episodes. Regular seasons come first in order,
 * followed by Specials (`season_number === 0`) when present.
 */
export function buildEpisodeMatrix(
  seasons: readonly Season[],
  source: RatingSource,
  visibleScore?: (seasonNumber: number, episodeNumber: number, watched: boolean) => boolean,
): EpisodeMatrix {
  const ordered = [...seasons]
    .filter((s) => s.season_number >= 0 && s.episodes.length > 0)
    .sort((a, b) => {
      if (a.season_number === 0) return 1;
      if (b.season_number === 0) return -1;
      return a.season_number - b.season_number;
    });

  const cells = new Map<string, EpisodeMatrixCell>();
  const seasonAverages = new Map<number, number | null>();
  const sourceCounts: Record<RatingSource, number> = { imdb: 0, rt: 0, metascore: 0, tmdb: 0, mine: 0 };
  const ranked: RankedEntry[] = [];
  let maxEpisode = 0;
  let sumAll = 0;
  let ratedCount = 0;
  let totalCount = 0;

  for (const season of ordered) {
    let seasonSum = 0;
    let seasonRated = 0;
    for (const ep of season.episodes) {
      totalCount += 1;
      if (ep.episode_number > maxEpisode) maxEpisode = ep.episode_number;
      if (typeof ep.imdb_rating === 'number' && Number.isFinite(ep.imdb_rating)) sourceCounts.imdb += 1;
      if (typeof ep.tmdb_rating === 'number' && Number.isFinite(ep.tmdb_rating)) sourceCounts.tmdb += 1;
      if (typeof ep.personal_rating === 'number' && Number.isFinite(ep.personal_rating)) sourceCounts.mine += 1;

      const score = !visibleScore || visibleScore(season.season_number, ep.episode_number, Boolean(ep.watched)) ? pickEpisodeScore(ep, source) : null;
      const cellKey = `${season.season_number}:${ep.episode_number}`;
      cells.set(cellKey, {
        seasonNumber: season.season_number,
        episodeNumber: ep.episode_number,
        title: ep.title || `Episode ${ep.episode_number}`,
        releaseDate: ep.release_date,
        score,
        watched: Boolean(ep.watched),
      });

      if (score != null) {
        seasonSum += score;
        seasonRated += 1;
        sumAll += score;
        ratedCount += 1;
        ranked.push({
          key: `${String(season.season_number === 0 ? 999 : season.season_number).padStart(3, '0')}:${String(ep.episode_number).padStart(3, '0')}`,
          code: season.season_number === 0 ? `SP${ep.episode_number}` : `S${season.season_number}E${ep.episode_number}`,
          title: ep.title || `Episode ${ep.episode_number}`,
          score,
          seasonNumber: season.season_number,
          episodeNumber: ep.episode_number,
        });
      }
    }
    seasonAverages.set(season.season_number, seasonRated > 0 ? round1(seasonSum / seasonRated) : null);
  }

  const { top3, bottom3 } = pickTopAndBottom(ranked);
  return {
    seasons: ordered.map((s) => s.season_number),
    maxEpisode,
    cells,
    seasonAverages,
    overallAverage: ratedCount > 0 ? round1(sumAll / ratedCount) : null,
    ratedCount,
    totalCount,
    sourceCounts,
    top3,
    bottom3,
  };
}

export interface FranchiseRatingInput {
  key: string;
  index: number;
  title: string;
  year: string | null;
  watched: boolean;
  imdb_rating?: number | null;
  rt_score?: number | null;
  metascore?: number | null;
  tmdb_rating?: number | null;
  personal_rating?: number | null;
}

export interface FranchiseRatingRow {
  key: string;
  index: number;
  title: string;
  year: string | null;
  watched: boolean;
  score: number | null;
}

export interface FranchiseRatingsSummary {
  items: FranchiseRatingRow[];
  average: number | null;
  ratedCount: number;
  totalCount: number;
  sourceCounts: Record<RatingSource, number>;
  top3: RankedEntry[];
  bottom3: RankedEntry[];
}

/**
 * Builds the rating strip, average, and Top 3 / Bottom 3 instalments for a
 * film series, universe, or TV franchise.
 */
export function buildFranchiseRatings(
  entries: readonly FranchiseRatingInput[],
  source: RatingSource,
): FranchiseRatingsSummary {
  const sourceCounts: Record<RatingSource, number> = { imdb: 0, rt: 0, metascore: 0, tmdb: 0, mine: 0 };
  const items: FranchiseRatingRow[] = [];
  const ranked: RankedEntry[] = [];
  let sum = 0;
  let ratedCount = 0;

  for (const entry of entries) {
    if (typeof entry.imdb_rating === 'number' && Number.isFinite(entry.imdb_rating)) sourceCounts.imdb += 1;
    if (typeof entry.rt_score === 'number' && Number.isFinite(entry.rt_score)) sourceCounts.rt += 1;
    if (typeof entry.metascore === 'number' && Number.isFinite(entry.metascore)) sourceCounts.metascore += 1;
    if (typeof entry.tmdb_rating === 'number' && Number.isFinite(entry.tmdb_rating)) sourceCounts.tmdb += 1;
    if (typeof entry.personal_rating === 'number' && Number.isFinite(entry.personal_rating)) sourceCounts.mine += 1;
    const score = pickEpisodeScore(entry, source);
    items.push({
      key: entry.key,
      index: entry.index,
      title: entry.title,
      year: entry.year,
      watched: entry.watched,
      score,
    });
    if (score != null) {
      sum += score;
      ratedCount += 1;
      ranked.push({
        key: `${String(entry.index).padStart(4, '0')}:${entry.key}`,
        code: `#${entry.index}`,
        title: entry.title,
        score,
      });
    }
  }

  const { top3, bottom3 } = pickTopAndBottom(ranked);
  return {
    items,
    average: ratedCount > 0 ? (sourceScale(source) === 100 ? Math.round(sum / ratedCount) : round1(sum / ratedCount)) : null,
    ratedCount,
    totalCount: entries.length,
    sourceCounts,
    top3,
    bottom3,
  };
}
