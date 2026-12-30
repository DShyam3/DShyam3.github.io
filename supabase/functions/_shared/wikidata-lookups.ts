/**
 * The two Wikidata lookups behind Discover and Franchises: TV spin-off links
 * for a seed list of TV shows, and the films of the shared universes in the
 * registry below. tmdb-proxy answers them live (`wikidata/tv-spinoffs`,
 * `wikidata/film-universes`); watchlist-cron-sync answers them nightly for
 * the seed list a signed-out visitor sends and stores the answer in
 * `watchlist_wikidata_cache`, which the browser reads before asking the
 * proxy. One copy of the code, so the stored answer is the one the proxy
 * would give for the same seeds.
 *
 * Each function bundles its own copy of this file when it is deployed, so
 * a change here ships to tmdb-proxy and watchlist-cron-sync together.
 * Deployed to the proxy alone, the cron keeps storing the old answer, and
 * browsers read that ahead of the proxy.
 *
 * No Deno global is read here and nothing is imported: a vitest, type-checked
 * by tsc, imports this file to run the cron's half of the cache through the
 * browser's half.
 */

const TMDB_BASE_URL = 'https://api.themoviedb.org/3'

const WIKIDATA_HEADERS = {
    'Accept': 'application/sparql-results+json',
    'User-Agent': 'DShyamWatchlist/1.0 (https://dshyam3.github.io)',
}

/**
 * The most seeds one spin-off lookup reads; the rest of the list is dropped.
 * The browser sends every show, smallest id first, so the ids past the cap
 * are the newest shows: keep it well above the library's size (434 TV seeds
 * on 2026-11-25). Matches the cache table's `cardinality(seed_ids) <= 1000`.
 * The lookup's own queries go to Wikidata as a POST body, but the browser
 * still sends the ids to tmdb-proxy in a GET URL, about 8.5 KB at 1,000 ids
 * against a common 8 KB request-line limit: treat ~900 as the real ceiling.
 */
const MAX_SPINOFF_SEEDS = 1000

/**
 * Franchises one lookup reads siblings for. The seeds had 32 media
 * franchises on 2026-11-25, answered in under 2s.
 */
const MAX_SIBLING_FRANCHISES = 80

/** The spin-off query, which has no caller signal on the proxy path. */
const SPINOFF_QUERY_TIMEOUT_MS = 30_000
/** Each best-effort franchise query. */
const FRANCHISE_QUERY_TIMEOUT_MS = 8_000
/**
 * Every TMDB details call of one lookup together, so the proxy path stays
 * well inside the 150s edge request limit: 30s + 8s + 45s at worst.
 */
const ENRICH_BUDGET_MS = 45_000

/**
 * Wikidata classes filed under a franchise that are not a series to watch:
 * an abandoned project, a fan web series, a crossover arc filed as its own
 * item. Animated web series is a different class and stays.
 */
const NOT_A_SERIES = [
    'Q113629797', // unfinished or abandoned television project
    'Q526877', // web series
    'Q2620972', // story arc
    'Q99079902', // five-part episode
]

/** TMDB details calls one spin-off lookup makes for posters and dates. */
const MAX_ENRICHED_TARGETS = 150

// Measure at dispatch: a lookup can make several requests or none. Parse
// errors after a response must not count as a second trip to the provider.
export async function lookupFetch(usage: UsageRecorder | undefined, provider: 'wikidata' | 'tmdb', endpoint: string, url: string, init: RequestInit) {
    init.signal?.throwIfAborted()
    const startedAt = Date.now()
    let statusCode: number | null = null
    try {
        const response = await fetch(url, init)
        statusCode = response.status
        return response
    } finally {
        usage?.record({ provider, endpoint, statusCode, durationMs: Date.now() - startedAt })
    }
}

/**
 * One SPARQL query, sent as a form POST: Wikidata answers POST as it answers
 * GET, and a body has no length limit a URL of 1,000 ids would meet.
 */
async function askWikidata<T>(query: string, signal: AbortSignal | undefined, endpoint: string, usage?: UsageRecorder): Promise<T[]> {
    const response = await lookupFetch(usage, 'wikidata', endpoint, 'https://query.wikidata.org/sparql', {
        method: 'POST',
        headers: { ...WIKIDATA_HEADERS, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query }).toString(),
        signal,
    })
    if (!response.ok) throw new Error(`Wikidata returned ${response.status}`)
    const payload = (await response.json()) as { results?: { bindings?: T[] } }
    return payload.results?.bindings ?? []
}

/** What a lookup needs from its caller. */
export interface WikidataLookupOptions {
    /** Where each Wikidata and TMDB call is reported, for /dev usage. */
    usage?: UsageRecorder
    /** TMDB key for posters and dates. Without it a spin-off answer is never complete. */
    tmdbApiKey?: string
    /**
     * Ends every request the lookup makes. The proxy passes none; the cron
     * passes the time its run has left.
     */
    signal?: AbortSignal
    /** The primary spin-off query can wait longer during the nightly run. */
    spinoffTimeoutMs?: number
    /**
     * Each franchise query's own limit. The proxy keeps the 8s default, as a
     * browser waits on it; the cron, which no one waits on, passes more.
     */
    franchiseTimeoutMs?: number
}

/** `signal` joined with a per-request timeout, as the proxy has always used alone. */
function within(signal: AbortSignal | undefined, timeoutMs?: number): AbortSignal | undefined {
    const timeout = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs)
    if (!signal) return timeout
    if (!timeout) return signal
    return AbortSignal.any([signal, timeout])
}

// --- TV spin-offs ---------------------------------------------------------

/**
 * The seeds a spin-off lookup reads from the ids it was sent: positive
 * integers, first copy kept, in the order sent, at most `MAX_SPINOFF_SEEDS`.
 */
export function spinoffSeedIds(ids: readonly unknown[]): number[] {
    const clean = ids.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0)
    return [...new Set(clean)].slice(0, MAX_SPINOFF_SEEDS)
}

/** The proxy's `ids` query parameter, read as `spinoffSeedIds` reads a list. */
export function parseSpinoffSeedIds(raw: string | null): number[] {
    if (!raw) return []
    return spinoffSeedIds(raw.split(',').map((part) => Number(part.trim())))
}

/** A library TV show as the visitor seed list reads it. */
export interface SeedShow {
    tmdb_id?: number | null
    library_state?: string | null
}

/**
 * The ids a signed-out visitor's browser sends for spin-offs: every TV show
 * not hidden or stopped that has a TMDB id, each once, smallest first. The
 * browser builds the same list in useDiscovery / WatchlistFranchises
 * (`tvSeedIds`) and getTvSpinoffs; a vitest holds the two together.
 */
export function visitorTvSeedIds(shows: readonly SeedShow[]): number[] {
    const ids = new Set<number>()
    for (const show of shows) {
        if (show.library_state === 'hidden' || show.library_state === 'stopped') continue
        const id = show.tmdb_id
        if (typeof id === 'number' && Number.isInteger(id) && id > 0) ids.add(id)
    }
    return [...ids].sort((a, b) => a - b)
}

interface WikidataBinding {
    seedTmdb?: { value?: string }
    seedLabel?: { value?: string }
    franchiseId?: { value?: string }
    franchiseLabel?: { value?: string }
    relatedLabel?: { value?: string }
    relatedTvTmdb?: { value?: string }
    relatedMovieTmdb?: { value?: string }
    relDate?: { value?: string }
}

export interface TvSpinoffLink {
    seedTmdbId: number
    seedTitle: string
    franchiseId: string | null
    franchiseName: string | null
    relatedMediaType: 'tv' | 'movie'
    relatedTmdbId: number
    relatedTitle: string
    releaseDate: string | null
    posterPath: string | null
}

export interface TvSpinoffLookup {
    links: TvSpinoffLink[]
    /**
     * A TMDB answer (a 404 counts) for every poster and date looked up, with
     * a key to ask. A link left without its date is dropped from the groups,
     * so the proxy sends an incomplete answer as it always has; the cron does
     * not store one, since every visitor would read it for a day.
     */
    complete: boolean
    /**
     * The best-effort sibling-franchise queries (each seed's franchises, then
     * every series in them): 'failed' when either errors or meets its 8s
     * timeout, and the answer goes without the siblings that query would have
     * found. Not part of `complete`, so the cron stores the answer visitors
     * already get.
     */
    siblings: 'answered' | 'failed' | 'not asked'
}

/** The seed a franchise's sibling links hang from, and the franchise's name. */
interface FranchiseAnchor {
    seedTmdbId: number
    seedTitle: string
    franchiseName: string | null
}

/**
 * Each seed's media franchises (P8345), as franchise id to the seed with the
 * smallest TMDB id in it, so this choice does not hang on the order Wikidata
 * answers in. (A franchise a spin-off link already named keeps that link's
 * seed, which does.)
 */
async function fetchSeedFranchises(seedIds: number[], signal: AbortSignal | undefined, timeoutMs: number, usage?: UsageRecorder): Promise<Map<string, FranchiseAnchor>> {
    const values = seedIds.map((id) => `"${id}"`).join(' ')
    const rows = await askWikidata<{
        seedShowTmdb?: { value?: string }
        seedLabel?: { value?: string }
        franchise?: { value?: string }
        franchiseLabel?: { value?: string }
    }>(`SELECT DISTINCT ?seedShowTmdb ?seedLabel ?franchise ?franchiseLabel WHERE {
  VALUES ?seedShowTmdb { ${values} }
  ?seed wdt:P4983 ?seedShowTmdb ;
    wdt:P8345 ?franchise .
  ?seed rdfs:label ?seedLabel . FILTER(LANG(?seedLabel) = "en")
  OPTIONAL { ?franchise rdfs:label ?franchiseLabel . FILTER(LANG(?franchiseLabel) = "en") }
}`, within(signal, timeoutMs), 'seed-franchises', usage)
    const anchors = new Map<string, FranchiseAnchor>()
    for (const row of rows) {
        const franchiseId = row.franchise?.value?.split('/').pop()?.trim() ?? ''
        const seedTmdbId = Number(row.seedShowTmdb?.value)
        const seedTitle = row.seedLabel?.value?.trim()
        if (!/^Q\d+$/.test(franchiseId) || !Number.isInteger(seedTmdbId) || seedTmdbId <= 0 || !seedTitle) continue
        const franchiseName = row.franchiseLabel?.value?.trim() || null
        const known = anchors.get(franchiseId)
        if (known && known.seedTmdbId <= seedTmdbId) {
            if (!known.franchiseName) known.franchiseName = franchiseName
            continue
        }
        anchors.set(franchiseId, { seedTmdbId, seedTitle, franchiseName: franchiseName ?? known?.franchiseName ?? null })
    }
    return new Map([...anchors].sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1))))
}

export async function fetchTvSpinoffs(seedIds: number[], options: WikidataLookupOptions = {}): Promise<TvSpinoffLookup> {
    const { tmdbApiKey, signal, usage, spinoffTimeoutMs = SPINOFF_QUERY_TIMEOUT_MS, franchiseTimeoutMs = FRANCHISE_QUERY_TIMEOUT_MS } = options
    if (seedIds.length === 0) return { links: [], complete: true, siblings: 'not asked' }
    let complete = true
    let siblings: TvSpinoffLookup['siblings'] = 'not asked'
    const values = seedIds.map((id) => `"${id}"`).join(' ')
    const sparql = `SELECT DISTINCT ?seedTmdb ?seedLabel ?franchiseId ?franchiseLabel ?relatedLabel ?relatedTvTmdb ?relatedMovieTmdb ?relDate WHERE {
  VALUES ?seedTmdb { ${values} }
  ?seed wdt:P4983 ?seedTmdb .
  { ?seed wdt:P2512 ?related . }
  UNION { ?related wdt:P2512 ?seed . }
  FILTER(?seed != ?related)
  OPTIONAL {
    ?seed wdt:P8345 ?franchise .
    BIND(STRAFTER(STR(?franchise), "entity/") AS ?franchiseId)
    ?franchise rdfs:label ?franchiseLabel .
    FILTER(LANG(?franchiseLabel) = "en")
  }
  OPTIONAL { ?related wdt:P4983 ?relatedTvTmdb . }
  OPTIONAL { ?related wdt:P4947 ?relatedMovieTmdb . }
  OPTIONAL { ?related wdt:P580 ?startTime . }
  OPTIONAL { ?related wdt:P577 ?pubDate . }
  BIND(COALESCE(?startTime, ?pubDate) AS ?relDate)
  FILTER(BOUND(?relatedTvTmdb) || BOUND(?relatedMovieTmdb))
  ?seed rdfs:label ?seedLabel . FILTER(LANG(?seedLabel) = "en")
  ?related rdfs:label ?relatedLabel . FILTER(LANG(?relatedLabel) = "en")
}`
    // The seeds' own franchises do not depend on the spin-off links, so both
    // queries go at once. A failed franchise query costs only the siblings.
    // Finish both before the caller flushes its batch, even when the first fails.
    const [primary, franchises] = await Promise.allSettled([
        askWikidata<WikidataBinding>(sparql, within(signal, spinoffTimeoutMs), 'tv-spinoffs', usage),
        fetchSeedFranchises(seedIds, signal, franchiseTimeoutMs, usage),
    ])
    if (primary.status === 'rejected') throw primary.reason
    const rows = primary.value
    const seedFranchises = franchises.status === 'fulfilled' ? franchises.value : null
    if (franchises.status === 'rejected') console.warn('Wikidata seed franchise lookup failed (non-fatal):', franchises.reason)
    const links: TvSpinoffLink[] = []
    const seen = new Set<string>()
    for (const row of rows) {
        const seedTmdbId = Number(row.seedTmdb?.value)
        const seedTitle = row.seedLabel?.value?.trim()
        const relatedTitle = row.relatedLabel?.value?.trim()
        const tvId = row.relatedTvTmdb?.value ? Number(row.relatedTvTmdb.value) : null
        const movieId = !tvId && row.relatedMovieTmdb?.value ? Number(row.relatedMovieTmdb.value) : null
        const relatedMediaType = tvId ? 'tv' : movieId ? 'movie' : null
        const relatedTmdbId = tvId ?? movieId
        if (
            !Number.isInteger(seedTmdbId) ||
            seedTmdbId <= 0 ||
            !seedTitle ||
            !relatedTitle ||
            !relatedMediaType ||
            !relatedTmdbId ||
            !Number.isInteger(relatedTmdbId) ||
            relatedTmdbId <= 0
        ) continue
        const key = `${seedTmdbId}->${relatedMediaType}:${relatedTmdbId}`
        if (seen.has(key)) continue
        seen.add(key)
        const rawDate = row.relDate?.value?.slice(0, 10) ?? null
        links.push({
            seedTmdbId,
            seedTitle,
            franchiseId: row.franchiseId?.value?.trim() || null,
            franchiseName: row.franchiseLabel?.value?.trim() || null,
            relatedMediaType,
            relatedTmdbId,
            relatedTitle,
            releaseDate: rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null,
            posterPath: null,
        })
    }

    // Best-effort second pass: every TV series that shares a franchise with a
    // seed, so a shared universe lists the series the library has not
    // started. The franchises come from the seeds themselves as well as from
    // the spin-off links above: Wikidata records few P2512 links (none
    // between any two Star Wars series), so a franchise read only from them
    // was never asked about. A series is in a franchise by media franchise
    // (P8345) or, as some MCU series are only, part of the series (P179),
    // read as truthy statements in a query of its own: the old single query
    // that read P179 by statement and rank outran its timeout on every call.
    const franchiseSeeds = new Map<string, FranchiseAnchor>()
    for (const l of links) {
        if (l.franchiseId && /^Q\d+$/.test(l.franchiseId) && !franchiseSeeds.has(l.franchiseId)) {
            franchiseSeeds.set(l.franchiseId, {
                seedTmdbId: l.seedTmdbId,
                seedTitle: l.seedTitle,
                franchiseName: l.franchiseName,
            })
        }
    }
    if (seedFranchises === null) siblings = 'failed'
    for (const [franchiseId, anchor] of seedFranchises ?? []) {
        const known = franchiseSeeds.get(franchiseId)
        if (!known) franchiseSeeds.set(franchiseId, anchor)
        else if (!known.franchiseName && anchor.franchiseName) known.franchiseName = anchor.franchiseName
    }
    if (franchiseSeeds.size > MAX_SIBLING_FRANCHISES) {
        console.warn(`TV franchises: ${franchiseSeeds.size}, reading siblings for the first ${MAX_SIBLING_FRANCHISES}`)
    }
    if (franchiseSeeds.size > 0) {
        const franchiseValues = [...franchiseSeeds.keys()].slice(0, MAX_SIBLING_FRANCHISES).map((id) => `wd:${id}`).join(' ')
        const siblingSparql = (property: 'P8345' | 'P179') => `SELECT DISTINCT ?franchise ?relatedLabel ?relatedTvTmdb ?relDate WHERE {
  VALUES ?franchise { ${franchiseValues} }
  ?related wdt:${property} ?franchise ;
    wdt:P4983 ?relatedTvTmdb .
  FILTER NOT EXISTS {
    VALUES ?notSeries { ${NOT_A_SERIES.map((id) => `wd:${id}`).join(' ')} }
    ?related wdt:P31 ?notSeries .
  }
  OPTIONAL { ?related wdt:P580 ?startTime . }
  OPTIONAL { ?related wdt:P577 ?pubDate . }
  BIND(COALESCE(?startTime, ?pubDate) AS ?relDate)
  ?related rdfs:label ?relatedLabel . FILTER(LANG(?relatedLabel) = "en")
}`
        type SiblingRow = {
            franchise?: { value?: string }
            relatedLabel?: { value?: string }
            relatedTvTmdb?: { value?: string }
            relDate?: { value?: string }
        }
        const answers = await Promise.allSettled((['P8345', 'P179'] as const).map((property) =>
            askWikidata<SiblingRow>(siblingSparql(property), within(signal, franchiseTimeoutMs), 'franchise-siblings', usage)))
        const siblingRows: SiblingRow[] = []
        for (const answer of answers) {
            if (answer.status === 'fulfilled') siblingRows.push(...answer.value)
            else {
                siblings = 'failed'
                console.warn('Wikidata sibling TV franchise lookup failed (non-fatal):', answer.reason)
            }
        }
        if (siblings === 'not asked') siblings = 'answered'
        for (const row of siblingRows) {
            const fId = row.franchise?.value?.split('/').pop()?.trim() || ''
            const anchor = franchiseSeeds.get(fId)
            const relatedTmdbId = row.relatedTvTmdb?.value ? Number(row.relatedTvTmdb.value) : null
            const relatedTitle = row.relatedLabel?.value?.trim()
            if (
                !anchor ||
                !relatedTitle ||
                !relatedTmdbId ||
                !Number.isInteger(relatedTmdbId) ||
                relatedTmdbId <= 0 ||
                relatedTmdbId === anchor.seedTmdbId
            ) continue
            const key = `${anchor.seedTmdbId}->tv:${relatedTmdbId}`
            if (seen.has(key)) continue
            seen.add(key)
            const rawDate = row.relDate?.value?.slice(0, 10) ?? null
            links.push({
                seedTmdbId: anchor.seedTmdbId,
                seedTitle: anchor.seedTitle,
                franchiseId: fId,
                franchiseName: anchor.franchiseName,
                relatedMediaType: 'tv',
                relatedTmdbId,
                relatedTitle,
                releaseDate: rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null,
                posterPath: null,
            })
        }
    }

    // Enrich unique related targets with TMDB poster_path and release_date using
    // a bounded worker pool (concurrency 10) so not-in-library spin-offs render
    // posters without bursting TMDB or requiring extra browser requests. A
    // seed is a library show, whose own poster and date the browser uses
    // first, so it is not looked up.
    const seedSet = new Set(seedIds)
    const targets = new Map<string, { media: 'tv' | 'movie'; id: number }>()
    for (const l of links) {
        if (l.relatedMediaType === 'tv' && seedSet.has(l.relatedTmdbId)) continue
        const k = `${l.relatedMediaType}:${l.relatedTmdbId}`
        if (!targets.has(k)) targets.set(k, { media: l.relatedMediaType, id: l.relatedTmdbId })
    }
    if (!tmdbApiKey && targets.size > 0) complete = false
    if (tmdbApiKey && targets.size > 0) {
        if (targets.size > MAX_ENRICHED_TARGETS) {
            console.warn(`TV spin-off targets: ${targets.size}, looking up posters for the first ${MAX_ENRICHED_TARGETS}`)
        }
        const budget = within(signal, ENRICH_BUDGET_MS)
        // One retry for a 429, after TMDB's Retry-After (at most 5s): the pool
        // runs beside the cron's other TMDB passes, and one 429 would
        // otherwise leave the answer incomplete and unstored for the night.
        const details = async (media: 'tv' | 'movie', id: number): Promise<Response> => {
            for (let attempt = 0; ; attempt++) {
                const res = await lookupFetch(usage, 'tmdb', `${media}/:id`, `${TMDB_BASE_URL}/${media}/${id}?api_key=${tmdbApiKey}&language=en-GB`, {
                    signal: within(budget, 10000),
                })
                if (res.status !== 429 || attempt > 0) return res
                await res.body?.cancel()
                const waitSeconds = Math.min(Math.max(Number(res.headers.get('Retry-After')) || 1, 1), 5)
                await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000))
            }
        }
        const meta = new Map<string, { posterPath: string | null; releaseDate: string | null }>()
        const queue = [...targets.entries()].slice(0, MAX_ENRICHED_TARGETS)
        let cursor = 0
        await Promise.all(
            Array.from({ length: Math.min(10, queue.length) }, async () => {
                while (cursor < queue.length) {
                    const [k, t] = queue[cursor++]
                    try {
                        const res = await details(t.media, t.id)
                        if (!res.ok) {
                            // A 404 is TMDB not having the title, the same answer every time.
                            if (res.status !== 404) complete = false
                            continue
                        }
                        const detail = (await res.json()) as {
                            poster_path?: string | null
                            release_date?: string | null
                            first_air_date?: string | null
                        }
                        const d = (detail.release_date || detail.first_air_date || '').slice(0, 10)
                        meta.set(k, {
                            posterPath: detail.poster_path ?? null,
                            releaseDate: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null,
                        })
                    } catch {
                        // Ignore per-target timeout/network errors so the batch succeeds.
                        complete = false
                    }
                }
            }),
        )
        for (const l of links) {
            const hit = meta.get(`${l.relatedMediaType}:${l.relatedTmdbId}`)
            if (!hit) continue
            if (hit.posterPath) l.posterPath = hit.posterPath
            if (!l.releaseDate && hit.releaseDate) l.releaseDate = hit.releaseDate
        }
    }

    return { links, complete, siblings }
}

// --- Shared film universes ------------------------------------------------
//
// TMDB groups films by collection only, which splits a shared universe into
// small ones ("The Avengers Collection", "Iron Man Collection"). Wikidata has
// the universe as a series: each film carries "part of the series" (P179)
// pointing at it, and its TMDB id as P4947. P179 is read across every rank but
// deprecated, since a film's universe statement is not always its preferred
// one. Media franchise (P8345) is not used: for the MCU it holds only shorts
// and TV specials.
//
// A fixed registry rather than an id the caller names, so the endpoint stays
// a known shape like the rest of the allowlist. Adding a universe is a row.
const FILM_UNIVERSES: { id: string; name: string }[] = [
    { id: 'Q642878', name: 'Marvel Cinematic Universe' },
]

/** Film and film project: no shorts or TV specials. An extended cut shares its film's TMDB id. */
const FILM_TYPES = ['Q11424', 'Q18011172']

/**
 * Per universe, earliest first. A universe film needs one TMDB details call
 * for its title and poster, and the MCU has about 45.
 */
const MAX_UNIVERSE_FILMS = 80
/** Details calls in flight at once, so the lookup does not 429 itself. */
const UNIVERSE_DETAIL_CONCURRENCY = 10

interface FilmUniverseBinding {
    universe?: { value?: string }
    tmdb?: { value?: string }
    label?: { value?: string }
    date?: { value?: string }
}

export interface FilmUniverseMember {
    universeId: string
    universeName: string
    tmdbId: number
    title: string | null
    releaseDate: string | null
    posterPath: string | null
}

/**
 * Where a lookup reports each provider call: `createUsageBatcher` in
 * _shared/api-usage.ts, whose event this is a part of.
 */
export interface UsageRecorder {
    record(event: {
        provider: string
        endpoint: string
        statusCode?: number | null
        outcome?: 'ok' | 'rate_limited' | 'error'
        durationMs?: number | null
    }): void
}

const isoDay = (raw: string | null | undefined): string | null => {
    const day = raw?.slice(0, 10) ?? ''
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null
}

/**
 * Every universe film, or thrown: no answer is returned that is short of
 * films or titles, so whatever this returns is complete when a TMDB key was
 * given.
 */
export async function fetchFilmUniverses(usage: UsageRecorder, options: WikidataLookupOptions = {}): Promise<FilmUniverseMember[]> {
    const { tmdbApiKey, signal } = options
    const names = new Map(FILM_UNIVERSES.map((u) => [u.id, u.name]))
    const sparql = `SELECT ?universe ?tmdb ?label ?date WHERE {
  VALUES ?universe { ${FILM_UNIVERSES.map((u) => `wd:${u.id}`).join(' ')} }
  ?film p:P179 ?statement .
  ?statement ps:P179 ?universe .
  FILTER NOT EXISTS { ?statement wikibase:rank wikibase:DeprecatedRank }
  ?film wdt:P31 ?type .
  VALUES ?type { ${FILM_TYPES.map((id) => `wd:${id}`).join(' ')} }
  ?film wdt:P4947 ?tmdb .
  OPTIONAL { ?film wdt:P577 ?date . }
  OPTIONAL { ?film rdfs:label ?label . FILTER(LANG(?label) = "en") }
}`
    const url = new URL('https://query.wikidata.org/sparql')
    url.searchParams.set('query', sparql)
    const response = await lookupFetch(usage, 'wikidata', 'film-universes', url.toString(), {
        headers: WIKIDATA_HEADERS,
        signal: within(signal),
    })
    if (!response.ok) throw new Error(`Wikidata returned ${response.status}`)
    const payload = (await response.json()) as { results?: { bindings?: FilmUniverseBinding[] } }

    // One row per date and type, so a film arrives several times: keep its
    // earliest date, and its English label as a fallback title.
    const members = new Map<string, FilmUniverseMember>()
    for (const row of payload.results?.bindings ?? []) {
        const universeId = row.universe?.value?.split('/').pop() ?? ''
        const universeName = names.get(universeId)
        const tmdbId = Number(row.tmdb?.value)
        if (!universeName || !Number.isInteger(tmdbId) || tmdbId <= 0) continue
        const key = `${universeId}:${tmdbId}`
        const member = members.get(key) ?? {
            universeId,
            universeName,
            tmdbId,
            title: null,
            releaseDate: null,
            posterPath: null,
        }
        const date = isoDay(row.date?.value)
        if (date && (!member.releaseDate || date < member.releaseDate)) member.releaseDate = date
        const label = row.label?.value?.trim()
        if (label && !member.title) member.title = label
        members.set(key, member)
    }
    // The registry is never empty, so no rows is a failed query rather than
    // an answer, and must not be cached as one.
    if (members.size === 0) throw new Error('Wikidata returned no universe films')

    const byUniverse = new Map<string, FilmUniverseMember[]>()
    for (const member of members.values()) {
        const films = byUniverse.get(member.universeId) ?? []
        films.push(member)
        byUniverse.set(member.universeId, films)
    }
    const list: FilmUniverseMember[] = []
    for (const [universeId, films] of byUniverse) {
        films.sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'))
        if (films.length > MAX_UNIVERSE_FILMS) {
            console.warn(`film universe ${universeId}: ${films.length} films, keeping the earliest ${MAX_UNIVERSE_FILMS}`)
        }
        list.push(...films.slice(0, MAX_UNIVERSE_FILMS))
    }

    // TMDB's own title, poster and release date. Wikidata's English labels
    // come back missing for some films, and its dates are world premieres
    // where TMDB's are the primary release the library already uses.
    if (tmdbApiKey) {
        const ids = [...new Set(list.map((m) => m.tmdbId))]
        const meta = new Map<number, { title: string | null; posterPath: string | null; releaseDate: string | null }>()
        let failed = 0
        for (let start = 0; start < ids.length; start += UNIVERSE_DETAIL_CONCURRENCY) {
            await Promise.all(ids.slice(start, start + UNIVERSE_DETAIL_CONCURRENCY).map(async (id) => {
                try {
                    const res = await lookupFetch(usage, 'tmdb', 'movie/:id', `${TMDB_BASE_URL}/movie/${id}?api_key=${tmdbApiKey}&language=en-GB`, {
                        signal: within(signal),
                    })
                    // A 404 is TMDB not having the film: left to the Wikidata label.
                    if (res.status === 404) return
                    if (!res.ok) { failed++; return }
                    const detail = (await res.json()) as {
                        title?: string | null
                        poster_path?: string | null
                        release_date?: string | null
                    }
                    meta.set(id, {
                        title: detail.title?.trim() || null,
                        posterPath: detail.poster_path ?? null,
                        releaseDate: isoDay(detail.release_date),
                    })
                } catch {
                    failed++
                }
            }))
        }
        // Any other failure (a 429, an outage) would leave the card short of
        // films, or untitled, for the day the client keeps it: fail instead.
        if (failed > 0) throw new Error(`TMDB details failed for ${failed} universe films`)
        for (const m of list) {
            const hit = meta.get(m.tmdbId)
            if (!hit) continue
            if (hit.title) m.title = hit.title
            if (hit.posterPath) m.posterPath = hit.posterPath
            if (hit.releaseDate) m.releaseDate = hit.releaseDate
        }
    }

    return list
}

// --- The nightly cache ----------------------------------------------------

export type WikidataCacheLookup = 'tv-spinoffs' | 'film-universes'

/** One row of `watchlist_wikidata_cache`. */
export interface WikidataCacheRow {
    lookup: WikidataCacheLookup
    /** The ids the browser sends, whole: the lookup itself reads the first `MAX_SPINOFF_SEEDS`. */
    seed_ids: number[]
    results: TvSpinoffLink[] | FilmUniverseMember[]
    synced_at: string
}

/** The spin-off answer for a visitor's seed list, as its cache row. */
export function tvSpinoffCacheRow(seedIds: number[], links: TvSpinoffLink[], syncedAt: string): WikidataCacheRow {
    return { lookup: 'tv-spinoffs', seed_ids: [...seedIds], results: links, synced_at: syncedAt }
}

/** The universe answer, as its cache row. It takes no seeds. */
export function filmUniverseCacheRow(members: FilmUniverseMember[], syncedAt: string): WikidataCacheRow {
    return { lookup: 'film-universes', seed_ids: [], results: members, synced_at: syncedAt }
}

// --- Critic page ids ------------------------------------------------------

/** Wikidata items: Rotten Tomatoes as the "review score by", and its Tomatometer method. */
const ROTTEN_TOMATOES = 'Q105584'
const TOMATOMETER = 'Q108403393'

/** IMDb ids one critic-link query reads. A VALUES list this long answers in about a second. */
export const CRITIC_LINK_BATCH = 250

/**
 * The same patterns as the `*_rt_id_check` and `*_metacritic_id_check`
 * constraints, by kind: a value that fails is dropped here, so one odd
 * Wikidata statement cannot fail the whole night's write.
 */
const RT_ID = { movie: /^m\/[a-z0-9][a-z0-9_-]{0,149}$/, tv: /^tv\/[a-z0-9][a-z0-9_-]{0,149}$/ }
const METACRITIC_ID = { movie: /^movie\/[a-z0-9][a-z0-9_+!-]{0,149}$/, tv: /^tv\/[a-z0-9][a-z0-9_+!-]{0,149}$/ }

export type CriticMedia = 'movie' | 'tv'

export interface CriticTitle {
    imdbId: string
    media: CriticMedia
}

/** One title's critic page ids and Tomatometer, in the shape `set_critic_links` takes. */
export interface CriticLinks {
    imdb_id: string
    rt_id: string | null
    metacritic_id: string | null
    rt_score: number | null
}

export interface CriticBinding {
    imdb?: { value: string }
    rt?: { value: string }
    mc?: { value: string }
    score?: { value: string }
    date?: { value: string }
}

/**
 * Folds the query's rows into one entry per asked title. The OPTIONALs
 * multiply rows, so an id can come back many times: the page id whose prefix
 * fits the title's kind wins (a film's `m/`, a show's `tv/`), the smallest
 * when there are several so the answer does not flip between nights, and the
 * Tomatometer with the latest point-in-time. Every asked id gets an entry, so
 * a page id Wikidata has since removed is cleared.
 */
export function criticLinksFromBindings(bindings: CriticBinding[], titles: CriticTitle[]): CriticLinks[] {
    const entries = new Map(titles.map((title) => [title.imdbId, {
        media: title.media,
        scoreDate: '',
        links: { imdb_id: title.imdbId, rt_id: null, metacritic_id: null, rt_score: null } as CriticLinks,
    }]))
    for (const row of bindings) {
        const entry = entries.get(row.imdb?.value ?? '')
        if (!entry) continue
        const { links } = entry
        const rt = row.rt?.value
        if (rt && RT_ID[entry.media].test(rt) && (!links.rt_id || rt < links.rt_id)) links.rt_id = rt
        const mc = row.mc?.value
        if (mc && METACRITIC_ID[entry.media].test(mc) && (!links.metacritic_id || mc < links.metacritic_id)) links.metacritic_id = mc
        const percent = /^(\d{1,3})%$/.exec(row.score?.value.trim() ?? '')
        const score = percent ? Number(percent[1]) : null
        const date = row.date?.value ?? ''
        if (score !== null && score <= 100 && (
            links.rt_score === null || date > entry.scoreDate || (date === entry.scoreDate && score > links.rt_score)
        )) {
            links.rt_score = score
            entry.scoreDate = date
        }
    }
    return [...entries.values()].map((entry) => entry.links)
}

/**
 * Rotten Tomatoes and Metacritic page ids (P1258, P1712) and the latest
 * Tomatometer (P444 by Rotten Tomatoes, method Tomatometer) for titles, by
 * IMDb id (P345). OMDb returns the scores with no page id, and has mostly
 * stopped returning RT at all. A batch that fails is left out of `links`, so
 * its titles keep what they had.
 */
export async function fetchCriticLinks(
    titles: CriticTitle[],
    signal?: AbortSignal,
    usage?: UsageRecorder,
): Promise<{ links: CriticLinks[]; failedBatches: number }> {
    const valid = titles.filter((title) => /^tt[0-9]{7,10}$/.test(title.imdbId))
    const links: CriticLinks[] = []
    let failedBatches = 0
    for (let start = 0; start < valid.length; start += CRITIC_LINK_BATCH) {
        if (signal?.aborted) {
            failedBatches += Math.ceil((valid.length - start) / CRITIC_LINK_BATCH)
            break
        }
        const batch = valid.slice(start, start + CRITIC_LINK_BATCH)
        const query = `SELECT ?imdb ?rt ?mc ?score ?date WHERE {
  VALUES ?imdb { ${batch.map((title) => `"${title.imdbId}"`).join(' ')} }
  ?item wdt:P345 ?imdb .
  OPTIONAL { ?item wdt:P1258 ?rt }
  OPTIONAL { ?item wdt:P1712 ?mc }
  OPTIONAL {
    ?item p:P444 ?review .
    ?review ps:P444 ?score ; pq:P447 wd:${ROTTEN_TOMATOES} ; pq:P459 wd:${TOMATOMETER} ; wikibase:rank ?rank .
    FILTER(?rank != wikibase:DeprecatedRank)
    OPTIONAL { ?review pq:P585 ?date }
  }
}`
        try {
            links.push(...criticLinksFromBindings(await askWikidata<CriticBinding>(query, signal, 'critic-links', usage), batch))
        } catch {
            failedBatches++
        }
    }
    return { links, failedBatches }
}

// --- Direct streaming deep links -----------------------------------------

/**
 * Recognise a verified streaming-service deep link from a TMDB `homepage` or
 * Wikidata `P856` official website URL. Returns `[platform, normalisedUrl]` or
 * `null` for non-streaming sites, bare home pages, or malformed URLs.
 *
 * Mirror of `watchLinkFromUrl` in `src/features/watchlist/provider-links.ts`.
 */
export function watchLinkFromUrl(raw: string | null | undefined): [string, string] | null {
    if (!raw || typeof raw !== 'string') return null
    let url: URL
    try {
        url = new URL(raw.trim())
    } catch {
        return null
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    const path = url.pathname.replace(/\/+$/, '')
    if (!path || path === '/home' || path === '/en-gb' || path === '/gb') return null

    if (host === 'netflix.com') {
        const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(\d{1,12})$/i.exec(path)
        return m ? ['Netflix', `https://www.netflix.com/title/${m[1]}`] : null
    }
    if (host === 'disneyplus.com') {
        if (/^\/(?:[a-z]{2}-[a-z]{2}\/)?(?:series|movies|browse|video)\/[A-Za-z0-9/_-]+$/i.test(path)) {
            return ['Disney+', `https://www.disneyplus.com${path}`]
        }
        return null
    }
    if (host === 'primevideo.com' || host === 'app.primevideo.com') {
        const m = /^\/(?:region\/[a-z]+\/)?detail\/([A-Za-z0-9]{6,40})/i.exec(path)
        return m ? ['Prime Video', `https://www.primevideo.com/detail/${m[1]}`] : null
    }
    if (host === 'amazon.co.uk' || host === 'amazon.com') {
        const m = /^\/(?:gp\/video\/detail|dp)\/([A-Za-z0-9]{6,40})/i.exec(path)
        return m ? ['Prime Video', `https://www.primevideo.com/detail/${m[1]}`] : null
    }
    if (host === 'tv.apple.com') {
        const m = /^\/(?:[a-z]{2}\/)?(show|movie)\/(?:[^/]+\/)?(umc\.cmc\.[a-z0-9]{6,40})$/i.exec(path)
        if (m) return ['Apple TV+', `https://tv.apple.com/gb/${m[1].toLowerCase()}/${m[2]}`]
        return null
    }
    if (host === 'bbc.co.uk') {
        if (/^\/(?:programmes|iplayer\/episodes|iplayer\/episode)\/[a-z0-9]{6,16}$/i.test(path)) {
            return ['BBC iPlayer', `https://www.bbc.co.uk${path}`]
        }
        return null
    }
    if (host === 'itv.com') {
        if (/^\/watch\/[a-z0-9/-]{3,120}$/i.test(path)) {
            return ['ITVX', `https://www.itv.com${path}`]
        }
        return null
    }
    if (host === 'nowtv.com') {
        if (/^\/watch\/[a-z0-9/-]{3,120}$/i.test(path)) {
            return ['NOW', `https://www.nowtv.com${path}`]
        }
        return null
    }
    if (host === 'paramountplus.com') {
        if (/^\/(?:[a-z]{2}\/)?(?:shows|movies)\/[a-z0-9/_-]{2,120}$/i.test(path)) {
            return ['Paramount+', `https://www.paramountplus.com${path}`]
        }
        return null
    }
    if (host === 'channel4.com') {
        if (/^\/programmes\/[a-z0-9-]{2,120}$/i.test(path)) {
            return ['Channel 4', `https://www.channel4.com${path}`]
        }
        return null
    }
    if (host === 'crunchyroll.com') {
        if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:series|watch)\/G[A-Z0-9]{8,12}(?:\/[A-Za-z0-9_-]+)?$/i.test(path)) {
            return ['Crunchyroll', `https://www.crunchyroll.com${path}`]
        }
        return null
    }
    return null
}

export interface WatchLinkRow {
    imdb_id: string
    watch_links: Record<string, string>
}

export interface WatchLinkBinding {
    imdb?: { value: string }
    netflix?: { value: string }
    disneyM?: { value: string }
    disneyS?: { value: string }
    prime?: { value: string }
    appleM?: { value: string }
    appleS?: { value: string }
    bbc?: { value: string }
    crunchy?: { value: string }
    official?: { value: string }
}

const NETFLIX_ID = /^\d{1,12}$/
const DISNEY_ID = /^[A-Za-z0-9_-]{4,40}$/
const PRIME_ID = /^[A-Za-z0-9]{6,40}$/
const APPLE_ID = /^umc\.cmc\.[a-z0-9]{6,40}$/i
const BBC_ID = /^[a-z0-9]{6,16}$/i
// Only modern Crunchyroll alphanumeric series IDs (e.g. GY3VKX1MR); legacy
// slug-only P4110 values (e.g. hunter-x-hunter) return 404 on /series/<slug>.
const CRUNCHY_ID = /^G[A-Z0-9]{8,12}$/

/** Fold Wikidata streaming ID bindings into one `{ imdb_id, watch_links }` row per title. */
export function watchLinksFromBindings(
    bindings: WatchLinkBinding[],
    titles: CriticTitle[],
): WatchLinkRow[] {
    const entries = new Map(titles.map((title) => [title.imdbId, {
        media: title.media,
        links: {} as Record<string, string>,
    }]))

    const put = (links: Record<string, string>, platform: string, url: string) => {
        if (!links[platform] || url < links[platform]) links[platform] = url
    }

    for (const row of bindings) {
        const entry = entries.get(row.imdb?.value ?? '')
        if (!entry) continue
        const { links, media } = entry

        const netflix = row.netflix?.value.trim()
        if (netflix && NETFLIX_ID.test(netflix)) {
            put(links, 'Netflix', `https://www.netflix.com/title/${netflix}`)
        }
        const disney = (media === 'movie' ? row.disneyM?.value : row.disneyS?.value)?.trim()
        if (disney && DISNEY_ID.test(disney)) {
            const kind = media === 'movie' ? 'movies' : 'series'
            put(links, 'Disney+', `https://www.disneyplus.com/${kind}/_/${disney}`)
        }
        const prime = row.prime?.value.trim()
        if (prime && PRIME_ID.test(prime)) {
            put(links, 'Prime Video', `https://www.primevideo.com/detail/${prime}`)
        }
        const apple = (media === 'movie' ? row.appleM?.value : row.appleS?.value)?.trim()
        if (apple && APPLE_ID.test(apple)) {
            const kind = media === 'movie' ? 'movie' : 'show'
            put(links, 'Apple TV+', `https://tv.apple.com/gb/${kind}/${apple}`)
        }
        const bbc = row.bbc?.value.trim()
        if (bbc && BBC_ID.test(bbc)) {
            const bbcKind = media === 'movie' ? 'episode' : 'episodes'
            put(links, 'BBC iPlayer', `https://www.bbc.co.uk/iplayer/${bbcKind}/${bbc}`)
        }
        const crunchy = row.crunchy?.value.trim()
        if (crunchy && CRUNCHY_ID.test(crunchy)) {
            put(links, 'Crunchyroll', `https://www.crunchyroll.com/series/${crunchy}`)
        }
        const official = watchLinkFromUrl(row.official?.value)
        if (official && !links[official[0]]) {
            links[official[0]] = official[1]
        }
    }

    return [...entries.entries()]
        .filter(([, entry]) => Object.keys(entry.links).length > 0)
        .map(([imdb_id, entry]) => ({ imdb_id, watch_links: entry.links }))
}

/**
 * Fetch per-platform streaming deep links from Wikidata by IMDb id (`P345`).
 * Runs in 250-id batches alongside `fetchCriticLinks` in the nightly sync.
 */
export async function fetchWatchLinks(
    titles: CriticTitle[],
    signal?: AbortSignal,
    usage?: UsageRecorder,
): Promise<{ rows: WatchLinkRow[]; failedBatches: number }> {
    const valid = titles.filter((title) => /^tt[0-9]{7,10}$/.test(title.imdbId))
    const rows: WatchLinkRow[] = []
    let failedBatches = 0
    for (let start = 0; start < valid.length; start += CRITIC_LINK_BATCH) {
        if (signal?.aborted) {
            failedBatches += Math.ceil((valid.length - start) / CRITIC_LINK_BATCH)
            break
        }
        const batch = valid.slice(start, start + CRITIC_LINK_BATCH)
        const query = `SELECT ?imdb ?netflix ?disneyM ?disneyS ?prime ?appleM ?appleS ?bbc ?crunchy ?official WHERE {
  VALUES ?imdb { ${batch.map((title) => `"${title.imdbId}"`).join(' ')} }
  ?item wdt:P345 ?imdb .
  OPTIONAL { ?item wdt:P1874 ?netflix }
  OPTIONAL { ?item wdt:P7595 ?disneyM }
  OPTIONAL { ?item wdt:P7596 ?disneyS }
  OPTIONAL { ?item wdt:P8055 ?prime }
  OPTIONAL { ?item wdt:P9586 ?appleM }
  OPTIONAL { ?item wdt:P9751 ?appleS }
  OPTIONAL { ?item wdt:P827 ?bbc }
  OPTIONAL { ?item wdt:P4110 ?crunchy }
  OPTIONAL { ?item wdt:P856 ?official }
}`
        try {
            rows.push(...watchLinksFromBindings(await askWikidata<WatchLinkBinding>(query, signal, 'watch-links', usage), batch))
        } catch {
            failedBatches++
        }
    }
    return { rows, failedBatches }
}
