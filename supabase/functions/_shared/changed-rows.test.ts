import { changedRows } from './changed-rows.ts'
import { assertJsonEquals } from './test-assert.ts'

type Row = { name: string; rating: number | null; note?: string | null; updated_at?: string }

const key = (row: Partial<Row>) => row.name as string
const FIELDS: (keyof Row)[] = ['rating', 'note']

Deno.test('returns a row with no stored counterpart', () => {
  assertJsonEquals(changedRows<Row>([], [{ name: 'a', rating: 1 }], key, FIELDS), [{ name: 'a', rating: 1 }])
})

Deno.test('skips a row identical to the stored one', () => {
  assertJsonEquals(changedRows<Row>([{ name: 'a', rating: 1 }], [{ name: 'a', rating: 1 }], key, FIELDS), [])
})

Deno.test('returns a row where one compared field changed', () => {
  const incoming = [{ name: 'a', rating: 2 }, { name: 'b', rating: 5 }]
  const stored = [{ name: 'a', rating: 1 }, { name: 'b', rating: 5 }]
  assertJsonEquals(changedRows<Row>(stored, incoming, key, FIELDS), [{ name: 'a', rating: 2 }])
})

Deno.test('treats null and undefined as equal', () => {
  assertJsonEquals(changedRows<Row>([{ name: 'a', rating: 1, note: null }], [{ name: 'a', rating: 1 }], key, FIELDS), [])
})

Deno.test('ignores a field that is not compared', () => {
  const stored = [{ name: 'a', rating: 1, updated_at: 'old' }]
  assertJsonEquals(changedRows<Row>(stored, [{ name: 'a', rating: 1, updated_at: 'new' }], key, FIELDS), [])
})
