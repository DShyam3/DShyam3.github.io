import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { createUsageBatcher, measuredFetch } from '../_shared/api-usage.ts'
import { claimCooldown, cooldownResponse, releaseCooldown } from '../_shared/cooldown.ts'
import { requireAdmin } from '../_shared/require-admin.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { readPortfolio } from '../_shared/trading212.ts'

/**
 * Reads the owner's Trading 212 account and answers with what it holds. It stores nothing: the page shows what would
 * change, and saves it once the owner says so. The key can only view, and never leaves here.
 */
const API = 'https://live.trading212.com/api/v0/equity'
const COOLDOWN_KEY = 'trading212-sync:manual'
/** Trading 212 allows its list of instruments once every 50 seconds. */
const COOLDOWN_SECONDS = 60

/** What the page can explain; anything else is `failed`. */
type Problem = 'not_set_up' | 'key_refused' | 'busy' | 'failed'

class Refused extends Error {
  problem: Problem
  constructor(problem: Problem, message: string) {
    super(message)
    this.problem = problem
  }
}

serve(async (req) => {
  const corsHeaders = {
    ...corsOriginHeader(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })
  if (req.method !== 'POST') return answer(405, { error: 'failed' })

  const usage = createUsageBatcher()
  try {
    const authorization = req.headers.get('Authorization')
    if (!authorization) return answer(401, { error: 'Unauthorized' })
    const url = Deno.env.get('SUPABASE_URL')!
    const denial = await requireAdmin(createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } }))
    if (denial) return answer(denial.status, { error: denial.error })

    const key = Deno.env.get('TRADING212_API_KEY')?.trim()
    const secret = Deno.env.get('TRADING212_API_SECRET')?.trim()
    if (!key || !secret) return answer(503, { error: 'not_set_up' })

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const wait = await claimCooldown(admin, COOLDOWN_KEY, COOLDOWN_SECONDS)
    if (wait > 0) return cooldownResponse(wait, 'An update from Trading 212', corsHeaders)

    const call = measuredFetch(fetch, usage, 'trading212', (u) => u.pathname.replace('/api/v0/equity/', ''))
    const read = async (path: string): Promise<unknown> => {
      const response = await call(`${API}/${path}`, {
        // Their firewall has refused callers that do not name themselves.
        headers: { Authorization: `Basic ${btoa(`${key}:${secret}`)}`, Accept: 'application/json', 'User-Agent': 'portfolio-reader/1.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
      })
      if (response.ok) return await response.json()
      await response.body?.cancel()
      const problem = response.status === 401 || response.status === 403 ? 'key_refused' : response.status === 429 ? 'busy' : 'failed'
      throw new Refused(problem, `Trading 212 answered ${response.status} for ${path}`)
    }

    try {
      const [summary, positions, instruments] = await Promise.all([
        read('account/summary'),
        read('positions'),
        // Only says which are ETFs. The rest stands without it.
        read('metadata/instruments').catch(() => null),
      ])
      return answer(200, readPortfolio(summary, positions, instruments))
    } catch (error) {
      const problem = error instanceof Refused ? error.problem : 'failed'
      // A key put right should not have to wait. Anything else may have spent their limits.
      if (problem === 'key_refused') await releaseCooldown(admin, COOLDOWN_KEY)
      console.error('trading212-sync failed:', error instanceof Error ? error.message : 'unknown error')
      return answer(502, { error: problem })
    }
  } catch (error) {
    console.error('trading212-sync failed:', error instanceof Error ? error.message : 'unknown error')
    return answer(500, { error: 'failed' })
  } finally {
    await usage.flush()
  }
})
