import { ownAppArtwork, pngWidth } from './logo-sources.ts'
import { assertEquals } from './test-assert.ts'

const app = (sellerUrl: unknown, artworkUrl512: unknown = 'icon') => ({ sellerUrl, artworkUrl512 })

Deno.test('takes the app whose website is the brand, not the best name match', () => {
  assertEquals(ownAppArtwork([app('https://vuejs.org', 'wrong'), app('https://www.myvue.com/app', 'right')], 'myvue.com'), 'right')
})

Deno.test('refuses a lookalike domain, a missing website and a malformed answer', () => {
  assertEquals(ownAppArtwork([app('https://notee.co.uk'), app('https://ee.co.uk.evil.com'), app(undefined), app('ee.co.uk'), null], 'ee.co.uk'), null)
  assertEquals(ownAppArtwork(undefined, 'ee.co.uk'), null)
  assertEquals(ownAppArtwork([app('https://somecouncil.gov.uk'), app('https://www.gov.uk/dvla', 'right')], 'gov.uk'), 'right')
})

Deno.test('reads a PNG width, and nothing from a truncated file', () => {
  const png = new Uint8Array(24)
  png[18] = 1
  assertEquals(pngWidth(png), 256)
  assertEquals(pngWidth(png.subarray(0, 20)), 0)
})
