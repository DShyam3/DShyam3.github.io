import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { assertEquals } from './test-assert.ts'
import { startBackfill, oncePerRun } from './backfill.ts'

function client(id: number | null, writes: Record<string, unknown>[], error = false) {
  return {
    rpc: () => ({ data: id, error }),
    from: () => ({ update: (row: Record<string, unknown>) => ({
      eq: (_key: string, value: number) => { assertEquals(value, id); writes.push(row); return {} },
    }) }),
  } as unknown as SupabaseClient
}

Deno.test('busy job and failed claim never start work', async () => {
  assertEquals(await startBackfill(client(null, []), 'news-sync'), null)
  for (const db of [client(3, [], true), client(0, [])]) {
    const failed = await startBackfill(db, 'news-sync').then(() => false, () => true)
    assertEquals(failed, true)
  }
})

Deno.test('progress coalesces writes and closes the claimed row once with latest counts', async () => {
  const writes: Record<string, unknown>[] = []
  const run = await startBackfill(client(17, writes), 'links-daily-check')
  if (!run) throw Error('missing run')
  await run.progress({ total: 6, done: 0 })
  await run.progress({ total: 6, done: 5, failed: 2 })
  await run.progress({ total: 6, done: 3 })
  await run.finish(true)
  await run.finish()
  await run.progress({ total: 6, done: 6 })
  assertEquals(writes.length, 2)
  assertEquals(writes[1].done, 5)
  assertEquals(writes[1].failed, 2)
  assertEquals(typeof writes[1].finished_at, 'string')
})

Deno.test('duplicate links share an in-flight check, including a miss, only within this run', async () => {
  let calls = 0
  const fetchOne = () => { calls++; return Promise.resolve(null) }
  const check = oncePerRun(fetchOne)
  await Promise.all([check('a'), check('b'), check('a')])
  await check('a')
  assertEquals(calls, 2)
  await oncePerRun(fetchOne)('a')
  assertEquals(calls, 3)
})
