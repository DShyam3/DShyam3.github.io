/**
 * A later season that TMDB lists as a show of its own, joined to the first one
 * (`tv_shows.joined_shows`, written by join_tv_show and part_tv_show).
 *
 * Every season number of a title belongs to one part: the title's own TMDB show
 * up to the first joined one, then each joined show from its `first_season` up
 * to the next. The ranges are fixed when a show is joined, so no season is ever
 * renumbered because of what another part lists.
 */

export interface JoinedShow {
  tmdb_id: number
  title: string
  first_season: number
}

export interface SeriesPart {
  tmdbId: number
  /** Added to the part's own TMDB season number to give the title's. */
  offset: number
  /** The first season number past this part. */
  end: number
}

/** The stored column as entries in season order; anything malformed is left out. */
export function parseJoinedShows(value: unknown): JoinedShow[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry): JoinedShow[] => {
    const { tmdb_id, title, first_season } = (entry ?? {}) as Record<string, unknown>
    return Number.isSafeInteger(tmdb_id) && Number.isSafeInteger(first_season) && (first_season as number) > 1
      ? [{ tmdb_id: tmdb_id as number, title: String(title ?? ''), first_season: first_season as number }]
      : []
  }).sort((a, b) => a.first_season - b.first_season)
}

/** The title's own show first, then the joined ones. */
export function seriesParts(tmdbId: number, joined: readonly JoinedShow[]): SeriesPart[] {
  const starts = [{ tmdbId, offset: 0 }, ...joined.map((show) => ({ tmdbId: show.tmdb_id, offset: show.first_season - 1 }))]
  return starts.map((part, index) => ({ ...part, end: index + 1 < starts.length ? starts[index + 1].offset + 1 : Infinity }))
}

export const inPart = (part: SeriesPart, seasonNumber: number): boolean =>
  seasonNumber > part.offset && seasonNumber < part.end

/** Where TMDB keeps one of the title's seasons. Specials are the title's own. */
export function seasonSource(tmdbId: number, joined: readonly JoinedShow[], seasonNumber: number): { tmdbId: number; seasonNumber: number } {
  const part = seriesParts(tmdbId, joined).find((candidate) => inPart(candidate, seasonNumber))
  return part ? { tmdbId: part.tmdbId, seasonNumber: seasonNumber - part.offset } : { tmdbId, seasonNumber }
}
