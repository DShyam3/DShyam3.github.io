import { isImdbId } from './sync-helpers.ts'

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
): Promise<T | { kind: 'limit' }> {
  const data = await response.json().catch(() => null)
  if (data?.Response === 'False' && typeof data.Error === 'string' && /^(daily )?request limit reached[!.]?$/i.test(data.Error.trim())) {
    await stopForDay()
    return { kind: 'limit' }
  }
  return response.status === 429 ? { kind: 'limit' } : parse(data)
}
