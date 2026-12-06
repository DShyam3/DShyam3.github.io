/** The public TMDB fields used in both nightly sync and the first title open. */
interface Named { name?: string }
interface Credits {
  crew?: (Named & { job?: string; jobs?: { job?: string }[] })[]
  cast?: (Named & { order?: number; total_episode_count?: number; character?: string; roles?: { character?: string }[] })[]
}
interface Provider { provider_name?: string }
interface Release { type?: number; release_date?: string; certification?: string }
export interface CinemaSource {
  tagline?: string | null
  budget?: number
  revenue?: number
  networks?: Named[]
  production_companies?: Named[]
  credits?: Credits
  aggregate_credits?: Credits
  'watch/providers'?: { results?: { GB?: { rent?: Provider[]; buy?: Provider[] } } }
  release_dates?: { results?: { iso_3166_1?: string; release_dates?: Release[] }[] }
  content_ratings?: { results?: { iso_3166_1?: string; rating?: string }[] }
}

export function inProduction(status?: string): boolean {
  return ['Rumored', 'Planned', 'Pilot', 'In Production', 'Post Production'].includes(status ?? '')
}

export function cinemaFacts(kind: 'movie' | 'tv', data: CinemaSource) {
  const tv = kind === 'tv'
  const releases = data.release_dates?.results?.find(r => r.iso_3166_1 === 'GB')?.release_dates ?? []
  const firstDate = (...types: number[]) => releases
    .filter(r => types.includes(r.type ?? 0))
    .map(r => r.release_date?.slice(0, 10))
    .filter((date): date is string => Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date)))
    .sort()[0] ?? null
  const cert = tv ? data.content_ratings?.results?.find(r => r.iso_3166_1 === 'GB')?.rating
    : releases.find(r => r.certification?.trim())?.certification
  const providers = data['watch/providers']?.results?.GB
  const names = (values: (string | undefined)[]) => [...new Set(values.map(s => s?.trim()).filter((s): s is string => Boolean(s)))]
  const credits = tv ? data.aggregate_credits : data.credits
  const crew = (...jobs: string[]) => names((credits?.crew ?? []).filter(c =>
    [c.job, ...(c.jobs ?? []).map(j => j.job)].some(job => job && jobs.includes(job))).map(c => c.name))
  return {
    certification: cert?.trim() || null,
    uk_cinema_date: firstDate(2, 3),
    uk_digital_date: firstDate(4),
    tagline: data.tagline?.trim() || null,
    studios: names(((tv ? data.networks : data.production_companies) ?? []).map(s => s.name)).slice(0, 3),
    budget: !tv && data.budget && data.budget > 0 ? data.budget : null,
    revenue: !tv && data.revenue && data.revenue > 0 ? data.revenue : null,
    rent_providers: names((providers?.rent ?? []).map(p => p.provider_name)),
    buy_providers: names((providers?.buy ?? []).map(p => p.provider_name)),
    writers: crew('Writer', 'Screenplay', 'Story').slice(0, 3),
    composers: crew('Original Music Composer', 'Music').slice(0, 2),
    extended_cast: [...(credits?.cast ?? [])]
      .sort((a, b) => (tv ? (b.total_episode_count ?? 0) - (a.total_episode_count ?? 0) : 0) || (a.order ?? 999) - (b.order ?? 999))
      .filter(c => c.name?.trim()).slice(0, 10)
      .map(c => ({ name: c.name!.trim(), character: (c.character ?? c.roles?.[0]?.character)?.trim() || null })),
  }
}
export type CinemaFacts = ReturnType<typeof cinemaFacts>
