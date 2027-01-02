import { discoveryKey, mediaOf, type DiscoveryMedia } from './discovery-key';
import type { FavouriteItem, WatchlistItem } from './watchlist-types';
import { libraryShelf, libraryStatus, nextAirDate, type LibraryType } from './library-state';
import { avoidedGenres, effectiveRating, recentWatchWeight, SEEN_STATUSES, type TasteProfile } from './taste-profile';
import { preferredCreditSeeds } from './credit-seeds';
import { tmdbIdsOf } from './title-ref';
import type { TMDBSearchItem } from './tmdb-types';
import { languageDisplayName } from './language-groups';

export interface DiscoverySeed {
  id: number;
  media: DiscoveryMedia;
  title: string;
  reason: string;
  /** Titles one page may show from it; see `SEED_LIMITS`. */
  limit: number;
  /** Seen or part-seen, so what it points to may be seen too (`likelySeenConsensus`). */
  seen: boolean;
}
export interface DiscoveryItem extends TMDBSearchItem {
  media: DiscoveryMedia;
  reason: string;
  kind: 'recommendation' | 'upcoming';
  /** The seed a recommendation came from, so one seed cannot fill a page. */
  seedKey?: string;
  /** A tile-length reason, "Like Arcane"; `reason` is the full sentence. */
  shortReason?: string;
  /** Personal evidence shown only in the open inspector. */
  detailReason?: string;
  /** A well-loved title outside the usual genres (wildcards.ts), not a seed's. */
  wildcard?: boolean;
}
/** Where Discover's suggestions come from: one tmdb-proxy call. */
export interface DiscoverySource {
  endpoint: string;
  params: Record<string, string>;
  media: DiscoveryMedia;
  reason: string;
  kind: DiscoveryItem['kind'];
  seedKey?: string;
  shortReason?: string;
  wildcard?: boolean;
}
export const discoveryDate = (item: DiscoveryItem) => item.release_date || item.first_air_date || '';

/** How many seeds one page of suggestions asks TMDB about. */
export const SEEDS_PER_PAGE = 4;
/** The strong-signal seeds that rotate week to week; weaker ones follow. */
const ROTATING_POOL = 24;

/**
 * Titles one page may show from a seed, by how much it says about taste: a
 * favourite or a 9 and up most, anything seen the usual four, a title only
 * saved two (a backlog of hundreds says little until it is watched).
 */
export const SEED_LIMITS = { loved: 6, seen: 4, saved: 2 } as const;
const seedLimit = (loved: boolean, seen: boolean) => (loved ? SEED_LIMITS.loved : seen ? SEED_LIMITS.seen : SEED_LIMITS.saved);
/** Rated, or seen or part-seen by its status: a rating is only given to what was watched. */
const seenInLibrary = (item: WatchlistItem, today: Date, rating: number | null) => rating != null || SEEN_STATUSES.has(libraryStatus(item, today));
const ratingReason = (item: WatchlistItem) => item.personal_rating == null
  ? `Because you rated seasons of ${item.title} highly`
  : `Because you rated ${item.title} ${item.personal_rating}/10`;
/** Hidden, stopped and low-scored titles are never seeds. */
const usableSeed = (item: WatchlistItem, rating: number | null) =>
  Boolean(item.tmdb_id) && item.library_state !== 'hidden' && item.library_state !== 'stopped'
  && (rating == null || rating >= 6);
const favouriteKeysOf = (favourites: FavouriteItem[]) =>
  new Set(favourites.flatMap((item) => (item.tmdb_id ? [discoveryKey(item.media_type, item.tmdb_id)] : [])));

/** Whole weeks since the epoch, so the rotation turns over every week. */
export const weekIndex = (today: Date) => Math.floor(today.getTime() / (7 * 24 * 60 * 60 * 1000));

/**
 * Every title worth asking TMDB "more like this" about. Four signals --
 * high personal scores, favourites newest first, recent watches and shows in
 * progress -- take turns, so no one signal (101 favourites, say) fills every
 * page. Saved titles not out yet follow (soonest first), then the rest of
 * the library, seen before only saved. Hidden, stopped and low-scored titles
 * are never seeds. Each seed carries its `SEED_LIMITS` share.
 *
 * The strong part of the list rotates weekly, so the first page differs from
 * week to week; paging on walks the whole list. Saved titles not out yet
 * come after the four signals: an unreleased title has few TMDB
 * recommendations yet.
 */
export function discoverySeeds(
  watchlist: WatchlistItem[],
  favourites: FavouriteItem[],
  today = new Date(),
  type: LibraryType = 'all',
): DiscoverySeed[] {
  const ratings = new Map<WatchlistItem, number>();
  const blocked = new Set<string>();
  const usable = watchlist.filter((item) => {
    if (!item.tmdb_id || (type !== 'all' && mediaOf(item) !== type)) return false;
    const rating = effectiveRating(item);
    if (rating != null) ratings.set(item, rating);
    if (usableSeed(item, rating)) return true;
    blocked.add(discoveryKey(mediaOf(item), item.tmdb_id));
    return false;
  });
  const favouriteKeys = favouriteKeysOf(favourites);
  // Once per title: status walks a series' episodes, and the sort below asks often.
  const status = new Map(usable.map((item) => [item, libraryStatus(item, today)]));
  const seenOf = new Set(usable.filter((item) => ratings.has(item) || SEEN_STATUSES.has(status.get(item)!)));
  const seed = (item: WatchlistItem, reason: string): DiscoverySeed => {
    const seen = seenOf.has(item);
    const loved = favouriteKeys.has(discoveryKey(mediaOf(item), item.tmdb_id!)) || (ratings.get(item) ?? 0) >= 9;
    return { id: item.tmdb_id!, media: mediaOf(item), title: item.title, reason, limit: seedLimit(loved, seen), seen };
  };

  const hasFranchise = (item: WatchlistItem) => item.collection_id != null || Boolean(item.franchise);

  const rated = usable
    .filter((item) => (ratings.get(item) ?? 0) >= 8)
    .sort((a, b) => ratings.get(b)! - ratings.get(a)! || Number(hasFranchise(b)) - Number(hasFranchise(a)) || a.title.localeCompare(b.title))
    .map((item) => seed(item, ratingReason(item)));
  const favoured = favourites
    .filter((item) => (type === 'all' || item.media_type === type) && item.tmdb_id && !blocked.has(discoveryKey(item.media_type, item.tmdb_id)))
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '') || a.title.localeCompare(b.title))
    .map((item): DiscoverySeed => ({ id: item.tmdb_id!, media: item.media_type, title: item.title, reason: `Because you favourited ${item.title}`, limit: SEED_LIMITS.loved, seen: true }));
  const dated = usable
    .filter((item) => item.watched_at)
    .sort((a, b) => (b.watched_at ?? '').localeCompare(a.watched_at ?? '') || Number(hasFranchise(b)) - Number(hasFranchise(a)));
  const recent = dated.map((item) => seed(item, `Because you watched ${item.title}`));
  const watching = usable
    // Any started show with episodes in play: mid-season, kept up with, or
    // between seasons on To watch.
    .filter((item) => ['Watching', 'Between seasons'].includes(status.get(item)!))
    .sort((a, b) => Number(hasFranchise(b)) - Number(hasFranchise(a)) || a.title.localeCompare(b.title))
    .map((item) => seed(item, `Because you’re watching ${item.title}`));
  const awaited = usable
    // New titles only: a caught-up series' dated return also sits on
    // Upcoming, but it is not what "waiting for" means here.
    .filter((item) => !seenOf.has(item) && libraryShelf(item, today) === 'Upcoming')
    .map((item) => ({ item, date: nextAirDate(item, today) ?? '9999' }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.item.title.localeCompare(b.item.title))
    .map(({ item }) => seed(item, `Because you’re waiting for ${item.title}`));
  const saved = [...usable]
    .sort((a, b) => Number(seenOf.has(b)) - Number(seenOf.has(a)) || Number(hasFranchise(b)) - Number(hasFranchise(a)) || a.title.localeCompare(b.title))
    .map((item) => seed(item, `Based on ${item.title} in your library`));

  const seen = new Set<string>();
  const ordered = [...takeTurns([rated, favoured, recent, watching]), ...awaited, ...saved].filter((item) => {
    const key = discoveryKey(item.media, item.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const strong = ordered.slice(0, ROTATING_POOL);
  if (strong.length === 0) return ordered;
  const offset = (weekIndex(today) * SEEDS_PER_PAGE) % strong.length;
  const rotated = [...strong.slice(offset), ...strong.slice(0, offset), ...ordered.slice(ROTATING_POOL)];
  // Keep one current watch in the first batch even when the weekly rotation passes it.
  const latest = dated.find(item => recentWatchWeight(item, status.get(item)!, today, ratings.get(item) ?? null) > 0);
  if (latest) {
    const index = rotated.findIndex(s => s.media === mediaOf(latest) && s.id === latest.tmdb_id);
    if (index >= SEEDS_PER_PAGE) {
      const [current] = rotated.splice(index, 1);
      rotated.splice(SEEDS_PER_PAGE - 1, 0, current);
    }
  }
  if (rotated.length > SEEDS_PER_PAGE) {
    const preferred = preferredCreditSeeds(usable, favouriteKeys, seenOf, ratings);
    const matches = preferred.size ? rotated.filter(s => preferred.has(discoveryKey(s.media, s.id))) : [];
    if (matches.length && rotated.indexOf(matches[0]) >= SEEDS_PER_PAGE) {
      const pick = matches[Math.abs(weekIndex(today)) % matches.length];
      const last = rotated[SEEDS_PER_PAGE - 1];
      const slot = latest && last.media === mediaOf(latest) && last.id === latest.tmdb_id ? SEEDS_PER_PAGE - 2 : SEEDS_PER_PAGE - 1;
      rotated.splice(rotated.indexOf(pick), 1);
      const [displaced] = rotated.splice(slot, 1, pick);
      rotated.splice(SEEDS_PER_PAGE, 0, displaced);
    }
  }
  return rotated;
}

/** One from each list in turn, keeping each list's own order. */
export function takeTurns<T>(lists: readonly (readonly T[])[]): T[] {
  const result: T[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let index = 0; index < longest; index++) {
    for (const list of lists) if (index < list.length) result.push(list[index]);
  }
  return result;
}

/**
 * Likely seen's widely watched pool reads TMDB's most-voted titles, films and
 * series apart: the top pages, which rotate weekly, and the pages below them.
 * A large library already holds nearly every title on the top pages, so the
 * pool takes turns between the two from its first page, then walks the rest.
 */
export const LIKELY_SEEN_TOP_PAGES = 15;
/** The pool's last TMDB page: the top 1,000, still titles with thousands of votes. */
export const LIKELY_SEEN_POOL_PAGES = 50;

/**
 * The TMDB page the pool's `index`th page reads (0-based). Even indices walk
 * the top pages from the week's start, odd ones the deeper pages from theirs;
 * once the top pages are spent, the deeper ones carry on alone. Every page
 * from 1 to `LIKELY_SEEN_POOL_PAGES` is read once.
 */
export function likelySeenTmdbPage(index: number, week: number): number {
  const top = LIKELY_SEEN_TOP_PAGES;
  const deep = LIKELY_SEEN_POOL_PAGES - top;
  const topStart = ((week % top) + top) % top;
  const deepStart = ((week % deep) + deep) % deep;
  const deepPage = (n: number) => top + 1 + ((deepStart + n) % deep);
  if (index < 2 * top) {
    return index % 2 === 0 ? 1 + ((topStart + index / 2) % top) : deepPage((index - 1) / 2);
  }
  return deepPage(index - top);
}

/** A language's least share of a taste profile before Likely seen reads its most-voted titles. */
export const LIKELY_SEEN_LANGUAGE_MIN_SHARE = 0.03;

/**
 * The language, other than English, whose most-voted titles Likely seen also
 * reads: the profile's strongest, if it holds `LIKELY_SEEN_LANGUAGE_MIN_SHARE`
 * of it. English needs no pool of its own, since the most-voted titles are
 * mostly English already; `xx` is TMDB's "no language". Ties go to the
 * earlier code.
 */
export function likelySeenLanguage(language: ReadonlyMap<string, number>): string | null {
  let best: string | null = null;
  let bestShare = LIKELY_SEEN_LANGUAGE_MIN_SHARE;
  for (const [code, share] of language) {
    if (code === 'en' || code === 'xx' || share < bestShare || (share === bestShare && best !== null && code > best)) continue;
    best = code;
    bestShare = share;
  }
  return best;
}

export type LikelySeenLanguages = Readonly<Record<DiscoveryMedia, string | null>>;
/** Pool pages that also read the taste profile's language's most-voted titles: its top 60. */
export const LIKELY_SEEN_LANGUAGE_PAGES = 3;
/**
 * A language's most-voted titles run out of votes quickly: below this, a
 * title is not one most people who watch that language would know.
 */
export const LIKELY_SEEN_LANGUAGE_MIN_VOTES = 100;
const LIKELY_SEEN_LANGUAGE_KEY = 'likely-seen:language';

/**
 * One page of Likely seen's widely watched pool: TMDB's most-voted released
 * films and series on the page `likelySeenTmdbPage` picks and, for the first
 * `LIKELY_SEEN_LANGUAGE_PAGES`, the most-voted in the language other than
 * English the taste profile leans to, films and series apart
 * (`likelySeenLanguage`). Two calls, or up to four with a language.
 */
export function likelySeenPoolSources(
  index: number,
  week: number,
  today: string,
  languages: LikelySeenLanguages,
): DiscoverySource[] {
  const released = (media: DiscoveryMedia) => (media === 'movie' ? { 'release_date.lte': today } : { 'first_air_date.lte': today });
  const page = String(likelySeenTmdbPage(index, week));
  const sources: DiscoverySource[] = (['movie', 'tv'] as const).map((media) => ({
    endpoint: `discover/${media}`,
    params: { ...released(media), sort_by: 'vote_count.desc', include_adult: 'false', page },
    media,
    reason: 'Widely watched on TMDB — have you seen this already?',
    shortReason: 'Widely watched',
    kind: 'recommendation' as const,
  }));
  if (index >= LIKELY_SEEN_LANGUAGE_PAGES) return sources;
  for (const media of ['movie', 'tv'] as const) {
    const language = languages[media];
    if (!language) continue;
    const name = languageDisplayName(language);
    sources.push({
      endpoint: `discover/${media}`,
      params: {
        ...released(media),
        with_original_language: language,
        'vote_count.gte': String(LIKELY_SEEN_LANGUAGE_MIN_VOTES),
        sort_by: 'vote_count.desc',
        include_adult: 'false',
        page: String(index + 1),
      },
      media,
      reason: `One of the most watched ${name} ${media === 'movie' ? 'films' : 'series'} on TMDB — have you seen it already?`,
      shortReason: `Widely watched · ${name}`,
      kind: 'recommendation',
      seedKey: LIKELY_SEEN_LANGUAGE_KEY,
    });
  }
  return sources;
}

/**
 * A pool page's titles for one view, in grid order: its most-voted titles
 * take turns with its language's, and in All each takes turns between films
 * and series. With `score`, each sub-pool is ordered best taste fit first
 * (ties keep TMDB's vote-count order).
 */
export function likelySeenPoolPageItems(
  items: readonly DiscoveryItem[],
  type: LibraryType,
  score?: (item: DiscoveryItem) => number,
): DiscoveryItem[] {
  const shown = items.filter((item) => type === 'all' || item.media === type);
  const rank = (list: DiscoveryItem[]) => (
    score
      ? list
        .map((item, index) => ({ item, index, fit: score(item) }))
        .sort((a, b) => b.fit - a.fit || a.index - b.index)
        .map(({ item }) => item)
      : list
  );
  const arrange = (list: DiscoveryItem[]) => (type === 'all' ? interleaveUpcoming(list, score) : rank(list));
  return takeTurns([
    arrange(shown.filter((item) => item.seedKey !== LIKELY_SEEN_LANGUAGE_KEY)),
    arrange(shown.filter((item) => item.seedKey === LIKELY_SEEN_LANGUAGE_KEY)),
  ]);
}

/**
 * Whether Likely seen is still paging its pool for a share of FOR YOU short
 * of `target`: a page on its way (which can wait a minute for Discover's
 * share of calls), or an automatic one still to ask for. Never past those:
 * with a large library a whole run of pool pages can curate down to nothing,
 * and walking it would hold up the recommendations' calls.
 */
export function likelySeenStillPaging(state: {
  ready: boolean;
  shown: number;
  target: number;
  libraryLoading: boolean;
  failed: boolean;
  fetchingNext: boolean;
  hasNext: boolean;
  autoPagesLeft: number;
}): boolean {
  if (!state.ready || state.shown >= state.target || state.libraryLoading || state.failed) return false;
  return state.fetchingNext || (state.hasNext && state.autoPagesLeft > 0);
}

export const MAX_SUGGESTIONS_PER_SEED = 4;
/** Wildcards on one page of suggestions for one media: a few, not a seed's share. */
export const WILDCARDS_PER_PAGE = 2;

/**
 * Round-robin across seeds, keeping each seed's own order, and capping each
 * non-filler seed so one prolific show cannot dominate the grid. A page's
 * wildcards are one more turn, capped at `WILDCARDS_PER_PAGE`.
 */
export function interleaveBySeed(
  items: DiscoveryItem[],
  maxPerSeed: number | ((seedKey: string) => number) = MAX_SUGGESTIONS_PER_SEED,
): DiscoveryItem[] {
  const groups = new Map<string, DiscoveryItem[]>();
  for (const item of items) {
    const key = item.seedKey ?? '';
    const existing = groups.get(key);
    if (existing) {
      const cap = item.wildcard ? WILDCARDS_PER_PAGE : typeof maxPerSeed === 'number' ? maxPerSeed : maxPerSeed(key);
      if (key.startsWith('filler:') || cap <= 0 || existing.length < cap) {
        existing.push(item);
      }
    } else {
      groups.set(key, [item]);
    }
  }
  const queues = [...groups.values()];
  const total = queues.reduce((sum, q) => sum + q.length, 0);
  const result: DiscoveryItem[] = [];
  for (let index = 0; result.length < total; index++) {
    for (const queue of queues) if (queue[index]) result.push(queue[index]);
  }
  return result;
}

/**
 * Drops known titles (in the library, favourited, dismissed), then caps and
 * interleaves by seed as `interleaveBySeed` does. Capping first would let a
 * seed's four be four known titles, and with a large library whole pages came
 * to nothing. With `score`, each seed's titles are ordered best first before
 * the cap, so a seed offers its four best fits rather than TMDB's first four;
 * seeds keep their turns, and ties keep TMDB's order. Wildcards keep TMDB's
 * order, most voted first: they are chosen for being outside the profile, so
 * ranking them by it would pick the ones nearest the usual genres.
 */
export function interleaveFreshBySeed(
  items: DiscoveryItem[],
  known: ReadonlySet<string>,
  score?: (item: DiscoveryItem) => number,
  /** Each seed's share (its `limit`); four when not given. */
  limitOf?: (seedKey: string) => number,
  /** Titles already shown from each source before all credits arrived. */
  shownBySeed?: ReadonlyMap<string, ReadonlySet<number>>,
): DiscoveryItem[] {
  const fresh = items.filter((item) => !known.has(discoveryKey(item.media, item.id)));
  if (!score) return interleaveBySeed(fresh, limitOf);
  const seedOrder = new Map<string, number>();
  for (const item of fresh) if (!seedOrder.has(item.seedKey ?? '')) seedOrder.set(item.seedKey ?? '', seedOrder.size);
  const ranked = fresh
    .map((item, index) => {
      const key = item.seedKey ?? '';
      const fit = item.wildcard ? 0 : shownBySeed?.get(key)?.has(item.id) ? Infinity : score(item);
      return { item, index, seed: seedOrder.get(key)!, fit };
    })
    .sort((a, b) => a.seed - b.seed || b.fit - a.fit || a.index - b.index)
    .map(({ item }) => item);
  return interleaveBySeed(ranked, limitOf);
}

/**
 * Orders items by when each key was first seen, oldest first, and records new
 * keys in `seen` as they turn up. A list that fills in as pages load then only
 * grows at its end: nothing already on screen moves.
 */
export function keepFirstSeenOrder<T>(items: readonly T[], keyOf: (item: T) => string, seen: Map<string, number>, limit = items.length): T[] {
  // Unseen items retain their latest ranking until a place opens on screen.
  const ordered = [...items].sort((a, b) => (seen.get(keyOf(a)) ?? seen.size) - (seen.get(keyOf(b)) ?? seen.size));
  const shown = limit < ordered.length ? ordered.slice(0, limit) : ordered;
  for (const item of shown) {
    const key = keyOf(item);
    if (!seen.has(key)) seen.set(key, seen.size);
  }
  return shown;
}

/** Start with one match per source. If a source stalls, use the already ranked and capped matches. */
export function previewRecommendations(
  recommendations: readonly DiscoveryItem[],
  seen: Map<string, number>,
  fillTo?: number,
): DiscoveryItem[] {
  const keyOf = (item: DiscoveryItem) => discoveryKey(item.media, item.id);
  const preview = recommendations.filter((item) => seen.has(keyOf(item)));
  if (fillTo) return keepFirstSeenOrder(recommendations, keyOf, seen, Math.max(fillTo, preview.length));
  const sources = new Set(preview.map((item) => item.seedKey));
  for (const item of recommendations) {
    if (preview.length >= 4) break;
    if (seen.has(keyOf(item)) || (item.seedKey && sources.has(item.seedKey))) continue;
    sources.add(item.seedKey);
    preview.push(item);
  }
  return keepFirstSeenOrder(preview, keyOf, seen);
}

/** Lead with three matches for each Likely seen title, keeping existing tiles in place. */
export function forYouTiles(
  recommendations: readonly DiscoveryItem[],
  likelySeen: readonly DiscoveryItem[],
  seen: Map<string, number>,
): DiscoveryItem[] {
  const keyOf = (item: DiscoveryItem) => discoveryKey(item.media, item.id);
  // A whole page can have just one seed left after filtering. Take turns
  // across loaded pages too, leaving wildcards and current picks in place.
  const fixed = (item: DiscoveryItem) => item.wildcard || item.seedKey?.startsWith('current:');
  const matches = interleaveBySeed(recommendations.filter((item) => !fixed(item)), Infinity);
  let next = 0;
  const mixed = recommendations.map((item) => fixed(item) ? item : matches[next++]);
  const tiles: DiscoveryItem[] = [];
  for (let i = 0; i < likelySeen.length; i++) {
    tiles.push(...mixed.slice(i * 3, i * 3 + 3), likelySeen[i]);
  }
  tiles.push(...mixed.slice(likelySeen.length * 3));
  return keepFirstSeenOrder(tiles, keyOf, seen);
}

/** A library title as it stood, to spot what was logged since. */
export interface LoggedState { seen: boolean; rating: number | null }

export function loggedStates(watchlist: WatchlistItem[], today = new Date()): Map<string, LoggedState> {
  return new Map(watchlist.flatMap((item) => {
    if (!item.tmdb_id) return [];
    const rating = effectiveRating(item);
    return [[discoveryKey(mediaOf(item), item.tmdb_id), { seen: seenInLibrary(item, today, rating), rating }] as const];
  }));
}

/**
 * Titles logged since `before`: seen for the first time (added as seen
 * included), or rated 8 and up. FOR YOU asks TMDB about each at once, so
 * logging something answers with more like it rather than waiting for the
 * next load. Never a hidden, stopped or low-scored title.
 */
export function justLoggedSeeds(
  before: ReadonlyMap<string, LoggedState>,
  watchlist: WatchlistItem[],
  favourites: FavouriteItem[],
  today = new Date(),
): DiscoverySeed[] {
  const favouriteKeys = favouriteKeysOf(favourites);
  return watchlist.flatMap((item): DiscoverySeed[] => {
    const rating = effectiveRating(item);
    if (!usableSeed(item, rating)) return [];
    const key = discoveryKey(mediaOf(item), item.tmdb_id!);
    const was = before.get(key);
    const rated = (rating ?? 0) >= 8 && (was?.rating ?? 0) < 8;
    // `was?.seen` first: a series' seen check walks every episode.
    if (!rated && (was?.seen || !seenInLibrary(item, today, rating))) return [];
    return [{
      id: item.tmdb_id!,
      media: mediaOf(item),
      title: item.title,
      reason: rated ? ratingReason(item) : `Because you just watched ${item.title}`,
      limit: seedLimit(favouriteKeys.has(key) || (rating ?? 0) >= 9, true),
      seen: true,
    }];
  });
}

/** A tile kept on screen after its title has left the list. */
export interface HeldTile<T> {
  item: T;
  /** The keys of the tiles before it when it was held, nearest last. */
  after: readonly string[];
}

/**
 * `items` with each held tile that has left them put back after the nearest
 * tile that was before it and is still shown (first if none is), so a title
 * logged with Seen it stays where it was while it offers the rating, and
 * the list closes up around it as it would around any tile. Held tiles go
 * back nearest the start first, so one can follow another. One still in
 * `items` is not doubled.
 */
export function keepHeldInPlace<T>(items: readonly T[], held: readonly HeldTile<T>[], keyOf: (item: T) => string): T[] {
  const out = [...items];
  const present = new Set(items.map(keyOf));
  for (const { item, after } of [...held].sort((a, b) => a.after.length - b.after.length)) {
    const key = keyOf(item);
    if (present.has(key)) continue;
    const position = new Map(out.map((candidate, index) => [keyOf(candidate), index]));
    let at = 0;
    for (let index = after.length - 1; index >= 0; index -= 1) {
      const found = position.get(after[index]);
      if (found !== undefined) { at = found + 1; break; }
    }
    out.splice(at, 0, item);
    present.add(key);
  }
  return out;
}

/** One wildcard for every this many other suggestions on screen; see `admitWildcards`. */
export const SUGGESTIONS_PER_WILDCARD = 5;

/**
 * Keeps wildcards to a few places in a list: a new one comes in only while
 * there are `SUGGESTIONS_PER_WILDCARD` other titles in the list for every
 * wildcard in it. A large library already holds most of what seeds suggest,
 * while a page's wildcards are rarely in it, so without this they would fill
 * the grid. A title already shown (`seen`, as `keepFirstSeenOrder` keeps it)
 * always stays, so answering one tile never takes another away, even one
 * that came back as a wildcard after first showing as a seed's suggestion.
 * New wildcards come in in the list's order.
 */
export function admitWildcards<T extends { wildcard?: boolean }>(
  items: readonly T[],
  keyOf: (item: T) => string,
  seen: ReadonlyMap<string, number>,
): T[] {
  let others = 0;
  let shown = 0;
  for (const item of items) {
    if (!item.wildcard) others += 1;
    else if (seen.has(keyOf(item))) shown += 1;
  }
  let room = Math.floor(others / SUGGESTIONS_PER_WILDCARD) - shown;
  return items.filter((item) => {
    if (!item.wildcard || seen.has(keyOf(item))) return true;
    if (room <= 0) return false;
    room -= 1;
    return true;
  });
}

/**
 * How many film collections with something unanswered FOR YOU needs
 * before it can stop checking older ones. Films and series
 * take turns on screen, a film first, so in All at least half the cards are
 * films whenever there are enough, however many spin-off groups there are.
 */
export function filmGroupsNeeded(type: LibraryType, target: number, seriesGroups: number): number {
  if (type === 'tv') return 0;
  if (type === 'movie') return target;
  return Math.max(target - seriesGroups, Math.ceil(target / 2));
}

/** Titles never to suggest: in the library, favourited, or turned down (`hidden`). */
export function knownDiscoveryKeys(
  watchlist: WatchlistItem[],
  favourites: FavouriteItem[],
  hidden: ReadonlySet<string>,
): Set<string> {
  return new Set([
    ...hidden,
    ...watchlist.flatMap((item) => tmdbIdsOf(item).map((id) => discoveryKey(mediaOf(item), id))),
    ...favourites.filter((item) => item.tmdb_id).map((item) => discoveryKey(item.media_type, item.tmdb_id!)),
  ]);
}

/** Identity always includes media type: TMDB film/show IDs can collide. */
export function curateDiscovery(
  items: DiscoveryItem[],
  watchlist: WatchlistItem[],
  favourites: FavouriteItem[],
  hidden: ReadonlySet<string>,
  excludedKeys?: ReadonlySet<string>,
): DiscoveryItem[] {
  const seen = knownDiscoveryKeys(watchlist, favourites, hidden);
  for (const key of excludedKeys ?? []) seen.add(key);
  return items.filter((item) => {
    const key = discoveryKey(item.media, item.id);
    if (!Number.isInteger(item.id) || item.id <= 0 || !(item.title || item.name) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface UpcomingFranchiseSource {
  name: string;
  entries: {
    mediaType: DiscoveryMedia;
    tmdbId: number;
    title: string;
    releaseDate: string | null;
    posterPath: string | null;
  }[];
}

/**
 * Turns dated future instalments from the user's film collections and TV
 * franchises into high-priority Coming soon items, sorted soonest first.
 */
export function franchiseUpcomingItems(
  sources: UpcomingFranchiseSource[],
  todayIso: string,
): DiscoveryItem[] {
  const seen = new Set<string>();
  const items: DiscoveryItem[] = [];
  for (const source of sources) {
    for (const entry of source.entries) {
      if (!entry.releaseDate || entry.releaseDate <= todayIso) continue;
      const key = discoveryKey(entry.mediaType, entry.tmdbId);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: entry.tmdbId,
        media: entry.mediaType,
        title: entry.mediaType === 'movie' ? entry.title : undefined,
        name: entry.mediaType === 'tv' ? entry.title : undefined,
        release_date: entry.mediaType === 'movie' ? entry.releaseDate : undefined,
        first_air_date: entry.mediaType === 'tv' ? entry.releaseDate : undefined,
        poster_path: entry.posterPath,
        overview: '',
        kind: 'upcoming',
        reason: `In your franchise · ${source.name}`,
        shortReason: 'In your franchise',
      });
    }
  }
  return items.sort(
    (a, b) =>
      discoveryDate(a).localeCompare(discoveryDate(b)) ||
      (a.title || a.name || '').localeCompare(b.title || b.name || ''),
  );
}

/**
 * Combines taste fit with a gentle soonness boost (0..0.15 over 365 days) so
 * high-relevance future releases always beat low-relevance imminent ones, while
 * sooner releases naturally rise to the top among equally relevant titles.
 */
export function upcomingRelevanceScore(fit: number, releaseDate: string, todayIso: string): number {
  if (!releaseDate) return fit;
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  const relMs = Date.parse(`${releaseDate}T00:00:00Z`);
  if (!Number.isFinite(todayMs) || !Number.isFinite(relMs)) return fit;
  const daysAway = Math.max(0, (relMs - todayMs) / (24 * 60 * 60 * 1000));
  const soonness = Math.max(0, 1 - daysAway / 365) * 0.15;
  return fit + soonness;
}

/**
 * Taste-driven genre filters for TMDB's `discover` upcoming query: OR-joins
 * the top 4 positive genres (`with_genres`) and excludes avoided genres
 * (`without_genres`) so pages fill with relevant future releases regardless
 * of how far out they are.
 */
export function upcomingGenreParams(profile: TasteProfile): {
  with_genres?: string;
  without_genres?: string;
} {
  const topGenres = [...profile.genre.entries()]
    .filter(([, weight]) => weight > 0.05)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => id);
  const avoided = avoidedGenres(profile);
  const out: { with_genres?: string; without_genres?: string } = {};
  if (topGenres.length > 0) out.with_genres = topGenres.join('|');
  if (avoided.length > 0) out.without_genres = avoided.join(',');
  return out;
}

/**
 * Keep priority franchise releases at the front of Upcoming, then give
 * general films and series alternating space. With `score`, each media group
 * is ordered best score first, breaking ties by sooner release date (dated
 * before undated) and then TMDB order.
 */
export function interleaveUpcoming(
  items: DiscoveryItem[],
  score?: (item: DiscoveryItem) => number,
): DiscoveryItem[] {
  const priority = items.filter((item) => item.kind === 'upcoming' && Boolean(item.shortReason));
  const rest = items.filter((item) => !(item.kind === 'upcoming' && Boolean(item.shortReason)));
  const rank = (list: DiscoveryItem[]) => (
    score
      ? list
        .map((item, index) => ({ item, index, fit: score(item), date: discoveryDate(item) }))
        .sort((a, b) => {
          if (b.fit !== a.fit) return b.fit - a.fit;
          if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
          if (a.date && !b.date) return -1;
          if (!a.date && b.date) return 1;
          return a.index - b.index;
        })
        .map(({ item }) => item)
      : list
  );
  return [
    ...priority,
    ...takeTurns([
      rank(rest.filter((item) => item.media === 'movie')),
      rank(rest.filter((item) => item.media === 'tv')),
    ]),
  ];
}

/**
 * How widely watched a title several of yours point to must be before it is
 * likely seen. Series draw fewer TMDB votes, as in `wildcards.ts`.
 */
const LIKELY_SEEN_CONSENSUS_MIN_VOTES: Readonly<Record<DiscoveryMedia, number>> = { movie: 500, tv: 200 };

/**
 * Released, widely watched titles that `minSeeds` or more titles you have
 * seen recommend independently, for Likely seen. Only seen seeds count: two
 * saved titles pointing at a film say nothing about whether you saw it.
 * Most agreement first, then most watched.
 */
export function likelySeenConsensus(
  items: DiscoveryItem[],
  seenSeeds: ReadonlySet<string>,
  today = new Date(),
  minSeeds = 2,
): DiscoveryItem[] {
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const groups = new Map<string, { item: DiscoveryItem; seeds: Set<string> }>();

  for (const item of items) {
    if (item.kind !== 'recommendation' || !item.seedKey || !seenSeeds.has(item.seedKey) || item.wildcard) continue;
    if ((item.vote_count ?? 0) < LIKELY_SEEN_CONSENSUS_MIN_VOTES[item.media]) continue;
    const date = discoveryDate(item).slice(0, 10);
    if (!date || date > todayIso) continue;
    const key = discoveryKey(item.media, item.id);
    const existing = groups.get(key);
    if (existing) {
      existing.seeds.add(item.seedKey);
    } else {
      groups.set(key, { item, seeds: new Set([item.seedKey]) });
    }
  }

  return [...groups.values()]
    .filter((entry) => entry.seeds.size >= minSeeds)
    .sort(
      (a, b) =>
        b.seeds.size - a.seeds.size ||
        (b.item.vote_count ?? 0) - (a.item.vote_count ?? 0) ||
        (a.item.title || a.item.name || '').localeCompare(b.item.title || b.item.name || ''),
    )
    .map(({ item, seeds }) => ({
      ...item,
      reason: `Recommended by ${seeds.size} titles you’ve watched`,
      shortReason: `Like ${seeds.size} you’ve watched`,
    }));
}
