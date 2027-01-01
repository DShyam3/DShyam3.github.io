import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'

type Counts = { total: number; done: number; filled?: number; failed?: number }
type Job = 'watchlist-cron-sync' | 'books-nightly-fill' | 'links-daily-check' | 'merchant-logo-nightly' | 'news-sync'

export interface BackfillRun {
  progress(counts: Counts): Promise<void>
  finish(failed?: boolean): Promise<void>
}

export async function startBackfill(admin: SupabaseClient, job: Job): Promise<BackfillRun | null> {
  const { data: id, error } = await admin.rpc('start_backfill_run', { p_job: job })
  if (error || (id !== null && (!Number.isSafeInteger(id) || id <= 0))) throw new Error('Could not claim job')
  if (id === null) return null

  let latest: Counts = { total: 0, done: 0 }
  let lastWrite = -Infinity
  let pending = Promise.resolve()
  let closed = false
  const write = (finished: boolean) => {
    // Serialise slow writes so a delayed progress update cannot overwrite final counts.
    pending = pending.then(async () => {
      const { error } = await admin.from('job_runs').update({
        ...latest, ...(finished && { finished_at: new Date().toISOString() }),
      }).eq('id', id)
      if (error) throw error
    }).catch(() => { console.warn('Could not save job progress', job) })
    return pending
  }
  return {
    async progress(counts) {
      if (closed || counts.done < latest.done) return
      latest = { ...counts }
      if (Date.now() - lastWrite < 5000) return
      lastWrite = Date.now()
      await write(false)
    },
    async finish(failed = false) {
      if (closed) return
      closed = true
      if (failed) latest.failed = Math.max(1, latest.failed ?? 0)
      await write(true)
    },
  }
}

// Keep small answers and in-flight requests for this worker only. Each row still saves independently.
export function oncePerRun<T>(fetchOne: (key: string) => Promise<T>) {
  const results = new Map<string, Promise<T>>()
  return (key: string) => {
    const existing = results.get(key)
    if (existing) return existing
    const request = fetchOne(key)
    results.set(key, request)
    return request
  }
}
