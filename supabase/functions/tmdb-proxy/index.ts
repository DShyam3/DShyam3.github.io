import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { addressBlock, clientAddress } from '../_shared/client-address.ts'
import { createUsageBatcher, recordApiUsage } from '../_shared/api-usage.ts'
import { fetchFilmUniverses, fetchTvSpinoffs, parseSpinoffSeedIds } from '../_shared/wikidata-lookups.ts'

const TMDB_API_KEY = Deno.env.get('TMDB_API_KEY')
const TMDB_BASE_URL = 'https://api.themoviedb.org/3'

// This proxy is intentionally reachable without a Supabase session, since it
// backs the public Watchlist page. To stop it being abused as a free,
// unlimited generic TMDB proxy (which would burn the shared API key's
// quota), only known endpoint shapes actually used by the app are allowed.
const ALLOWED_ENDPOINT_PATTERNS = [
    /^search\/(movie|tv|person)$/,
    /^discover\/(movie|tv)$/,
    /^trending\/(movie|tv)\/week$/,
    /^(movie|tv)\/\d+\/recommendations$/,
    /^movie\/\d+$/,
    /^tv\/\d+$/,
    /^tv\/\d+\/season\/\d+$/,
    /^tv\/\d+\/episode_groups$/,
    /^tv\/episode_group\/[a-f0-9]{16,32}$/i,
    // A film collection's parts, for Franchises: which films a collection
    // holds is the one thing the library's own rows cannot answer.
    /^collection\/\d+$/,
    /^person\/\d+\/combined_credits$/,
]

function buildCorsHeaders(req: Request) {
    return {
        ...corsOriginHeader(req),
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Vary': 'Origin',
    }
}

// --- Rate limiting -------------------------------------------------------
//
// The origin allowlist above is enforced by *browsers*. curl ignores it, so
// without this the endpoint allowlist bounds what can be proxied but not how
// much: a loop could burn the whole TMDB quota and leave the public Watchlist
// with nothing to show.
//
// The counter lives in Postgres, not in this module. An in-memory Map was the
// obvious cheap answer and it does nothing here -- the Edge Runtime does not
// reuse an isolate between requests at this traffic level, so module state is
// empty on every call. Measured: 90 requests in 2 seconds all passed, with a
// diagnostic header reporting a map size of 0 every time.
const WINDOW_SECONDS = 60
const MAX_REQUESTS_PER_WINDOW = 120
// Interactive single-title detail lookups ("Add to library" / "Seen it") get
// their own bucket so background Discover or Franchise bursts cannot lock out
// adding items.
const DETAIL_LIMIT = 60
const DETAIL_ENDPOINT_PATTERN = /^(movie|tv)\/\d+$/

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

/**
 * The limiter key: the visitor's address (see _shared/client-address.ts). This
 * limiter only protects shared API quota; it is not an authentication or
 * authorization boundary.
 *
 * Prefixed, because `rate_limits` also holds the admin cooldowns
 * (`truelayer-sync:manual`, `watchlist-sync:full`, ...). A bare header value
 * could otherwise name one of those keys and hold a manual sync off.
 */
function callerKey(req: Request): string {
    const address = clientAddress(req)
    return `tmdb-proxy:${address ? addressBlock(address) : 'unknown'}`
}

/**
 * Counts the hit and reports whether the caller is over the limit.
 *
 * Fails open. If the database is unreachable the visitor still gets their
 * page: a rate limiter that takes the site down when it breaks is worse than
 * the abuse it prevents, and what is being protected here is a free API
 * quota rather than data.
 */
async function isRateLimited(
    key: string,
    limit = MAX_REQUESTS_PER_WINDOW,
    windowSeconds = WINDOW_SECONDS,
): Promise<boolean> {
    try {
        const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/check_rate_limit`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                apikey: SERVICE_ROLE_KEY,
                Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
            },
            body: JSON.stringify({
                p_key: key,
                p_limit: limit,
                p_window_seconds: windowSeconds,
            }),
        })
        if (!response.ok) return false
        return (await response.json()) === true
    } catch (error) {
        console.error('rate limit check failed, allowing request:', error)
        return false
    }
}

// --- Wikidata lookups ------------------------------------------------------
//
// The spin-off and film-universe lookups live in _shared/wikidata-lookups.ts,
// which watchlist-cron-sync also runs nightly to fill watchlist_wikidata_cache.
// The browser reads that table first and asks here only when it has no row
// for its seed list.

// One universe call costs one SPARQL query and a details call per film, and
// every caller rebuilds the same answer. The client asks once a day per
// browser, so a second, tighter limit bounds what a loop can spend.
const UNIVERSE_LIMIT = 6
const UNIVERSE_WINDOW_SECONDS = 600

// One spin-off call costs four SPARQL queries and up to 150 details calls,
// and shares the cron's Wikidata user agent, so a loop would throttle the
// nightly cache too. A browser asks once a day per seed list, but every
// library change makes a new list, so the owner adding a run of shows gets
// twice the universe allowance.
const SPINOFF_LIMIT = 12
const SPINOFF_WINDOW_SECONDS = 600

/** As /dev lists it: a Wikidata lookup under its own name, as on success. */
const usageEndpoint = (endpoint: string) =>
    endpoint.startsWith('wikidata/') ? endpoint.slice('wikidata/'.length) : endpoint

function cacheControlFor(endpoint: string): string {
    if (
        endpoint === 'wikidata/tv-spinoffs' ||
        endpoint === 'wikidata/film-universes' ||
        endpoint.startsWith('collection/') ||
        endpoint.startsWith('person/') ||
        endpoint.startsWith('movie/') ||
        /^tv\/\d+\/season\/\d+$/.test(endpoint)
    ) {
        return 'public, max-age=3600, s-maxage=86400'
    }
    return 'public, max-age=900, s-maxage=3600'
}

// Offload non-critical telemetry writes so responses return immediately.
function runInBackground(task: Promise<unknown>): void {
    const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime
    if (typeof runtime?.waitUntil === 'function') {
        runtime.waitUntil(task.catch((err) => console.error('tmdb-proxy background task failed:', err)))
    } else {
        void task.catch((err) => console.error('tmdb-proxy background task failed:', err))
    }
}

serve(async (req) => {
    const startedAt = Date.now()
    const corsHeaders = buildCorsHeaders(req)

    // Handle CORS
    if (req.method === 'OPTIONS') {
        return new Response('ok', {
            headers: {
                ...corsHeaders,
                'Access-Control-Max-Age': '86400',
            },
        })
    }

    const reqEndpoint = new URL(req.url).searchParams.get('endpoint') || 'unknown'
    const isDetailLookup = DETAIL_ENDPOINT_PATTERN.test(reqEndpoint)
    const rateLimitKey = isDetailLookup ? `${callerKey(req)}:details` : callerKey(req)
    const rateLimitCap = isDetailLookup ? DETAIL_LIMIT : MAX_REQUESTS_PER_WINDOW

    if (await isRateLimited(rateLimitKey, rateLimitCap)) {
        runInBackground(recordApiUsage({
            provider: reqEndpoint.startsWith('wikidata/') ? 'wikidata' : 'tmdb',
            endpoint: usageEndpoint(reqEndpoint),
            statusCode: 429,
            outcome: 'rate_limited',
            durationMs: Date.now() - startedAt,
        }))
        return new Response(JSON.stringify({ error: 'Too many requests' }), {
            status: 429,
            headers: {
                ...corsHeaders,
                'Content-Type': 'application/json',
                'Retry-After': String(WINDOW_SECONDS),
            },
        })
    }

    try {
        const { searchParams } = new URL(req.url)
        const endpoint = searchParams.get('endpoint')

        if (!endpoint) {
            return new Response(JSON.stringify({ error: 'Endpoint is required' }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        if (endpoint === 'wikidata/tv-spinoffs') {
            if (await isRateLimited(`${callerKey(req)}:tv-spinoffs`, SPINOFF_LIMIT, SPINOFF_WINDOW_SECONDS)) {
                runInBackground(recordApiUsage({
                    provider: 'wikidata',
                    endpoint: 'tv-spinoffs',
                    statusCode: 429,
                    outcome: 'rate_limited',
                    durationMs: Date.now() - startedAt,
                }))
                return new Response(JSON.stringify({ error: 'Too many requests' }), {
                    status: 429,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json',
                        'Retry-After': String(SPINOFF_WINDOW_SECONDS),
                    },
                })
            }
            const ids = parseSpinoffSeedIds(searchParams.get('ids'))
            const usage = createUsageBatcher()
            try {
                const { links: results } = await fetchTvSpinoffs(ids, { tmdbApiKey: TMDB_API_KEY, usage })
                runInBackground(recordApiUsage({
                    provider: 'wikidata',
                    endpoint: 'tv-spinoffs',
                    statusCode: 200,
                    outcome: 'ok',
                    durationMs: Date.now() - startedAt,
                }))
                return new Response(JSON.stringify({ results }), {
                    status: 200,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json',
                        'Cache-Control': cacheControlFor(endpoint),
                    },
                })
            } finally {
                runInBackground(usage.flush())
            }
        }

        if (endpoint === 'wikidata/film-universes') {
            if (await isRateLimited(`${callerKey(req)}:film-universes`, UNIVERSE_LIMIT, UNIVERSE_WINDOW_SECONDS)) {
                runInBackground(recordApiUsage({
                    provider: 'wikidata',
                    endpoint: 'film-universes',
                    statusCode: 429,
                    outcome: 'rate_limited',
                    durationMs: Date.now() - startedAt,
                }))
                return new Response(JSON.stringify({ error: 'Too many requests' }), {
                    status: 429,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json',
                        'Retry-After': String(UNIVERSE_WINDOW_SECONDS),
                    },
                })
            }
            const usage = createUsageBatcher()
            try {
                const results = await fetchFilmUniverses(usage, { tmdbApiKey: TMDB_API_KEY })
                runInBackground(recordApiUsage({
                    provider: 'wikidata',
                    endpoint: 'film-universes',
                    statusCode: 200,
                    outcome: 'ok',
                    durationMs: Date.now() - startedAt,
                }))
                return new Response(JSON.stringify({ results }), {
                    status: 200,
                    headers: {
                        ...corsHeaders,
                        'Content-Type': 'application/json',
                        'Cache-Control': cacheControlFor(endpoint),
                    },
                })
            } finally {
                runInBackground(usage.flush())
            }
        }

        if (!ALLOWED_ENDPOINT_PATTERNS.some((pattern) => pattern.test(endpoint))) {
            return new Response(JSON.stringify({ error: 'Endpoint not allowed' }), {
                status: 403,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        // Filter out restricted search params and build the TMDB URL
        const tmdbParams = new URLSearchParams()
        searchParams.forEach((value, key) => {
            if (key !== 'endpoint') {
                tmdbParams.append(key, value)
            }
        })
        tmdbParams.append('api_key', TMDB_API_KEY || '')

        const response = await fetch(`${TMDB_BASE_URL}/${endpoint}?${tmdbParams.toString()}`, {
            signal: AbortSignal.timeout(15_000),
        })
        const data = await response.json()
        runInBackground(recordApiUsage({
            provider: 'tmdb',
            endpoint,
            statusCode: response.status,
            durationMs: Date.now() - startedAt,
        }))

        // TMDB's own status, not a blanket 200. Its 404 and 429 bodies carry
        // no `id`, and a caller told "OK" reads that as "nothing changed"
        // rather than as a failure it should report.
        return new Response(JSON.stringify(data), {
            status: response.status,
            headers: {
                ...corsHeaders,
                'Content-Type': 'application/json',
                ...(response.ok ? { 'Cache-Control': cacheControlFor(endpoint) } : {}),
            },
        })
    } catch (error) {
        runInBackground(recordApiUsage({
            provider: reqEndpoint.startsWith('wikidata/') ? 'wikidata' : 'tmdb',
            endpoint: usageEndpoint(reqEndpoint),
            statusCode: 502,
            outcome: 'error',
            durationMs: Date.now() - startedAt,
        }))
        // Detail goes to the function log, not to the caller: `error.message`
        // here can carry the upstream URL, which has the TMDB key in it.
        console.error('tmdb-proxy failed:', error)
        return new Response(JSON.stringify({ error: 'Upstream request failed' }), {
            status: 502,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    }
})
