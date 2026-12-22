import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { requireAdmin } from '../_shared/require-admin.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { selectAllPages } from '../_shared/select-all-pages.ts'
import { createUsageBatcher } from '../_shared/api-usage.ts'
import { readCapped } from '../_shared/read-capped.ts'

type UsageBatcher = ReturnType<typeof createUsageBatcher>

// Route C of the transaction-logo work: resolve a merchant's mark ONCE,
// server-side, and cache it in our own bucket.
//
// The version of this that lives in the browser -- <img src="logohost/tesco">
// -- is the one to avoid. It hands a third party a live feed of where this
// user shops, with their IP and a referrer, one request per rendered row.
// Spend history is precisely what the project's projection rules say never
// leaves the allowlist. Done here instead, an outside host learns only that
// somebody once asked about a brand, with no user attached and no repeat.
//
// What DOES leave this server is a brand's public domain, from the table below.
// A merchant that table does not name -- a person, or a one-off shop that says
// something about its customer -- is never asked about, and nothing from the
// bank's own description is sent.
//
// SSRF: BRANDFETCH_CDN_HOST is the only host this function will touch. Nothing
// in the request body names a host, a URL or a path; if it ever does, this
// becomes an open proxy sitting on the service role key.

function buildCorsHeaders(req: Request) {
  return {
    ...corsOriginHeader(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
}

// Mirror of normaliseMerchant/merchantSlug in src/lib/finance/merchant.ts.
// Deno cannot import from src/, so this is a hand-maintained copy -- the same
// arrangement watchlist-cron-sync documents. Change both together, or a
// merchant will cache under one slug and be looked up under another.
const PROCESSOR_PREFIX = /^(paypal|pp|sq|sqc|sumup|zettle|iz|izettle|stripe|klarna|wpy|worldpay|tsys)\s*\*+\s*/

const merchantSlug = (raw: string): string =>
  raw
    .toLowerCase()
    .trim()
    .replace(PROCESSOR_PREFIX, '')
    .replace(/['’ʼ]s\b/g, 's')
    .replace(/\b([a-z0-9-]+)\.(com|co\.uk|net|org|io|shop)\b/g, ' $1 ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^\s*www\s+/, '')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ /g, '-')

// Alias slug to canonical slug. Mirror of the alias columns in
// src/lib/finance/merchant-directory.ts -- same hand-maintained-copy rule.
const MERCHANT_ALIASES: Record<string, string> = {
  'tesco-stores': 'tesco', 'tesco-express': 'tesco', 'tesco-metro': 'tesco',
  'tesco-superstore': 'tesco',
  'sainsbury-s': 'sainsburys', 'sainsburys-s-mkt': 'sainsburys',
  'sainsburyss-mkts': 'sainsburys', 'sainsburys-local': 'sainsburys', 'j-sainsbury': 'sainsburys',
  'j-sainsbury-plc': 'sainsburys', 'j-sainsburys': 'sainsburys',
  'asda-stores': 'asda', 'asda-superstore': 'asda',
  'wm-morrisons': 'morrisons', 'morrisons-daily': 'morrisons',
  'wm-morrison': 'morrisons', 'w-m-morrison': 'morrisons', 'w-m-morrisons': 'morrisons',
  'w-h-smith': 'whsmith', 'wh-smith': 'whsmith', 'whsmiths': 'whsmith',
  'hmrc-self-assessment': 'hmrc', 'hmrc-paye': 'hmrc', 'hmrc-vat': 'hmrc', 'hmrc-gov-uk': 'hmrc',
  'aldi-stores': 'aldi', 'lidl-gb': 'lidl', 'waitrose-partners': 'waitrose',
  'co-op-group': 'co-op', 'coop': 'co-op', 'the-co-operative': 'co-op',
  'co-op-food': 'co-op',
  'm-s': 'marks-and-spencer', 'marks-spencer': 'marks-and-spencer',
  'm-s-simply-food': 'marks-and-spencer',
  'iceland-foods': 'iceland',
  'amazon-co-uk': 'amazon', 'amznmktplace': 'amazon',
  'amazon-mktplace': 'amazon', 'amazon-marketplace': 'amazon',
  'amzn-mktp': 'amazon',
  'johnlewis': 'john-lewis', 'boots-uk': 'boots', 'b-and-q': 'b-q', 'bq-warehouse': 'b-q',
  'currys-pc-world': 'currys', 'h-and-m': 'h-m', 'hennes-mauritz': 'h-m',
  'apple-store': 'apple', 'apple-bill': 'apple',
  'justeat': 'just-eat', 'ubereats': 'uber-eats',
  'uber-trip': 'uber', 'uber-bv': 'uber', 'ubr': 'uber', 'bolt-eu': 'bolt',
  'mcdonald-s': 'mcdonalds', 'mc-donalds': 'mcdonalds',
  'pret': 'pret-a-manger', 'costa-coffee': 'costa',
  'starbucks-coffee': 'starbucks', 'nando-s': 'nandos',
  'tfl-travel': 'tfl', 'tfl-travel-ch': 'tfl', 'transport-for-london': 'tfl',
  'thetrainline': 'trainline', 'great-western-railway': 'gwr',
  'britishairways': 'british-airways',
  'netflix-com': 'netflix', 'spotify-uk': 'spotify',
  'disneyplus': 'disney-plus', 'disney': 'disney-plus',
  'google-youtube': 'youtube', 'youtube-premium': 'youtube',
  'steam-games': 'steam', 'steamgames': 'steam', 'valve': 'steam',
  'playstation-network': 'playstation', 'sony-playstation': 'playstation',
  'ee-limited': 'ee', 'o2-uk': 'o2', 'telefonica-o2': 'o2', 'h3g-uk': 'three',
  'bt-group': 'bt', 'sky-uk': 'sky', 'sky-digital': 'sky',
  'virginmedia': 'virgin-media', 'octopus': 'octopus-energy',
  'britishgas': 'british-gas', 'tv-licence': 'tv-licensing',
  'pure-gym': 'puregym', 'the-gym-group': 'thegym',
  'burgerking': 'burger-king', 'domino-s': 'dominos', 'dominos-pizza': 'dominos',
  'nhs-prescription': 'nhs', 'royalmail': 'royal-mail',
  'amex': 'american-express', 'americanexpress': 'american-express',
  'costco-wholesale': 'costco', 'b-and-m': 'b-m', 'wilko-retail': 'wilko',
  't-k-maxx': 'tk-maxx', 'tkmaxx': 'tk-maxx', 'sportsdirect': 'sports-direct',
  'j-d-wetherspoon': 'wetherspoon', 'jd-wetherspoon': 'wetherspoon',
  'jd-wetherspoons': 'wetherspoon', 'wetherspoons': 'wetherspoon',
  'lloyds-no': 'wetherspoon', 'revolution-bar': 'revolution-bars',
  'papajohns': 'papa-johns', 'papajohn-s': 'papa-johns',
  'vue-cinemas': 'vue', 'myvue': 'vue', 'holidayextras': 'holiday-extras',
  'lloyds-bank': 'lloyds', 'club-lloyds': 'lloyds', 'b-card': 'barclaycard', 'trading-uk': 'trading212', 'trading-twoonetwo': 'trading212',
  'mytutorweb': 'mytutor', 'santandercards': 'santander', 'sei-master-trust': 'sei',
  'tm-ticketmasteruk': 'ticketmaster', 'ticketmastr': 'ticketmaster', 'booking-com': 'booking', 'chatgpt': 'openai',
}

/**
 * Every brand the directory names, with the domain that identifies it. The
 * keys mirror the canonical column in src/lib/finance/merchant-directory.ts.
 *
 * Stated, never searched for. Brand search is fuzzy and never answers "no such
 * brand": `co op` came back as a Kenyan bank, `hmrc` as a photo of a toy car.
 * A stated domain can only be the brand's. A few are not the UK site: those
 * hold the better icon.
 *
 * Server-side only: the browser resolves logos by slug and never needs a
 * domain, so unlike the alias table the domains are not mirrored in src/.
 */
const MERCHANT_DOMAINS: Record<string, string> = {
  'tesco': 'tesco.com', 'sainsburys': 'sainsburys.co.uk', 'asda': 'asda.com',
  'morrisons': 'morrisons.com', 'aldi': 'aldi.co.uk', 'lidl': 'lidl.co.uk', 'waitrose': 'waitrose.com',
  'co-op': 'coop.co.uk', 'marks-and-spencer': 'marksandspencer.com', 'iceland': 'iceland.co.uk',
  'amazon': 'amazon.com', 'ebay': 'ebay.com', 'argos': 'argos.co.uk', 'whsmith': 'whsmith.co.uk',
  'john-lewis': 'johnlewis.com', 'ikea': 'ikea.com', 'boots': 'boots.com', 'screwfix': 'screwfix.com',
  'b-q': 'diy.com', 'currys': 'currys.co.uk', 'zara': 'zara.com', 'h-m': 'hm.com',
  'uniqlo': 'uniqlo.co.jp', 'apple': 'apple.com', 'deliveroo': 'deliveroo.co.uk',
  'just-eat': 'just-eat.co.uk', 'uber-eats': 'ubereats.com', 'uber': 'uber.com', 'bolt': 'bolt.eu',
  'mcdonalds': 'mcdonalds.com', 'greggs': 'greggs.co.uk', 'pret-a-manger': 'pret.com',
  'costa': 'costa.co.uk', 'starbucks': 'starbucks.com', 'nandos': 'nandos.com',
  'wagamama': 'wagamama.com', 'subway': 'subway.com', 'kfc': 'kfc.com',
  'burger-king': 'bk.com', 'dominos': 'dominos.co.uk', 'tfl': 'tfl.gov.uk',
  'trainline': 'trainline.com', 'national-rail': 'nationalrail.co.uk', 'lner': 'lner.co.uk',
  'gwr': 'gwr.com', 'shell': 'shell.com', 'bp': 'bp.com', 'esso': 'esso.co.uk',
  'ryanair': 'ryanair.com', 'easyjet': 'easyjet.com', 'british-airways': 'britishairways.com',
  'netflix': 'netflix.com', 'spotify': 'spotify.com', 'disney-plus': 'disneyplus.com',
  'youtube': 'youtube.com', 'steam': 'store.steampowered.com', 'playstation': 'playstation.com',
  'nintendo': 'nintendo.com', 'audible': 'audible.co.uk', 'vodafone': 'vodafone.com',
  'ee': 'ee.co.uk', 'o2': 'o2.co.uk', 'three': 'three.co.uk', 'bt': 'bt.com', 'sky': 'sky.com',
  'virgin-media': 'virginmedia.com', 'octopus-energy': 'octopus.energy',
  'british-gas': 'britishgas.co.uk', 'thames-water': 'thameswater.co.uk',
  'tv-licensing': 'tvlicensing.co.uk', 'puregym': 'puregym.com', 'thegym': 'thegymgroup.com',
  'nhs': 'nhs.uk', 'royal-mail': 'royalmail.com', 'american-express': 'americanexpress.com',
  'costco': 'costco.co.uk', 'londis': 'londis.co.uk', 'budgens': 'budgens.co.uk',
  'b-m': 'bmstores.co.uk', 'home-bargains': 'homebargains.co.uk', 'wilko': 'wilko.com',
  'primark': 'primark.com', 'tk-maxx': 'tkmaxx.com', 'sports-direct': 'sportsdirect.com',
  'charles-tyrwhitt': 'charlestyrwhitt.com', 'wetherspoon': 'jdwetherspoon.com',
  'popworld': 'popworldparty.co.uk', 'revolution-bars': 'revolution-bars.co.uk',
  'papa-johns': 'papajohns.com', 'cineworld': 'cineworld.ie', 'vue': 'myvue.com',
  'hostelworld': 'hostelworld.com', 'holiday-extras': 'holidayextras.com', 'lloyds': 'lloydsbank.com',
  'barclaycard': 'barclaycard.co.uk', 'trading212': 'trading212.com', 'freetrade': 'freetrade.io',
  'airbus': 'airbus.com', 'capgemini': 'capgemini.com', 'mytutor': 'mytutor.co.uk',
  'hsbc': 'hsbc.co.uk', 'santander': 'santander.co.uk', 'revolut': 'revolut.com',
  'kraken': 'kraken.com', 'monzo': 'monzo.com', 'chase': 'chase.com', 'vanguard': 'vanguard.com',
  'sei': 'seic.com', 'hmrc': 'gov.uk', 'taco-bell': 'tacobell.co.uk', 'pizza-hut': 'pizzahut.co.uk',
  'franco-manca': 'francomanca.co.uk', 'turtle-bay': 'turtlebay.co.uk',
  'walkabout': 'walkaboutbars.co.uk', 'o-neills': 'oneills.co.uk', 'specsavers': 'specsavers.co.uk',
  'denplan': 'denplan.co.uk', 'everyone-active': 'everyoneactive.com', 'asos': 'asos.com',
  'adidas': 'adidas.co.uk', 'vinted': 'vinted.co.uk', 'decathlon': 'decathlon.co.uk',
  'go-outdoors': 'gooutdoors.co.uk', 'homebase': 'homebase.co.uk', 'card-factory': 'cardfactory.co.uk',
  'world-duty-free': 'worlddutyfree.com', 'ticketmaster': 'ticketmaster.co.uk', 'fixr': 'fixr.co',
  'wizz-air': 'wizzair.com', 'booking': 'booking.com', 'stagecoach': 'stagecoachbus.com',
  'lothian-buses': 'lothianbuses.com', 'ringgo': 'ringgo.co.uk', 'apcoa': 'apcoa.co.uk',
  'lebara': 'lebara.co.uk', 'openai': 'openai.com', 'anthropic': 'anthropic.com',
  'cursor': 'cursor.com', 'google': 'google.com', 'cloudflare': 'cloudflare.com',
}

/**
 * The canonical slug for a normalised merchant, matching on leading whole
 * words. Mirror of directoryEntryFor in src/lib/finance/merchant.ts -- the two
 * must agree or a logo caches under a key the browser never asks for.
 *
 * A real row reads `LIDL GB WOOLSTON LIDL GB WOOLS GB`. The brand is at the
 * front; branch, town and country follow. Whole words only, so `bps-garage`
 * is not BP.
 */
function canonicalSlug(slug: string): string | null {
  const direct = MERCHANT_ALIASES[slug] ?? (Object.hasOwn(MERCHANT_DOMAINS, slug) ? slug : null)
  if (direct) return direct

  const words = slug.split('-').filter(Boolean)
  for (let take = words.length - 1; take > 0; take--) {
    const prefix = words.slice(0, take).join('-')
    const hit = MERCHANT_ALIASES[prefix] ?? (Object.hasOwn(MERCHANT_DOMAINS, prefix) ? prefix : null)
    if (hit) return hit
  }
  return null
}

// The only host this function will talk to. Its CDN turns a domain into an
// image, so a merchant's own site is never fetched and there are no redirects
// to walk across the open web.
const BRANDFETCH_CDN_HOST = 'cdn.brandfetch.io'

/**
 * The square app-style icon, one size for every brand: 256px stays sharp in
 * the largest mark (48px) on a 3x phone. `fallback/404` because the default for
 * a brand with no icon is Brandfetch's own logo, served as a 200 -- which is
 * how EE, Shell and Vue all came to wear the same black "B". A 404 is a miss,
 * and a miss draws initials.
 */
const iconUrl = (domain: string, clientId: string): string =>
  `https://${BRANDFETCH_CDN_HOST}/${encodeURIComponent(domain)}/w/256/h/256/fallback/404/type/icon?c=${encodeURIComponent(clientId)}`

/**
 * Brandfetch allows 200 requests per 5 minutes per IP, and edge functions
 * share an egress IP with whatever else is running. Each merchant costs one,
 * and the limiter lets two runs through a window, so 90 stays under it and
 * finishes inside the function's wall clock. Whatever is left over is reported
 * back and picked up by the next run.
 */
const MAX_LOOKUPS_PER_RUN = 90
const SPACING_MS = 250

const MAX_BYTES = 256 * 1024

/**
 * Content sniffing by magic bytes, not by the Content-Type header.
 *
 * The header is the remote host's claim about its own file. This decides what
 * actually goes into a public bucket, so it reads the file.
 */
function sniffImage(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null
  const b = bytes
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  const ascii = (i: number, s: string) =>
    s.split('').every((c, k) => b[i + k] === c.charCodeAt(0))
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp'
  return null
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Raised when Brandfetch rate-limits us, so the run stops instead of
 *  recording a wall of misses that are not misses. */
class RateLimited extends Error {}

/** Raised when Brandfetch could not be reached or broke, which says nothing
 *  about the brand: recorded as a miss, it would never be asked about again. */
class Unavailable extends Error {}

/**
 * Fetch image bytes from a Brandfetch URL.
 *
 * Redirects are followed by hand, one hop at a time, because the allowlist has
 * to be re-checked on every one. `redirect: 'follow'` checks only the URL we
 * start from: a 302 from the CDN to 169.254.169.254 or 127.0.0.1 would then be
 * issued by this function, which holds the service role key, and the
 * magic-byte sniff would not stop it -- that bounds what gets *stored*, not
 * what gets *requested*, and the request is the whole of an SSRF. AGENTS.md
 * requires the host check before the request, which means before each of them.
 */
const MAX_IMAGE_REDIRECTS = 3

/** https, and the one allowed host. The only URLs this function may fetch. */
const allowedImageUrl = (candidate: string, base?: URL): URL | null => {
  let url: URL
  try {
    url = base ? new URL(candidate, base) : new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.hostname !== BRANDFETCH_CDN_HOST) return null
  return url
}

async function fetchImage(
  rawUrl: string,
  usage: UsageBatcher,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  let url = allowedImageUrl(rawUrl)
  if (!url) return null

  let res: Response
  let hops = 0
  for (;;) {
    const t0 = Date.now()
    try {
      res = await fetch(url.toString(), {
        headers: { 'Accept': 'image/*' },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      })
      usage.record({
        provider: 'brandfetch',
        endpoint: 'cdn/icon',
        statusCode: res.status,
        durationMs: Date.now() - t0,
      })
    } catch {
      usage.record({
        provider: 'brandfetch',
        endpoint: 'cdn/icon',
        statusCode: null,
        outcome: 'error',
        durationMs: Date.now() - t0,
      })
      throw new Unavailable()
    }

    if (res.status < 300 || res.status > 399) break

    // A redirect: re-validate the target before following it, and never
    // follow more than a few -- a loop inside the allowlist is still a loop.
    await res.body?.cancel()
    if (hops >= MAX_IMAGE_REDIRECTS) return null
    const location = res.headers.get('location')
    if (!location) return null
    const next = allowedImageUrl(location, url)
    if (!next) return null
    url = next
    hops += 1
  }

  if (res.status === 429) {
    await res.body?.cancel()
    throw new RateLimited()
  }
  if (res.status !== 404 && !res.ok) {
    await res.body?.cancel()
    throw new Unavailable()
  }
  if (!res.ok) {
    await res.body?.cancel()
    return null
  }

  const declared = Number(res.headers.get('content-length') || '0')
  if (declared > MAX_BYTES) {
    await res.body?.cancel()
    return null
  }

  const { bytes, whole } = await readCapped(res, MAX_BYTES)
  if (!whole || bytes.byteLength === 0) return null

  // Magic bytes, not their Content-Type header, and deliberately no SVG: an
  // SVG served from our own storage origin can execute script if a person
  // opens it directly, which is not a trade worth a sharper logo.
  const contentType = sniffImage(bytes)
  if (!contentType) return null
  return { bytes, contentType }
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req)

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const usage = createUsageBatcher('edge')
  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    // Asks public.is_admin() through the caller's own JWT, so this function and
    // every RLS policy agree on who an administrator is.
    const denial = await requireAdmin(userClient)
    if (denial) {
      return new Response(JSON.stringify({ error: denial.error }), {
        status: denial.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

    // A run can spend up to MAX_LOOKUPS_PER_RUN of Brandfetch's 200 per
    // five minutes. Two runs a window stays under it however the function is
    // called; after a bank sync, which has its own cooldown, it never binds.
    const { data: overLimit, error: limitError } = await supabaseAdmin.rpc('check_rate_limit', {
      p_key: 'merchant-logo-cache',
      p_limit: 2,
      p_window_seconds: 300,
    })
    if (limitError) console.error('logo cache limit check failed, allowing request:', limitError.message)
    if (overLimit === true) {
      return new Response(JSON.stringify({ error: 'Too many requests', retry_after: 300 }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '300' },
      })
    }

    const clientId = Deno.env.get('BRANDFETCH_CLIENT_ID')
    if (!clientId) {
      console.error('BRANDFETCH_CLIENT_ID is not set; cannot resolve logos')
      return new Response(JSON.stringify({ error: 'Something went wrong' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // `refresh` re-resolves merchants already recorded as misses. Without it a
    // brand that arrives in the index later stays missing forever; with it as
    // the default, every run would re-walk the whole long tail.
    const body = await req.json().catch(() => ({}))
    const refresh = body?.refresh === true

    // Which merchants the ledger actually contains. Nothing is looked up for a
    // brand nobody here has paid. Paged: one plain select stops at the Data
    // API's 1,000 rows, which left most of the ledger's merchants unseen. A
    // write landing mid-read (a sync still importing history) can fail the
    // whole top-up after the pager's retry; the caller is fire-and-forget, so
    // new merchants then wait for the next sync. Acceptable for decoration.
    const { data: rows, error: rowsError } = await selectAllPages<{ id: string; merchant: string | null }>(
      (from, to) => supabaseAdmin
        .from('finance_transactions')
        .select('id, merchant', { count: 'exact' })
        .not('merchant', 'is', null)
        .order('id')
        .range(from, to),
      (row) => row.id,
    )
    if (rowsError) {
      console.error('Failed to read merchants:', rowsError.message)
      return new Response(JSON.stringify({ error: 'Failed to read merchants' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Counted per canonical slug, so five spellings of one supermarket are one
    // merchant seen five times rather than five merchants seen once.
    const occurrences = new Map<string, number>()
    // Banks are brands the ledger holds without paying them: a card's issuer
    // rarely appears as a merchant on it. Account issuers and connected
    // providers join the merchant names so each account can wear its mark.
    // Decoration, so a failed read just leaves those to their initials.
    const [accounts, connections] = await Promise.all([
      supabaseAdmin.from('finance_bank_accounts').select('issuer'),
      supabaseAdmin.from('finance_truelayer_connection').select('provider_name'),
    ])
    const names = [
      ...(rows ?? []).map(row => row.merchant),
      ...(accounts.data ?? []).map(row => row.issuer),
      ...(connections.data ?? []).map(row => row.provider_name),
    ]
    for (const raw of names) {
      if (!raw) continue
      const alias = merchantSlug(raw)
      if (!alias) continue
      // Unrecognised merchants are not counted, not queried and never sent.
      // The directory is the allowlist: a person, or a one-off shop that says
      // something about its customer, is not in it.
      const slug = canonicalSlug(alias)
      if (!slug) continue
      occurrences.set(slug, (occurrences.get(slug) ?? 0) + 1)
    }

    const { data: known, error: knownError } = await supabaseAdmin
      .from('finance_merchant_logos')
      .select('slug, storage_path, source_domain')
    if (knownError) {
      console.error('Failed to read known merchant logos:', knownError.message)
      return new Response(JSON.stringify({ error: 'Failed to read merchant logos' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Reconcile first: anything cached under a slug the directory no longer
    // names is removed, index row and stored object together.
    //
    // So is a row whose image came from a domain other than the brand's stated
    // one. Making this part of the normal run
    // means the cache converges on whatever the table above says: purged here,
    // the slug is eligible again in this same run.
    const stale = (known ?? [])
      .map(row => row as { slug: string; storage_path: string | null; source_domain: string | null })
      .filter(row => row.source_domain !== MERCHANT_DOMAINS[row.slug])

    // An index row goes only once its object is gone. Deleting the row
    // regardless would orphan the object: nothing else records the path, so
    // no later run could find it to retry. A remove() without an error means
    // every path is gone -- storage leaves an already-missing object out of
    // its result rather than failing -- so only an error keeps rows back.
    let purged = 0
    if (stale.length > 0) {
      const paths = stale
        .map(row => row.storage_path)
        .filter((path): path is string => typeof path === 'string' && path.length > 0)
      let removeFailed = false
      if (paths.length > 0) {
        const { error: removeError } = await supabaseAdmin.storage
          .from('merchant-logos')
          .remove(paths)
        if (removeError) {
          console.warn('Could not remove stale logos:', removeError.message)
          removeFailed = true
        }
      }

      const clearable = stale
        .filter(row => !removeFailed || !row.storage_path)
        .map(row => row.slug)
      if (clearable.length < stale.length) {
        console.warn(`Kept ${stale.length - clearable.length} stale logo rows whose objects were not removed`)
      }
      if (clearable.length > 0) {
        const { error: deleteError } = await supabaseAdmin
          .from('finance_merchant_logos')
          .delete()
          .in('slug', clearable)
        if (deleteError) {
          console.warn('Could not clear stale logo rows:', deleteError.message)
        } else {
          purged = clearable.length
        }
      }
    }

    const staleSlugs = new Set(stale.map(row => row.slug))
    const skip = new Set<string>()
    for (const row of known ?? []) {
      const r = row as { slug: string; storage_path: string | null }
      if (staleSlugs.has(r.slug)) continue
      if (r.storage_path || !refresh) skip.add(r.slug)
    }

    const eligible = [...occurrences.entries()]
      .filter(([slug]) => !skip.has(slug))
      // Most-seen first, so a capped run spends its budget where the logo will
      // be looked at most.
      .sort((a, b) => b[1] - a[1])
      .map(([slug]) => slug)

    const todo = eligible.slice(0, MAX_LOOKUPS_PER_RUN)

    let cached = 0
    let missed = 0
    let rateLimited = false

    for (const [index, slug] of todo.entries()) {
      if (index > 0) await sleep(SPACING_MS)

      const domain = MERCHANT_DOMAINS[slug]
      let image: { bytes: Uint8Array; contentType: string } | null = null

      try {
        image = await fetchImage(iconUrl(domain, clientId), usage)
      } catch (err) {
        if (err instanceof RateLimited) {
          // Stop cleanly. Nothing is recorded for this merchant, so the next
          // run retries it rather than treating a throttle as "no such brand".
          rateLimited = true
          break
        }
        if (err instanceof Unavailable) continue
        throw err
      }

      if (!image) {
        // A recorded miss, so the next run does not ask about this one again.
        // Written only where no file is recorded: an overlapping run may just
        // have stored one, and nulling its path would orphan that object.
        const miss = {
          storage_path: null,
          source_domain: domain,
          resolved_at: new Date().toISOString(),
        }
        const { data: marked } = await supabaseAdmin
          .from('finance_merchant_logos')
          .update(miss)
          .eq('slug', slug)
          .is('storage_path', null)
          .select('slug')
        if (!marked?.length) {
          await supabaseAdmin
            .from('finance_merchant_logos')
            .upsert({ slug, ...miss }, { onConflict: 'slug', ignoreDuplicates: true })
        }
        missed++
        continue
      }

      // A random object name, never the slug. The bucket is public so the
      // images load by URL, and a brand-named key let anyone confirm a guess
      // ("aldi.webp" exists, so the owner shops there). The admin-only index
      // is now the only place that maps a brand to its file.
      const storagePath = `${crypto.randomUUID()}.${EXTENSIONS[image.contentType]}`
      const { error: uploadError } = await supabaseAdmin.storage
        .from('merchant-logos')
        .upload(storagePath, image.bytes, {
          contentType: image.contentType,
          upsert: false,
          cacheControl: '604800',
        })

      if (uploadError) {
        missed++
        continue
      }

      // Claim the index row only while it records no file. Two runs can
      // overlap (every sync fires this, and the limiter lets two through in
      // five minutes), and with random names an object no row records is an
      // orphan nothing will ever clean up. So a row that already has a file,
      // or a write that fails, means this upload is removed again.
      const recorded = {
        storage_path: storagePath,
        source_domain: domain,
        resolved_at: new Date().toISOString(),
      }
      const { data: filled, error: updateError } = await supabaseAdmin
        .from('finance_merchant_logos')
        .update(recorded)
        .eq('slug', slug)
        .is('storage_path', null)
        .select('slug')
      let claimed = !updateError && (filled?.length ?? 0) > 0
      let lostRace = false
      if (!updateError && !claimed) {
        // No empty row to fill: insert, unless a row was written meanwhile.
        const { data: inserted, error: insertError } = await supabaseAdmin
          .from('finance_merchant_logos')
          .upsert({ slug, ...recorded }, { onConflict: 'slug', ignoreDuplicates: true })
          .select('slug')
        if (!insertError) {
          claimed = (inserted?.length ?? 0) > 0
          lostRace = !claimed
        }
      }
      if (!claimed && !lostRace) {
        // A write failed, or its answer was lost. Read back before removing
        // anything, so a write that did commit keeps its file.
        const { data: current } = await supabaseAdmin
          .from('finance_merchant_logos')
          .select('storage_path')
          .eq('slug', slug)
          .maybeSingle()
        claimed = current?.storage_path === storagePath
      }
      if (!claimed) {
        const { error: removeError } = await supabaseAdmin.storage.from('merchant-logos').remove([storagePath])
        if (removeError) console.warn('Could not remove an unrecorded logo upload:', removeError.message)
        missed++
        continue
      }
      cached++
    }

    return new Response(JSON.stringify({
      success: true,
      merchants_seen: occurrences.size,
      eligible: eligible.length,
      purged,
      attempted: cached + missed,
      cached,
      missed,
      rate_limited: rateLimited,
      remaining: eligible.length - cached - missed,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (_error) {
    // Generic on the wire, detail in the function logs.
    return new Response(JSON.stringify({ error: 'Something went wrong' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } finally {
    await usage.flush()
  }
})
