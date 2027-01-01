import { isImdbId, type OmdbOutcome, type OmdbScores } from './sync-helpers.ts'

// A single refill serves the concurrent workers. Lost responses can cost reserved
// slots, but can never authorise an extra provider request.
export function omdbAllowance(reserve: (count: number) => Promise<number>) {
  let slots = 0
  let exhausted = false
  let refill: Promise<void> | undefined
  return async (remaining: number) => {
    if (remaining <= 0) return false
    while (!slots) {
      if (exhausted) return false
      if (!refill) {
        const request = Math.min(20, remaining)
        refill = reserve(request).then(granted => {
          if (Number.isInteger(granted) && granted > 0 && granted <= request) slots = granted
          exhausted = slots < request
        }).catch(() => {
          console.warn('OMDb allowance unavailable. Skipping further lookups.')
          exhausted = true
        }).finally(() => { refill = undefined })
      }
      await refill
    }
    slots--
    return true
  }
}

type ScoreTarget = {
  imdb_id?: string | null
  release_date?: string | null
  imdb_rating?: number | null
  scores_checked_at?: string | null
  imdb_checked_at?: string | null
}

// One slot per IMDb ID, even when several library rows need the same answer.
export function omdbQueue<T extends ScoreTarget>(
  items: T[], now: number, force: boolean, limit: number, assigned: (item: T) => boolean = () => true,
) {
  const day = 86_400_000
  const matureBefore = new Date(now - 365 * day).toISOString().slice(0, 10)
  const groups = new Map<string, { imdbId: string; rows: T[]; checked: number }>()
  for (const item of items) {
    if (!isImdbId(item.imdb_id)) continue
    // A release date can move. A direct check before the episode aired no longer counts.
    const at = item.imdb_checked_at && item.release_date && Date.parse(item.imdb_checked_at) >= Date.parse(item.release_date)
      ? item.imdb_checked_at : item.scores_checked_at
    const checked = at ? Date.parse(at) : -Infinity
    const slow = item.imdb_rating == null && item.release_date && item.release_date < matureBefore
    if (!force && checked >= now - (slow ? 30 : 7) * day) continue
    const group = groups.get(item.imdb_id)
    if (group) {
      group.checked = Math.min(group.checked, checked)
      group.rows.push(item)
    } else {
      groups.set(item.imdb_id, { imdbId: item.imdb_id, rows: [item], checked })
    }
  }
  // A due row in this shard earns the call. Update its due siblings now so later shards skip it.
  return [...groups.values()].filter(group => group.rows.some(assigned))
    .sort((a, b) => a.checked - b.checked).slice(0, limit)
}

export function titleIdentityPatch(previous: string | undefined, next: unknown) {
  if (!isImdbId(next) || previous === next) return null
  // These scores are keyed by IMDb ID in both OMDb and the Wikidata critic lookup.
  return {
    imdb_id: next, scores_checked_at: null,
    ...(previous && { imdb_rating: null, imdb_votes: null, metascore: null, rt_score: null }),
  }
}

export function episodeScorePatch(
  previous: { episode_number: number; imdb_id: string | null; imdb_rating: number | null },
  next: { imdb_id: string | null; imdb_rating: number | null },
) {
  const imdb_id = next.imdb_id ?? previous.imdb_id
  const replaced = previous.imdb_id && imdb_id !== previous.imdb_id
  const imdb_rating = replaced ? next.imdb_rating : next.imdb_rating ?? previous.imdb_rating
  if (imdb_id === previous.imdb_id && imdb_rating === previous.imdb_rating) return null
  return {
    episode_number: previous.episode_number,
    previous_id: previous.imdb_id,
    previous_rating: previous.imdb_rating,
    imdb_id, imdb_rating,
  }
}

// A missing score must not erase a previous result or another provider's update.
export function omdbPatch(scores: OmdbScores | null, checkedAt: string) {
  return {
    scores_checked_at: checkedAt,
    imdb_rating: scores?.imdb_rating ?? undefined,
    imdb_votes: scores?.imdb_votes ?? undefined,
    rt_score: scores?.rt_score ?? undefined,
    metascore: scores?.metascore ?? undefined,
  }
}

// Season results never consume a direct check. Only an answer for this episode does,
// or the run marking one OMDb refused while it answered for others.
export function omdbEpisodePatch(outcome: OmdbOutcome, checkedAt: string) {
  if (outcome.kind === 'error' || outcome.kind === 'limit') return null
  return {
    imdb_checked_at: checkedAt,
    imdb_rating: outcome.kind === 'scores' ? outcome.scores.imdb_rating ?? undefined : undefined,
  }
}

type Candidate = {
  imdb_id?: string
  platform?: string | null
  watch_links?: Record<string, string> | null
  release_date?: string | null
}

export async function streamingBatch<T extends Candidate>(
  items: T[], maximum: number, claim: (ids: string[], maximum: number) => Promise<unknown>,
): Promise<T[]> {
  const eligible = new Map<string, T>()
  for (const item of items) {
    if (isImdbId(item.imdb_id) && item.platform && item.platform !== 'Online'
      && !item.watch_links?.[item.platform]) eligible.set(item.imdb_id, item)
  }
  if (!eligible.size || maximum < 1) return []
  const ids = [...eligible.keys()].sort((a, b) =>
    (eligible.get(b)?.release_date ?? '').localeCompare(eligible.get(a)?.release_date ?? ''))
  const approved = await claim(ids, maximum)
  if (!Array.isArray(approved) || approved.length > maximum || new Set(approved).size !== approved.length
    || !approved.every(id => eligible.has(id))) return []
  return approved.map(id => eligible.get(id)!)
}

// Only the named plan quota counts. RapidAPI's similarly named hourly and
// account-wide free-tier counters cover different windows.
export function streamingUsage(headers: Headers): number | null {
  for (const key of ['x-ratelimit-api-request', 'x-ratelimit-requests']) {
    const left = headers.get(key + '-remaining')
    if (headers.get(key + '-limit') === '1000' && left && /^\d{1,4}$/.test(left) && Number(left) <= 1000) {
      return 1000 - Number(left)
    }
  }
  return null
}

// A bare 429 can be temporary. Only OMDb's quota message closes the day.
export async function omdbResponse<T>(
  response: Response, parse: (data: unknown) => T, stopForDay: () => Promise<void>,
): Promise<T | { kind: 'limit' } | { kind: 'error'; message: string; refused?: boolean }> {
  const data = await response.json().catch(() => null)
  if (data?.Response === 'False' && typeof data.Error === 'string' && /^(daily )?request limit reached[!.]?$/i.test(data.Error.trim())) {
    await stopForDay()
    return { kind: 'limit' }
  }
  if (response.status === 429) return { kind: 'limit' }
  if (!response.ok || (typeof data?.Error === 'string' && /error getting data/i.test(data.Error))) {
    // Reached, and it said it could not read this one: `refused`, unlike an outage.
    return { kind: 'error', message: 'OMDb request failed', refused: response.ok }
  }
  return parse(data)
}
