/**
 * Pure TMDB Episode Group selection and normalization.
 *
 * TMDB's default `/tv/{id}` seasons list follows the original broadcaster's
 * continuous numbering, which for many anime merges Seasons 2-5 into Season 1
 * (e.g. Jujutsu Kaisen S1 = 59 eps, Bungo Stray Dogs S1 = 60 eps). TMDB editors
 * maintain proper season splits under `/tv/{id}/episode_groups`.
 */

export interface TmdbSeasonCount {
  season_number: number
  episode_count?: number
}

export interface TmdbEpisodeGroupSummary {
  id: string
  name: string
  description?: string
  episode_count: number
  group_count: number
  type: number
}

export interface TmdbEpisodeGroupEpisode {
  id?: number
  name?: string
  air_date?: string | null
  episode_number: number
  season_number: number
  order?: number
  runtime?: number | null
  vote_average?: number | null
  vote_count?: number | null
}

export interface TmdbEpisodeGroupPart {
  id: string
  name: string
  order: number
  episodes: TmdbEpisodeGroupEpisode[]
}

export interface TmdbEpisodeGroupDetail {
  id: string
  name: string
  type: number
  group_count: number
  episode_count: number
  groups: TmdbEpisodeGroupPart[]
}

export interface NormalizedGroupEpisode {
  episode_number: number
  title: string
  release_date: string
  runtime: number | null
  vote_average: number | null
  vote_count: number | null
  source_season_number: number
  source_episode_number: number
}

export interface NormalizedGroupSeason {
  season_number: number
  name: string
  release_date: string | null
  episodes: NormalizedGroupEpisode[]
}

const VALID_GROUP_ID_RE = /^[a-f0-9]{16,32}$/i
// TMDB Episode Group types: 1 Original air date, 4 Digital, 6 Production, 7 TV.
// Excludes 2 (Absolute), 3 (DVD), and 5 (Story arc).
const ALLOWED_GROUP_TYPES = new Set([1, 4, 6, 7])
const DISQUALIFIED_GROUP_NAME_RE =
  /\b(arcs?|sagas?|blu-?ray|dvd|discs?|absolute|chronological|recaps?|specials?|ovas?|movies?)\b/i
const SPECIAL_PART_NAME_RE = /\b(specials?|ovas?|extras?|bonus|recaps?)\b/i

export function isValidEpisodeGroupId(id: string | null | undefined): id is string {
  return typeof id === 'string' && VALID_GROUP_ID_RE.test(id)
}

/**
 * Only probe `/episode_groups` automatically when TMDB's default structure has
 * crammed everything into a single long Season 1 (>= 18 episodes) and the show
 * has neither a pinned group nor an explicit `'none'` opt-out.
 */
export function shouldProbeEpisodeGroups(
  seasons: readonly TmdbSeasonCount[] | null | undefined,
  existingGroupId?: string | null,
): boolean {
  if (existingGroupId === 'none' || isValidEpisodeGroupId(existingGroupId)) return false
  const regular = (seasons ?? []).filter(
    (s) => s.season_number > 0 && (s.episode_count ?? 0) > 0,
  )
  return regular.length === 1 && (regular[0].episode_count ?? 0) >= 18
}

/**
 * Picks the best "Seasons" episode group from `/tv/{id}/episode_groups`, or
 * `null` when no group looks like a real multi-season split covering the show.
 */
export function pickSeasonEpisodeGroup(
  groups: readonly TmdbEpisodeGroupSummary[] | null | undefined,
  defaultEpisodeCount: number,
): TmdbEpisodeGroupSummary | null {
  if (!groups || groups.length === 0 || defaultEpisodeCount <= 0) return null
  const minEpisodes = Math.floor(defaultEpisodeCount * 0.8)

  let best: { group: TmdbEpisodeGroupSummary; score: number } | null = null
  for (const g of groups) {
    if (!isValidEpisodeGroupId(g.id)) continue
    if (!ALLOWED_GROUP_TYPES.has(g.type)) continue
    if (g.group_count < 2) continue
    if (g.episode_count < minEpisodes) continue
    const name = (g.name ?? '').trim()
    if (!name || DISQUALIFIED_GROUP_NAME_RE.test(name)) continue

    let score = 0
    if (/^seasons?$/i.test(name)) score += 100
    else if (/\bseasons?\b/i.test(name)) score += 70
    else if (/\b(crunchyroll|netflix|streaming|broadcast|official|tv|original)\b/i.test(name)) score += 40
    else continue // avoid arbitrary fan groupings that don't declare themselves seasons/streaming

    if (g.type === 6) score += 20
    else if (g.type === 7) score += 18
    else if (g.type === 1) score += 15
    else if (g.type === 4) score += 12

    // Mild tie-breaker toward the episode_count closest to defaultEpisodeCount
    // (prefers clean season splits over ones padded with extra specials).
    const ratio = g.episode_count / defaultEpisodeCount
    score += Math.max(0, Math.round(10 - Math.abs(1 - ratio) * 10))

    if (!best || score > best.score) {
      best = { group: g, score }
    }
  }
  return best?.group ?? null
}

/**
 * The seasons of a show's episode group, or null to use TMDB's own seasons.
 *
 * Null is only safe for a show not yet split by a group. For one that is, TMDB's
 * default numbering would add every episode a second time, so a failed call, a
 * missing group or an unusable answer throws and the title is left as it was.
 */
export async function readGroupedSeasons(
  fetchDetail: () => Promise<TmdbEpisodeGroupDetail | null>,
  alreadySplit: boolean,
  fallbackRuntime?: number | null,
): Promise<NormalizedGroupSeason[] | null> {
  let failure: unknown = new Error('episode group missing or without two seasons')
  try {
    const seasons = normalizeEpisodeGroup(await fetchDetail(), fallbackRuntime)
    if (seasons) return seasons
  } catch (error) {
    failure = error
  }
  if (alreadySplit) throw failure
  console.warn('Episode group not used, keeping the default seasons:', failure)
  return null
}

/**
 * Normalizes a `/tv/episode_group/{id}` payload into contiguous regular seasons
 * (1..N) with 1..M episode numbers, dropping Specials groups, Season 0 episodes,
 * and undated TBA rows. Returns `null` if fewer than 2 non-empty seasons remain.
 */
export function normalizeEpisodeGroup(
  detail: TmdbEpisodeGroupDetail | null | undefined,
  fallbackRuntime?: number | null,
): NormalizedGroupSeason[] | null {
  if (!detail?.groups || detail.groups.length < 2) return null

  const sortedParts = [...detail.groups].sort((a, b) => a.order - b.order)
  const seasons: NormalizedGroupSeason[] = []

  for (const part of sortedParts) {
    if (part.order <= 0) continue
    if (SPECIAL_PART_NAME_RE.test(part.name ?? '')) continue

    const datedRegular = (part.episodes ?? [])
      .filter((ep) => {
        if (typeof ep.season_number === 'number' && ep.season_number <= 0) return false
        return typeof ep.air_date === 'string' && ep.air_date.trim().length > 0
      })
      .sort((a, b) => {
        const orderDiff = (a.order ?? a.episode_number) - (b.order ?? b.episode_number)
        return orderDiff !== 0 ? orderDiff : a.episode_number - b.episode_number
      })

    if (datedRegular.length === 0) continue

    const seasonNumber = seasons.length + 1
    let earliestAirDate: string | null = null
    const episodes: NormalizedGroupEpisode[] = datedRegular.map((ep, idx) => {
      const airDate = ep.air_date!.trim()
      if (!earliestAirDate || airDate < earliestAirDate) earliestAirDate = airDate
      const epNum = idx + 1
      return {
        episode_number: epNum,
        title: (ep.name && ep.name.trim()) || `Episode ${epNum}`,
        release_date: airDate,
        runtime: ep.runtime || fallbackRuntime || null,
        vote_average: typeof ep.vote_average === 'number' ? ep.vote_average : null,
        vote_count: typeof ep.vote_count === 'number' ? ep.vote_count : null,
        source_season_number: ep.season_number,
        source_episode_number: ep.episode_number,
      }
    })

    seasons.push({
      season_number: seasonNumber,
      name: part.name || `Season ${seasonNumber}`,
      release_date: earliestAirDate,
      episodes,
    })
  }

  return seasons.length >= 2 ? seasons : null
}
