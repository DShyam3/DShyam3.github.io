import type { FavouriteItem, WatchlistItem } from './WatchlistContext';
import {
  libraryShelf,
  matchesLibraryType,
  type LibraryType,
} from './library-state';
import { resolveWatchAvailability } from './subscriptions';
import {
  buildTasteProfiles,
  GENRE_NAMES,
  libraryTasteTitles,
  tasteGenres,
  tasteScore,
} from './taste-profile';

export type TonightDuration = 'any' | '60' | '90' | '120';

export const TONIGHT_DURATION_OPTIONS: readonly { key: TonightDuration; label: string; maxMinutes: number | null }[] = [
  { key: 'any', label: 'Any length', maxMinutes: null },
  { key: '60', label: '≤ 60m', maxMinutes: 60 },
  { key: '90', label: '≤ 90m', maxMinutes: 90 },
  { key: '120', label: '≤ 2h', maxMinutes: 120 },
];

export interface TonightPick {
  key: string;
  entityType: 'movie' | 'tv_show';
  entityId: number;
  item: WatchlistItem;
  kind: 'continue' | 'saved';
  nextEpisodeLabel: string | null;
  minutes: number | null;
  subscribedPlatform: string | null;
  reason: string;
  score: number;
}

export interface TonightSelection {
  picks: TonightPick[];
  totalCandidates: number;
}

const SNOOZE_STORAGE_KEY = 'watchlist-tonight-snooze-v1';
const SNOOZE_TTL_MS = 24 * 60 * 60 * 1000;

export function tonightItemKey(item: Pick<WatchlistItem, 'category' | 'id'>): string {
  return `${item.category === 'TV Shows' ? 'tv_show' : 'movie'}:${item.id}`;
}

export function readTonightSnoozes(now = Date.now()): Set<string> {
  try {
    const raw = localStorage.getItem(SNOOZE_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return new Set();
    const active = new Set<string>();
    const kept: Record<string, number> = {};
    let pruned = false;
    for (const [key, expiresAt] of Object.entries(parsed)) {
      if (typeof expiresAt === 'number' && expiresAt > now) {
        active.add(key);
        kept[key] = expiresAt;
      } else {
        pruned = true;
      }
    }
    if (pruned) {
      localStorage.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(kept));
    }
    return active;
  } catch {
    return new Set();
  }
}

export function snoozeForTonight(key: string, now = Date.now()): Set<string> {
  const next = readTonightSnoozes(now);
  next.add(key);
  try {
    const raw = localStorage.getItem(SNOOZE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const record: Record<string, number> = {};
    for (const k of next) {
      record[k] = k === key ? now + SNOOZE_TTL_MS : (parsed[k] ?? now + SNOOZE_TTL_MS);
    }
    localStorage.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Unavailable storage still keeps the in-memory snooze for this visit.
  }
  return next;
}

export function clearTonightSnoozes(): Set<string> {
  try {
    localStorage.removeItem(SNOOZE_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
  return new Set();
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Finds the next aired unwatched regular episode for a series and its runtime
 * (falling back to the show's median episode runtime when that episode lacks one).
 */
function nextEpisodeInfo(item: WatchlistItem, today: Date): { label: string | null; minutes: number | null } {
  const seasons = [...(item.seasons ?? [])]
    .filter((season) => season.season_number > 0)
    .sort((a, b) => a.season_number - b.season_number);

  const knownRuntimes: number[] = [];
  for (const season of seasons) {
    for (const ep of season.episodes ?? []) {
      if (ep.runtime != null && ep.runtime > 0) knownRuntimes.push(ep.runtime);
    }
  }
  const fallbackRuntime = median(knownRuntimes);

  const todayTime = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  for (const season of seasons) {
    const episodes = [...(season.episodes ?? [])].sort((a, b) => a.episode_number - b.episode_number);
    for (const ep of episodes) {
      if (ep.watched) continue;
      if (!ep.release_date) continue;
      const air = new Date(`${ep.release_date}T00:00:00`).getTime();
      if (!Number.isFinite(air) || air > todayTime) continue;
      const mins = ep.runtime != null && ep.runtime > 0 ? ep.runtime : fallbackRuntime;
      return {
        label: `S${season.season_number}E${ep.episode_number}`,
        minutes: mins,
      };
    }
  }
  return { label: null, minutes: null };
}

function qualityScore(item: WatchlistItem): { score: number; label: string | null } {
  const parts: number[] = [];
  let label: string | null = null;
  if (item.imdb_rating != null && item.imdb_rating > 0) {
    parts.push(item.imdb_rating / 10);
    label = `${item.imdb_rating.toFixed(1)} IMDb`;
  }
  if (item.rt_score != null && item.rt_score > 0) {
    parts.push(item.rt_score / 100);
    if (!label) label = `${item.rt_score}% RT`;
  }
  if (item.tmdb_rating != null && item.tmdb_rating > 0) {
    parts.push(item.tmdb_rating / 10);
    if (!label) label = `${item.tmdb_rating.toFixed(1)} TMDB`;
  }
  if (parts.length === 0) return { score: 0.5, label: null };
  return {
    score: parts.reduce((sum, value) => sum + value, 0) / parts.length,
    label,
  };
}

function topMatchedGenre(item: WatchlistItem, profile: ReturnType<typeof buildTasteProfiles>['movie']): string | null {
  let bestId: number | null = null;
  let bestWeight = 0;
  for (const id of tasteGenres(item.genre_ids)) {
    const w = profile.genre.get(id) ?? 0;
    if (w > bestWeight) {
      bestWeight = w;
      bestId = id;
    }
  }
  return bestId != null && bestWeight > 0.08 ? (GENRE_NAMES[bestId] ?? null) : null;
}

/**
 * Deterministic backlog recommender for `Today`: picks one in-progress series
 * to continue (when available) plus saved unwatched titles ranked by taste
 * profile, aggregate ratings, subscribed availability, and available time.
 */
export function pickForTonight({
  watchlist,
  favourites,
  subscribedPlatforms,
  type = 'all',
  maxMinutes = null,
  onlySubscribed = false,
  snoozedKeys = new Set<string>(),
  offset = 0,
  limit = 3,
  today = new Date(),
}: {
  watchlist: WatchlistItem[];
  favourites: FavouriteItem[];
  subscribedPlatforms: ReadonlySet<string> | null;
  type?: LibraryType;
  maxMinutes?: number | null;
  onlySubscribed?: boolean;
  snoozedKeys?: ReadonlySet<string>;
  offset?: number;
  limit?: number;
  today?: Date;
}): TonightSelection {
  const profiles = buildTasteProfiles(libraryTasteTitles(watchlist, favourites, subscribedPlatforms !== null));
  const hasSubs = subscribedPlatforms !== null && subscribedPlatforms.size > 0;

  const scoredContinue: TonightPick[] = [];
  const scoredSaved: TonightPick[] = [];

  for (const item of watchlist) {
    if (item.library_state === 'hidden' || item.library_state === 'stopped' || item.library_state === 'paused') {
      continue;
    }
    if (!matchesLibraryType(item, type)) continue;

    const shelf = libraryShelf(item, today);
    if (shelf !== 'Watching' && shelf !== 'To watch') continue;

    const key = tonightItemKey(item);
    if (snoozedKeys.has(key)) continue;

    const isShow = item.category === 'TV Shows';
    const epInfo = isShow ? nextEpisodeInfo(item, today) : { label: null, minutes: item.runtime && item.runtime > 0 ? item.runtime : null };
    if (isShow && !epInfo.label) continue;
    const minutes = epInfo.minutes;

    if (maxMinutes !== null && (minutes === null || minutes > maxMinutes)) {
      continue;
    }

    const availability = resolveWatchAvailability(item, subscribedPlatforms);
    const subscribedPlatform = availability.mode === 'subscribed' ? availability.platform : null;
    if (onlySubscribed && hasSubs && !subscribedPlatform) {
      continue;
    }

    const profile = isShow ? profiles.tv : profiles.movie;
    const taste = tasteScore(profile, {
      genre_ids: item.genre_ids ?? [],
      original_language: item.original_language ?? undefined,
      year: item.year,
    });
    const quality = qualityScore(item);
    const subBoost = subscribedPlatform ? 0.22 : 0;
    const score = taste * 0.5 + quality.score * 0.5 + subBoost;

    const reasonParts: string[] = [];
    if (shelf === 'Watching' && epInfo.label) {
      reasonParts.push(`Continue ${epInfo.label}`);
    }
    if (minutes != null) {
      reasonParts.push(minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60 ? `${minutes % 60}m` : ''}`.trim() : `${minutes}m`);
    }
    if (subscribedPlatform) {
      reasonParts.push(`On ${subscribedPlatform}`);
    } else if (availability.mode === 'default') {
      reasonParts.push(`On ${availability.platform}`);
    }
    if (quality.label) {
      reasonParts.push(quality.label);
    }
    const matchedGenre = topMatchedGenre(item, profile);
    if (matchedGenre && reasonParts.length < 4) {
      reasonParts.push(`Matches ${matchedGenre}`);
    }

    const pick: TonightPick = {
      key,
      entityType: isShow ? 'tv_show' : 'movie',
      entityId: Number(item.id),
      item,
      kind: shelf === 'Watching' ? 'continue' : 'saved',
      nextEpisodeLabel: epInfo.label,
      minutes,
      subscribedPlatform,
      reason: reasonParts.join(' · ') || (shelf === 'Watching' ? 'In progress' : 'In your watchlist'),
      score,
    };

    if (shelf === 'Watching') scoredContinue.push(pick);
    else scoredSaved.push(pick);
  }

  const byScore = (a: TonightPick, b: TonightPick) => b.score - a.score || a.item.title.localeCompare(b.item.title);
  scoredContinue.sort(byScore);
  scoredSaved.sort(byScore);

  const totalCandidates = scoredContinue.length + scoredSaved.length;
  if (totalCandidates === 0) return { picks: [], totalCandidates: 0 };

  // Build ordered pool: lead with up to one Watching pick per rotation window,
  // followed by ranked To Watch picks, then any remaining Watching picks.
  const ordered: TonightPick[] = [];
  if (scoredContinue.length > 0) {
    ordered.push(scoredContinue[0]);
  }
  ordered.push(...scoredSaved);
  if (scoredContinue.length > 1) {
    ordered.push(...scoredContinue.slice(1));
  }

  const count = Math.min(limit, ordered.length);
  const start = ordered.length > count ? (offset * count) % ordered.length : 0;
  const picks: TonightPick[] = [];
  for (let i = 0; i < count; i += 1) {
    picks.push(ordered[(start + i) % ordered.length]);
  }

  return { picks, totalCandidates };
}
