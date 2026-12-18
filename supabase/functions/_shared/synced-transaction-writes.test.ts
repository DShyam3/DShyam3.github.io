import { planSyncedTransactions } from './synced-transaction-writes.ts'
import { assertEquals, assertJsonEquals } from './test-assert.ts'

const tx = (category: string) => ({ name: 'Corner Shop', category, amount: 5, is_reviewed: true })

Deno.test('a new row carries its category and review mark', () => {
  const { upserts, fills } = planSyncedTransactions([{ id: 'new', tx: tx('Shopping') }])
  assertJsonEquals(upserts, [{ ...tx('Shopping'), id: 'new' }])
  assertEquals(fills.size, 0)
})

Deno.test('a stored row never sends the category or review mark in its upsert', () => {
  const { upserts } = planSyncedTransactions([
    { id: 'set', tx: tx('Shopping'), stored: { category: 'Gifts' } },
    { id: 'none', tx: tx('Shopping'), stored: { category: null } },
  ])
  assertJsonEquals(upserts, [
    { name: 'Corner Shop', amount: 5, id: 'set' },
    { name: 'Corner Shop', amount: 5, id: 'none' },
  ])
})

Deno.test('only stored rows without a category are listed to fill, grouped by category', () => {
  const { fills } = planSyncedTransactions([
    { id: 'set', tx: tx('Shopping'), stored: { category: 'Gifts' } },
    { id: 'a', tx: tx('Shopping'), stored: { category: null } },
    { id: 'b', tx: tx('Travel'), stored: { category: null } },
    { id: 'c', tx: tx('Shopping'), stored: { category: null } },
    { id: 'new', tx: tx('Travel') },
  ])
  assertJsonEquals([...fills], [['Shopping', ['a', 'c']], ['Travel', ['b']]])
})
