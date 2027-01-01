import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { oncePerRun, startBackfill, type BackfillRun } from '../_shared/backfill.ts'
import { requireAdmin } from '../_shared/require-admin.ts'
import { isServiceRoleRequest } from '../_shared/service-role.ts'
import { createUsageBatcher } from '../_shared/api-usage.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { resolveWithDns } from '../_shared/public-address.ts'
import { selectAllPages } from '../_shared/select-all-pages.ts'
import { checkLink, isMailLink, nextCheckRow, skippedRow } from './check.ts'

// Checks every saved link and records what it found in `link_checks`, which
// only the owner can read, so the Links page can show them which links have
// stopped working without telling every visitor. Run daily by
// pg_cron (migration 20261126100000_links_check.sql) with the service role;
// the owner may also call it.
//
// SSRF: the URLs come from the `links` table, which only the owner can write,
// and each one -- and every redirect it leads to -- must pass
// checkOutboundUrl (http or https, no credentials, public addresses only)
// before it is requested. Nothing in the request body names a URL.

/** Time for one link, every redirect included. */
const PER_LINK_MS = 10_000
/** No new link is started after this; the rest go first next run. */
const RUN_BUDGET_MS = 45_000
const CONCURRENCY = 4

interface LinkRow {
  id: string
  url: string
}

interface PreviousCheck {
  link_id: string
  url: string
  checked_at: string
  check_failures: number
  failing_since: string | null
}

serve(async (req) => {
  const corsHeaders = {
    ...corsOriginHeader(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  let usage = createUsageBatcher('edge')
  let backfill: BackfillRun | null = null
  let failedRun = true
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      throw new Error('Supabase environment is not configured')
    }

    const authHeader = req.headers.get('Authorization')
    const isServiceRole = isServiceRoleRequest(authHeader, serviceRoleKey)
    if (isServiceRole) usage = createUsageBatcher('cron')
    else {
      if (!authHeader) return json({ error: 'Unauthorized' }, 401)
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      })
      const denial = await requireAdmin(userClient)
      if (denial) return json({ error: denial.error }, denial.status)
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
    backfill = await startBackfill(admin, 'links-daily-check')
    if (!backfill) return json({ error: 'Already running' }, 409)
    const [linksResult, checksResult] = await Promise.all([
      selectAllPages<LinkRow>(
        (from, to) => admin.from('links').select('id, url', { count: 'exact' }).order('id').range(from, to),
        (row) => row.id,
      ),
      selectAllPages<PreviousCheck>(
        (from, to) => admin.from('link_checks').select('link_id, url, checked_at, check_failures, failing_since', { count: 'exact' }).order('link_id').range(from, to),
        (row) => row.link_id,
      ),
    ])
    if (linksResult.error) throw linksResult.error
    if (checksResult.error) throw checksResult.error
    const previous = new Map(
      ((checksResult.data ?? []) as PreviousCheck[]).map(check => [check.link_id, check]),
    )
    // Least recently checked first, so a run cut short by the budget still
    // reaches every link over successive days.
    const lastRun = (link: LinkRow) => previous.get(link.id)?.checked_at ?? ''
    const saved = (linksResult.data ?? []) as LinkRow[]
    const mail = saved.filter((link) => isMailLink(link.url))
    if (mail.length) {
      const now = new Date().toISOString()
      const { error } = await admin
        .from('link_checks')
        .upsert(mail.map((link) => ({ link_id: link.id, ...skippedRow(link.url, now) })), { onConflict: 'link_id' })
      if (error) console.error('links-check: could not save skipped links:', error.message)
    }
    const links = saved.filter((link) => !isMailLink(link.url)).sort((a, b) => lastRun(a).localeCompare(lastRun(b)))

    const startedAt = Date.now()
    const queue = [...links]
    let checked = 0
    let failed = 0
    let writeFailures = 0
    await backfill.progress({ total: links.length, done: 0 })
    const checkOnce = oncePerRun(async url => {
      const checkStarted = Date.now()
      const result = await checkLink(url, {
        fetch,
        resolve: resolveWithDns,
        signal: AbortSignal.timeout(PER_LINK_MS),
      })
      // One record per distinct URL, not per hop: a site that answered at all is a
      // working call, whatever its status. Never the link's host: saved links
      // are the owner's, and these totals are kept forever.
      usage.record({
        provider: 'link_check',
        endpoint: 'check',
        statusCode: result.status,
        outcome: result.status == null ? 'error' : 'ok',
        durationMs: Date.now() - checkStarted,
      })
      return result
    })
    const worker = async () => {
      for (let link = queue.shift(); link; link = queue.shift()) {
        if (Date.now() - startedAt > RUN_BUDGET_MS) return
        const result = await checkOnce(link.url)
        // Stored with the URL it is for: if the owner changes the link
        // mid-run, the page ignores this result and the next run starts its
        // streak afresh.
        const row = nextCheckRow(previous.get(link.id) ?? null, link.url, result, new Date().toISOString())
        const { error: writeError } = await admin
          .from('link_checks')
          .upsert({ link_id: link.id, ...row }, { onConflict: 'link_id' })
        if (writeError) {
          // A link deleted mid-run fails its foreign key here; nothing to keep.
          console.error('links-check: could not save a result:', writeError.message)
          writeFailures++
        } else {
          checked++
          if (row.check_failures > 0) failed++
        }
        await backfill?.progress({ total: links.length, done: checked + writeFailures, failed: failed + writeFailures })
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))

    // `failed`: links that failed this run, whether or not the page flags them yet.
    failedRun = false
    return json({ checked, failed, unchecked: links.length - checked })
  } catch (error) {
    console.error('links-check failed:', error instanceof Error ? error.message : error)
    return json({ error: 'Something went wrong' }, 500)
  } finally {
    await Promise.all([backfill?.finish(failedRun), usage.flush()])
  }
})
