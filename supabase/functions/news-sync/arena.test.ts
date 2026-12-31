import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import { readArenaBoard } from './arena.ts'

const page = (offset: number) => ({
  num_rows_total: 101, partial: false,
  rows: Array.from({ length: offset ? 1 : 100 }, (_, i) => ({
    row_idx: offset + i,
    row: { model_name: 'm' + (offset ? 99 : i), rating: 100 + offset },
  })),
})

Deno.test('retries just the timed out page and accepts duplicate model names', async () => {
  const calls: (number | string)[] = []
  const rows = await readArenaBoard('webdev', async offset => {
    calls.push(offset)
    if (calls.length === 2) throw new DOMException('slow', 'TimeoutError')
    return page(offset)
  }, async ms => {
    assertEquals(ms >= 500 && ms < 1000, true)
    calls.push('wait')
  })
  assertJsonEquals(calls, [0, 100, 'wait', 100])
  assertEquals(rows.length, 100)
  assertEquals(rows[99].rating, 200)
})

Deno.test('one retry per board, with no retry on HTTP errors or incomplete data', async () => {
  for (const failure of ['timeout', 'http', 'partial', 'missing', 'changed', 'repeated']) {
    let calls = 0
    let delays = 0
    const result = await Promise.allSettled([readArenaBoard('text', async offset => {
      calls++
      if (failure === 'timeout' && calls !== 2) throw new DOMException('slow', 'TimeoutError')
      if (failure === 'http') throw new Error('HTTP 403')
      if (failure === 'partial') return { ...page(offset), partial: true }
      if (failure === 'missing') return { ...page(offset), rows: [] }
      if (failure === 'repeated') return { ...page(0), num_rows_total: 200 }
      if (offset) return { ...page(offset), num_rows_total: 102 }
      return page(offset)
    }, async () => { delays++ })])
    assertEquals(result[0].status, 'rejected')
    assertEquals(delays, failure === 'timeout' ? 1 : 0)
    assertEquals(calls, failure === 'timeout' ? 3 : ['changed', 'repeated'].includes(failure) ? 2 : 1)
  }
})
