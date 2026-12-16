import { discoveryDate, type DiscoveryItem, type DiscoverySource } from './discovery';
import { yearOf } from './discovery-answers';
import type { LibraryType } from './library-state';
import { recommendationFitScore, tasteGenres, type TasteProfiles } from './taste-profile';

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
  for (const item of curated) {
    const key = item.seedKey;
    if (!key?.startsWith('current:')) {
      matches.push(item);
      continue;
    }
    const date = discoveryDate(item);
    const age = (now - Date.parse(date)) / 86_400_000;
    if (!Number.isFinite(age) || age < 0 || (key.startsWith('current:recent:') && age >= RELEASE_DAYS)) continue;
    const profile = taste[item.media];
    const held = shown.get(key)?.has(item.id);
    // A popular title needs some genre overlap, even if it has excellent reviews.
    if (!held && !tasteGenres(item.genre_ids).some(id => (profile.genre.get(id) ?? 0) > 0)) continue;
    const score = held ? Infinity : recommendationFitScore(profile, { ...item, year: yearOf(date) });
    if (score > (best.get(key)?.score ?? 0)) best.set(key, { item, score });
  }
  let position = 4;
  for (const { item } of best.values()) {
    matches.splice(position, 0, item);
    position += 5;
  }
  return matches;
}
