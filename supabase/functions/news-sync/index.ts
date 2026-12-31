import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { startBackfill, type BackfillRun } from '../_shared/backfill.ts'
import { requireAdmin } from '../_shared/require-admin.ts'
import { isServiceRoleRequest } from '../_shared/service-role.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { createUsageBatcher, measuredFetch } from '../_shared/api-usage.ts'
import { fetchPublic } from '../_shared/public-fetch.ts'
import { resolveWithDns } from '../_shared/public-address.ts'
import { readCapped } from '../_shared/read-capped.ts'
import { changedRows } from '../_shared/changed-rows.ts'
import { selectAllPages } from '../_shared/select-all-pages.ts'
import { parseFeed } from './feeds.ts'
import { readArenaBoard } from './arena.ts'
import {
  carriedHuggingFaceCheck, eciRows, HF_REPO, huggingFaceDetails, isHuggingFaceRefusal, isMixtureOfExperts, modelRows,
  needsHuggingFaceLookup, type ArenaRow,
} from './catalogue.ts'

/**
 * Refreshes the News section: headlines from every enabled `news_sources`
 * row, the OpenRouter model catalogue (with size and licence from Hugging
 * Face for open-weight models), and four public benchmarks (LMArena Text,
 * Code/WebDev, Vision, and Epoch AI's Capabilities Index). Each part runs on
 * its own, so one source failing leaves the others fresh, and each success is
 * dated in `news_sync_status` so the page can show the oldest. Called by
 * pg_cron every hour, or by the admin.
 */

const USER_AGENT = 'DShyamNews/1.0 (+https://dshyam3.github.io/news)'
const OPENROUTER_MODELS = 'https://openrouter.ai/api/v1/models'
const ARENA_BASE =
  'https://datasets-server.huggingface.co/filter?dataset=lmarena-ai/leaderboard-dataset&split=latest&where=%22category%22%3D%27overall%27'
const LM_ARENAS = [
  { arena: 'text', config: 'text_style_control', minRows: 50 },
  { arena: 'webdev', config: 'webdev', minRows: 30 },
  { arena: 'vision', config: 'vision_style_control', minRows: 30 },
] as const
const EPOCH_ECI = 'https://epoch.ai/data/eci_scores.csv'
const ITEMS_PER_FEED = 20
const FEED_MAX_BYTES = 4 * 1024 * 1024
const KEEP_ITEMS_DAYS = 180
/** Caps one run's Hugging Face lookups; a backlog drains over the runs that follow. */
const HF_LOOKUPS_PER_RUN = 150
/** No new Hugging Face batch starts after this, so a stalled host cannot cost the catalogue upsert that follows. */
const HF_PHASE_MS = 45_000

const ARENA_COMPARED: (keyof ArenaRow)[] = [
  'organization', 'license', 'rating', 'rating_lower', 'rating_upper', 'votes', 'rank', 'published_on',
]

type Usage = ReturnType<typeof createUsageBatcher>

async function fetchMeasured(usage: Usage, url: string, provider: string, endpoint: string, accept: string, timeoutMs = 20_000): Promise<string> {
  const startedAt = Date.now()
  let res: Response
  let body: string
  try {
    res = await fetch(url, {
      headers: { Accept: accept, 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    })
    body = res.ok ? await res.text() : ''
  } catch (err) {
    usage.record({ provider, endpoint, statusCode: null, outcome: 'error', durationMs: Date.now() - startedAt })
    throw err
  }
  usage.record({ provider, endpoint, statusCode: res.status, durationMs: Date.now() - startedAt })
  if (!res.ok) {
    await res.body?.cancel()
    throw Object.assign(new Error(`${provider} ${endpoint} returned ${res.status}`), { status: res.status })
  }
  return body
}

async function getJson(usage: Usage, url: string, provider: string, endpoint: string, timeoutMs?: number): Promise<unknown> {
  return JSON.parse(await fetchMeasured(usage, url, provider, endpoint, 'application/json', timeoutMs))
}

/** Runs `task` over `items`, `width` at a time. */
async function inBatches<T>(items: readonly T[], width: number, task: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += width) {
    await Promise.all(items.slice(i, i + width).map(task))
  }
}

async function syncHeadlines(db: SupabaseClient, usage: Usage, synced: string[]) {
  const { data: all, error } = await db.from('news_sources').select('id, topic, feed_url, enabled')
  if (error) throw error
  const sources = (all ?? []).filter((source) => source.enabled)
  // Turning a source off takes its headlines with it.
  const disabled = (all ?? []).filter((source) => !source.enabled).map((source) => source.id as string)
  if (disabled.length) {
    const { error: disabledError } = await db.from('news_items').delete().in('source_id', disabled)
    if (disabledError) console.error('news-sync: disabled-source prune failed:', disabledError)
  }
  let inserted = 0
  const failed: string[] = []
  const read = async (source: { id: string; feed_url: string }) => {
    try {
      // Feed addresses are data the admin can edit, so every hop passes the address rules.
      const signal = AbortSignal.timeout(15_000)
      const feedFetch = measuredFetch(fetch, usage, 'rss')
      const result = await fetchPublic(source.feed_url, { fetch, resolve: resolveWithDns, signal }, (url) =>
        feedFetch(url, {
          redirect: 'manual',
          signal,
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' },
        }))
      if (!result.ok) throw new Error(result.error)
      if (!result.response.ok) {
        await result.response.body?.cancel()
        throw new Error(`status ${result.response.status}`)
      }
      const { bytes } = await readCapped(result.response, FEED_MAX_BYTES)
      const items = parseFeed(new TextDecoder().decode(bytes), result.url.href, ITEMS_PER_FEED)
      if (items.length === 0) throw new Error('no items parsed')
      const rows = items.map((item) => ({
        source_id: source.id,
        title: item.title,
        url: item.url,
        summary: item.summary,
        // An undated item is dated by when it was first seen, so it sorts with its peers.
        published_at: item.publishedAt ?? new Date().toISOString(),
      }))
      const { data, error: upsertError } = await db
        .from('news_items')
        .upsert(rows, { onConflict: 'url', ignoreDuplicates: true })
        .select('id')
      if (upsertError) throw upsertError
      inserted += data?.length ?? 0
      synced.push(`feed:${source.id}`)
    } catch (err) {
      console.error(`news-sync: feed ${source.id} failed:`, err)
      failed.push(source.id)
    }
  }
  // A headline belongs to the first feed that brings it. Sites the owner follows go last, so to stop following one takes only its own.
  await inBatches(sources.filter((source) => source.topic !== 'followed'), 4, read)
  await inBatches(sources.filter((source) => source.topic === 'followed'), 4, read)
  const cutoff = new Date(Date.now() - KEEP_ITEMS_DAYS * 86_400_000).toISOString()
  const { error: pruneError } = await db.from('news_items').delete().lt('first_seen_at', cutoff)
  if (pruneError) console.error('news-sync: prune failed:', pruneError)
  return { sources: sources.length, inserted, failed }
}

async function syncModels(db: SupabaseClient, usage: Usage) {
  const rows = modelRows(await getJson(usage, OPENROUTER_MODELS, 'openrouter', 'models'))
  // A short catalogue is a failed answer, not a real one: never prune on it.
  if (rows.length < 100) throw new Error(`OpenRouter returned only ${rows.length} models`)

  const { data: existing, error } = await db
    .from('ai_models')
    .select('id, hugging_face_id, parameters_b, license, mixture_of_experts, hf_checked_at')
  if (error) throw error
  const known = new Map((existing ?? []).map((row) => [row.id as string, row]))

  // Size, licence and kind come from Hugging Face once per repo and are carried after.
  const now = Date.now()
  const wanted = new Set<string>()
  for (const row of rows) {
    const repo = row.hugging_face_id
    if (repo && needsHuggingFaceLookup(repo, known.get(row.id), now)) wanted.add(repo)
  }
  const details = new Map<string, ReturnType<typeof huggingFaceDetails>>()
  const experts = new Map<string, boolean | null>()
  // Repos that gave a definitive answer this run, details or a refusal.
  const checked = new Set<string>()
  const deadline = now + HF_PHASE_MS
  await inBatches([...wanted].slice(0, HF_LOOKUPS_PER_RUN), 6, async (repo) => {
    // Past the deadline the rest wait for the next run; what came back is still saved.
    if (!HF_REPO.test(repo) || Date.now() > deadline) return
    try {
      const json = await getJson(
        usage,
        `https://huggingface.co/api/models/${repo}?expand[]=safetensors&expand[]=cardData&expand[]=tags`,
        'huggingface',
        'api/models',
      )
      details.set(repo, huggingFaceDetails(json))
      // Some repos show their card but not their files: the refusal below then still counts as an answer.
      experts.set(repo, isMixtureOfExperts(
        await getJson(usage, `https://huggingface.co/${repo}/resolve/main/config.json`, 'huggingface', 'config.json'),
      ))
      checked.add(repo)
    } catch (err) {
      if (isHuggingFaceRefusal((err as { status?: number }).status)) checked.add(repo)
      else console.error(`news-sync: Hugging Face ${repo} failed:`, err)
    }
  })

  const updatedAt = new Date().toISOString()
  const full = rows.map((row) => {
    const previous = known.get(row.id)
    const prior = row.hugging_face_id === previous?.hugging_face_id ? previous : undefined
    const looked = row.hugging_face_id ? details.get(row.hugging_face_id) : undefined
    return {
      ...row,
      parameters_b: looked?.parameters_b ?? (prior?.parameters_b as number | null) ?? null,
      license: looked?.license ?? (prior?.license as string | null) ?? null,
      mixture_of_experts: (row.hugging_face_id ? experts.get(row.hugging_face_id) : null)
        ?? (prior?.mixture_of_experts as boolean | null) ?? null,
      hf_checked_at: carriedHuggingFaceCheck(
        row.hugging_face_id,
        prior,
        !!row.hugging_face_id && checked.has(row.hugging_face_id),
        updatedAt,
      ),
      updated_at: updatedAt,
    }
  })
  const { error: upsertError } = await db.from('ai_models').upsert(full, { onConflict: 'id' })
  if (upsertError) throw upsertError

  const current = new Set(full.map((row) => row.id))
  const gone = [...known.keys()].filter((id) => !current.has(id))
  if (gone.length) {
    const { error: deleteError } = await db.from('ai_models').delete().in('id', gone)
    if (deleteError) throw deleteError
  }
  return { models: full.length, sized: details.size, removed: gone.length }
}

async function upsertArenaBoard(db: SupabaseClient, arena: string, rows: ArenaRow[], minRows: number) {
  if (rows.length < minRows) throw new Error(`${arena} returned only ${rows.length} rows`)
  const stored = await selectAllPages<Partial<ArenaRow>>(
    (from, to) => db
      .from('ai_arena_scores')
      .select('model_name, organization, license, rating, rating_lower, rating_upper, votes, rank, published_on', { count: 'exact' })
      .eq('arena', arena)
      .order('model_name')
      .range(from, to),
    (row) => row.model_name as string,
  )
  if (stored.error) throw stored.error
  // updated_at records when a row last changed, not when it was last seen.
  const updatedAt = new Date().toISOString()
  const changed = changedRows<ArenaRow>(stored.data, rows, (row) => row.model_name as string, ARENA_COMPARED)
  if (changed.length) {
    const { error } = await db
      .from('ai_arena_scores')
      .upsert(changed.map((row) => ({ ...row, updated_at: updatedAt })), { onConflict: 'arena,model_name' })
    if (error) throw error
  }
  // Models that left this leaderboard: stored names this run did not see.
  const current = new Set(rows.map((row) => row.model_name))
  const gone = stored.data.map((row) => row.model_name as string).filter((name) => !current.has(name))
  for (let i = 0; i < gone.length; i += 100) {
    const { error: deleteError } = await db
      .from('ai_arena_scores')
      .delete()
      .eq('arena', arena)
      // PostgREST list quoting: a name with a quote or backslash must still match.
      .filter('model_name', 'in', `(${gone.slice(i, i + 100).map((name) => `"${name.replace(/["\\]/g, '\\$&')}"`).join(',')})`)
    if (deleteError) throw deleteError
  }
  return { rows: rows.length, written: changed.length, removed: gone.length }
}

async function syncLmArena(db: SupabaseClient, usage: Usage, arena: string, config: string, minRows: number) {
  const rows = await readArenaBoard(arena, (offset, timeoutMs) => {
    const url = `${ARENA_BASE}&config=${config}&offset=${offset}&length=100`
    return getJson(usage, url, 'lmarena', `filter:${arena}`, timeoutMs)
  })
  return upsertArenaBoard(db, arena, rows, minRows)
}

async function syncEpochEci(db: SupabaseClient, usage: Usage) {
  const rows = eciRows(await fetchMeasured(usage, EPOCH_ECI, 'epoch', 'eci_scores.csv', 'text/csv, text/plain;q=0.9'))
  return upsertArenaBoard(db, 'eci', rows, 50)
}

async function syncArena(db: SupabaseClient, usage: Usage, synced: string[]) {
  const results = await Promise.all([
    ...LM_ARENAS.map(({ arena, config, minRows }) =>
      settle(`arena:${arena}`, syncLmArena(db, usage, arena, config, minRows), synced).then((res) => [arena, res] as const)),
    settle('arena:eci', syncEpochEci(db, usage), synced).then((res) => ['eci', res] as const),
  ])
  return Object.fromEntries(results)
}

/** Resolves either way. A success adds `label` to `synced`, where one is given. */
async function settle<T>(label: string, task: Promise<T>, synced?: string[]): Promise<T | { error: string }> {
  try {
    const result = await task
    synced?.push(label)
    return result
  } catch (err) {
    console.error(`news-sync: ${label} failed:`, err)
    return { error: 'failed' }
  }
}

serve(async (req) => {
  const corsHeaders = {
    ...corsOriginHeader(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

  let backfill: BackfillRun | null = null
  let failedRun = true
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!supabaseUrl || !serviceRoleKey || !anonKey) throw new Error('Supabase environment is not configured')

    const authHeader = req.headers.get('Authorization')
    const isServiceRole = isServiceRoleRequest(authHeader, serviceRoleKey)
    if (!isServiceRole) {
      if (!authHeader) return json({ error: 'Unauthorized' }, 401)
      const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
      const denial = await requireAdmin(userClient)
      if (denial) return json({ error: denial.error }, denial.status)
    }

    const db = createClient(supabaseUrl, serviceRoleKey)
    backfill = await startBackfill(db, 'news-sync')
    if (!backfill) return json({ error: 'Already running' }, 409)
    const usage = createUsageBatcher(isServiceRole ? 'cron' : 'edge')
    const synced: string[] = []
    // The three independent groups finish in any order. A partial group
    // still finishes, but the owner should see that a source failed.
    const total = 3
    let done = 0
    let failed = 0
    await backfill.progress({ total, done })
    const report = async (partial: boolean) => {
      if (partial) failed++
      await backfill?.progress({ total, done: ++done, failed })
    }
    const [headlines, models, arena] = await Promise.all([
      settle('headlines', syncHeadlines(db, usage, synced)).then(async result => {
        await report('error' in result || result.failed.length > 0)
        return result
      }),
      settle('models', syncModels(db, usage), synced).then(async result => {
        await report('error' in result)
        return result
      }),
      settle('arena', syncArena(db, usage, synced)).then(async result => {
        await report('error' in result || Object.values(result).some(board => 'error' in board))
        return result
      }),
    ])
    if (synced.length) {
      const syncedAt = new Date().toISOString()
      const { error } = await db
        .from('news_sync_status')
        .upsert(synced.map((source) => ({ source, synced_at: syncedAt })), { onConflict: 'source' })
      if (error) console.error('news-sync: status write failed:', error)
      failedRun = !!error
    }
    await usage.flush()
    return json({ ok: true, headlines, models, arena })
  } catch (error) {
    console.error('news-sync failed:', error)
    return json({ error: 'Failed to sync news' }, 500)
  } finally {
    await backfill?.finish(failedRun)
  }
})
