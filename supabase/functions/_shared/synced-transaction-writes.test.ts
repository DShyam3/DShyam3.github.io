import { planSyncedTransactions } from './synced-transaction-writes.ts'
import { assertEquals, assertJsonEquals } from './test-assert.ts'

const tx = (category: string) => ({ name: 'Corner Shop', category, amount: 5, is_reviewed: true })

Deno.test('a new row carries its category and review mark', () => {
  const { inserts, fills } = planSyncedTransactions([{ id: 'new', tx: tx('Shopping') }])
  assertJsonEquals(inserts, [{ ...tx('Shopping'), id: 'new' }])
  assertEquals(fills.size, 0)
})

Deno.test('a stored row is not written again, so the owner\'s edits stay', () => {
  const { inserts } = planSyncedTransactions([
    { id: 'set', tx: tx('Shopping'), stored: { category: 'Gifts' } },
    { id: 'none', tx: tx('Shopping'), stored: { category: null } },
  ])
  assertEquals(inserts.length, 0)
})

Deno.test('a payment the owner deleted is not added again', () => {
  const { inserts } = planSyncedTransactions([
    { id: 'gone', tx: tx('Shopping'), deleted: true },
    { id: 'new', tx: tx('Shopping'), deleted: false },
  ])
  assertJsonEquals(inserts.map(row => row.id), ['new'])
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
