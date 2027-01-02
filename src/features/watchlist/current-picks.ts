import { curateDiscovery, discoveryDate, keepFirstSeenOrder, type DiscoveryItem, type DiscoverySource } from './discovery';
import { discoveryKey, type DiscoveryMedia } from './discovery-key';
import { yearOf } from './discovery-answers';
import type { LibraryType } from './library-state';
import { avoidedGenres, recommendationFitScore, tasteGenres, topMatchedGenre, type TasteProfile, type TasteProfiles } from './taste-profile';
import { ALL_SERIES_GENRE_IDS, SERIES_FORMAT_IDS, WILDCARD_GENRES } from './wildcards';

const RELEASE_DAYS = 30;

export function currentSources(type: LibraryType, today: string, includeRecent = true): DiscoverySource[] {
  const since = new Date(today);
  since.setUTCDate(since.getUTCDate() - (RELEASE_DAYS - 1));
  return (['movie', 'tv'] as const).filter(media => type === 'all' || type === media).flatMap(media => {
    const date = media === 'movie' ? 'primary_release_date' : 'first_air_date';
    const trending: DiscoverySource = {
      endpoint: `trending/${media}/week`, params: {}, media, kind: 'recommendation',
      seedKey: `current:trending:${media}`, shortReason: 'Trending this week',
      reason: 'Trending on TMDB this week',
    };
    if (!includeRecent) return [trending];
    return [
      trending,
      {
        endpoint: `discover/${media}`, media, kind: 'recommendation' as const,
        params: {
          [`${date}.gte`]: since.toISOString().slice(0, 10), [`${date}.lte`]: today,
          sort_by: 'popularity.desc', include_adult: 'false',
        },
        seedKey: `current:recent:${media}`, shortReason: 'New release',
        reason: `Popular on TMDB and released in the last ${RELEASE_DAYS} days`,
      },
    ];
  });
}

export const MATCH_BATCHES = 20;

export function matchSources(media: DiscoveryMedia, profile: TasteProfile, week: number, index = 0): DiscoverySource[] {
  if (!Number.isInteger(index) || index < 0 || index >= MATCH_BATCHES) return [];
  const avoided = new Set(avoidedGenres(profile));
  const excluded: number[] = [];
  const liked: { id: number; weight: number }[] = [];
  for (const id of media === 'movie' ? WILDCARD_GENRES.movie : ALL_SERIES_GENRE_IDS) {
    const genres = tasteGenres([id]);
    const weight = Math.max(...genres.map(genre => profile.genre.get(genre) ?? 0));
    if (genres.some(genre => avoided.has(genre))) excluded.push(id);
    else if (weight > 0.05) {
      if (id !== 10762) liked.push({ id, weight }); // Family alone doesn't imply Kids.
    } else if (SERIES_FORMAT_IDS.includes(id)) excluded.push(id); // A liked Comedy would bring in talk shows.
  }
  if (!liked.length) return [];
  const top = liked.sort((a, b) => b.weight - a.weight).slice(0, 4)
    .map(g => g.id).sort((a, b) => a - b); // The same genres keep one cache key.
  const language = [...profile.language].filter(([code, weight]) => code !== 'xx' && weight > 0)
    .sort(([, a], [, b]) => b - a)[0]?.[0];
  const cutoff = new Date(week * 7 * 86_400_000).toISOString().slice(0, 10);
  // Page one leads, pages 2–20 rotate weekly, then deeper pages run in order.
  const rotation = ((week % 19) + 19) % 19;
  const pages = [1, 2, 3].map(offset => {
    const page = index * 3 + offset;
    return page === 1 || page > 20 ? page : 2 + (rotation + page - 2) % 19;
  });
  return pages.map(page => ({
    endpoint: `discover/${media}`, media, kind: 'recommendation',
    seedKey: media === 'movie' ? 'movie:popular' : 'series:popular', shortReason: 'Popular in your genres',
    reason: 'Popular on TMDB in genres you like',
    params: {
      sort_by: 'popularity.desc', include_adult: 'false', page: String(page),
      [media === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte']: cutoff,
      'vote_count.gte': '100', with_genres: top.join('|'),
      ...(excluded.length ? { without_genres: excluded.join(',') } : {}),
      ...(language ? { with_original_language: language } : {}),
    },
  }));
}

function genreMatch(taste: TasteProfiles) {
  const avoided = { movie: new Set(avoidedGenres(taste.movie)), tv: new Set(avoidedGenres(taste.tv)) };
  return (item: DiscoveryItem) => {
    const genres = tasteGenres(item.genre_ids);
    return !genres.some(id => avoided[item.media].has(id)) && genres.some(id => (taste[item.media].genre.get(id) ?? 0) > 0);
  };
}

function explainGenre(item: DiscoveryItem, taste: TasteProfiles): DiscoveryItem {
  const genre = topMatchedGenre(item.genre_ids, taste[item.media]);
  if (!genre) return item;
  const medium = item.media === 'movie' ? 'films' : 'series';
  const source = item.seedKey?.startsWith('current:') ? item.reason : 'Popular on TMDB';
  return { ...item, detailReason: `${source}. Matches your taste in ${genre.toLowerCase()} ${medium}.` };
}

// Fill only gaps. A later page can add direct matches without evicting a visible pick.
export function fillMatches(
  type: LibraryType, direct: DiscoveryItem[], pool: DiscoveryItem[], taste: TasteProfiles,
  known: ReadonlySet<string>, excluded: ReadonlySet<string>, seen: Map<string, number>,
  target: number, today: string,
) {
  const keyOf = (item: DiscoveryItem) => discoveryKey(item.media, item.id);
  const blocked = new Set([...excluded, ...direct.map(keyOf)]);
  const held: DiscoveryItem[] = [];
  const ranked: { item: DiscoveryItem; score: number }[] = [];
  const matchesGenre = genreMatch(taste);
  for (const item of curateDiscovery(pool, [], [], known, blocked)) {
    if (type !== 'all' && item.media !== type) continue;
    const date = item.media === 'movie' ? item.release_date : item.first_air_date;
    if (!date || date > today || !Number.isFinite(Date.parse(date))) continue;
    if (seen.has(keyOf(item))) {
      held.push(explainGenre(item, taste));
      continue;
    }
    const profile = taste[item.media];
    if (!matchesGenre(item)) continue;
    const score = recommendationFitScore(profile, { ...item, year: yearOf(date) });
    if (score > 0) ranked.push({ item, score });
  }
  const room = Math.max(0, target - direct.length - held.length);
  const fresh = ranked.sort((a, b) => b.score - a.score).slice(0, room).map(row => explainGenre(row.item, taste));
  return {
    items: keepFirstSeenOrder([...direct, ...held, ...fresh], keyOf, seen),
    spareCount: Math.max(0, ranked.length - room),
  };
}

type Shown = ReadonlyMap<string, ReadonlySet<number>>;

// Keep the visible copy when a later source contains the same title.
export function shownCurrentFirst(items: DiscoveryItem[], shown: Shown) {
  const held: DiscoveryItem[] = [];
  const fresh: DiscoveryItem[] = [];
  for (const item of items) {
    if (item.seedKey && shown.get(item.seedKey)?.has(item.id)) held.push(item);
    else fresh.push(item);
  }
  return held.concat(fresh);
}

// Filter and deduplicate before taking one per source.
export function blendCurrentPicks(
  curated: DiscoveryItem[],
  taste: TasteProfiles,
  shown: Shown,
  today: string,
) {
  const matches: DiscoveryItem[] = [];
  const best = new Map<string, { item: DiscoveryItem; score: number }>();
  const now = Date.parse(today);
  const positions = new Map<string, number>();
  const matchesGenre = genreMatch(taste);
  for (const item of curated) {
    const key = item.seedKey;
    if (!key?.startsWith('current:')) {
      matches.push(item);
      continue;
    }
    if (best.get(key)?.score === Infinity) continue;
    const date = discoveryDate(item);
    const age = (now - Date.parse(date)) / 86_400_000;
    if (!Number.isFinite(age) || age < 0 || (key.startsWith('current:recent:') && age >= RELEASE_DAYS)) continue;
    const profile = taste[item.media];
    if (shown.get(key)?.has(item.id)) {
      best.set(key, { item, score: Infinity });
      continue;
    }
    if (!matchesGenre(item)) continue;
    const fit = recommendationFitScore(profile, { ...item, year: yearOf(date) });
    if (fit <= 0) continue;
    // The surviving titles still follow TMDB's weekly or popularity order.
    // Even together, rank and freshness count less than one language match.
    const position = positions.get(key) ?? 0;
    positions.set(key, position + 1);
    const score = fit + 0.06 / (position + 1) + 0.1 * Math.max(0, 1 - age / RELEASE_DAYS);
    if (score > (best.get(key)?.score ?? 0)) best.set(key, { item, score });
  }
  // Leave the first two places to library matches, even for a strong current pick.
  let position = 4;
  for (const { item, score } of [...best.values()].sort((a, b) => b.score - a.score)) {
    matches.splice(score >= 0.9 ? position - 2 : position, 0, explainGenre(item, taste));
    position += 5;
  }
  return matches;
}
