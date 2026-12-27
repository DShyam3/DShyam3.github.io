import type { Resolver } from '../_shared/public-address.ts'
import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import { plainText } from '../news-sync/feeds.ts'
import { readFeed } from './feed.ts'

const resolve: Resolver = (hostname) =>
  hostname === 'internal.example' ? Promise.resolve(['10.0.0.8']) : Promise.resolve(['93.184.215.14'])

const item = '<item><title>A post</title><link>https://blog.example/a</link></item>'
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Rivers &amp; Hills</title><atom:link rel="self" href="https://blog.example/feed"/><link>https://blog.example/</link>${item}</channel></rss>`
const ATOM = '<feed xmlns="http://www.w3.org/2005/Atom"><title>Notes</title><link rel="self" href="/atom"/><link href="/"/><entry><title>One</title><link href="/one"/></entry></feed>'
const page = (links: string) => `<!doctype html><html><head><title>x</title>${links}</head><body>hello</body></html>`

const read = async (address: string, pages: Record<string, string>) => {
  const asked: string[] = []
  const fetch = ((target: URL | string) => {
    asked.push(String(target))
    const body = pages[String(target)]
    return Promise.resolve(new Response(body ?? '', { status: body === undefined ? 404 : 200 }))
  }) as typeof globalThis.fetch
  return { answer: await readFeed(address, { fetch, resolve, signal: AbortSignal.timeout(2_000) }), asked }
}

Deno.test('a feed address is the feed, named by its own title', async () => {
  const rivers = { ok: true, feed: { url: 'https://blog.example/feed', name: 'Rivers & Hills', site: 'https://blog.example/' } }
  assertJsonEquals((await read('https://blog.example/feed', { 'https://blog.example/feed': RSS })).answer, rivers)
  assertJsonEquals((await read('http://blog.example/feed', { 'https://blog.example/feed': RSS })).answer, rivers)
  assertJsonEquals((await read('https://notes.example/atom', { 'https://notes.example/atom': ATOM })).answer, {
    ok: true, feed: { url: 'https://notes.example/atom', name: 'Notes', site: 'https://notes.example/' },
  })
})

Deno.test('a page leads to the feed it names, not to its comments', async () => {
  const { answer } = await read('https://blog.example/', {
    'https://blog.example/': page(`<link rel="stylesheet" href="/x.css"><link rel="alternate" type="application/rss+xml" title="Comments Feed" href="/comments/feed"><link href=/feed type=application/rss+xml rel=alternate>`),
    'https://blog.example/comments/feed': RSS,
    'https://blog.example/feed': RSS,
  })
  assertEquals(answer.ok && answer.feed.url, 'https://blog.example/feed')
})

Deno.test('a page with no feed, an empty one or a private address gives none', async () => {
  const reason = async (address: string, pages: Record<string, string>) => {
    const { answer } = await read(address, pages)
    return answer.ok ? 'found' : answer.reason
  }
  assertEquals(await reason('https://a.example/', { 'https://a.example/': page('') }), 'no_feed')
  assertEquals(await reason('https://a.example/', { 'https://a.example/': '<rss><channel><title>x</title></channel></rss>' }), 'no_feed')
  assertEquals(await reason('https://a.example/', {}), 'http_error')
  const inside = await read('https://a.example/', {
    'https://a.example/': page('<link rel="alternate" type="application/rss+xml" href="https://internal.example/feed">'),
    'https://internal.example/feed': RSS,
  })
  assertEquals(inside.answer.ok, false)
  assertJsonEquals(inside.asked, ['https://a.example/'])
})

Deno.test('a broken or hostile file is read in time with its length', async () => {
  const start = Date.now()
  for (const bit of ['<item>', '<item', '<link', '<link ', '<title>', '<title ', '<![CDATA[', '<script', '<b><i>', '<', '&#']) {
    const filler = bit.repeat(Math.floor(1_500_000 / bit.length))
    for (const text of [`<rss>${filler}`, `<rss>${item}${filler}`, `<rss>${filler}${item}`, `<rss><item><link>https://a.example/</link><title>${filler}</title><description>${filler.slice(0, 400_000)}</description></item>`, page(filler)]) {
      await read('https://a.example/', { 'https://a.example/': text })
    }
  }
  assertEquals(Date.now() - start < 15_000, true)
})

Deno.test('a summary that talks about a tag keeps its words', () => {
  assertEquals(plainText('Why every &lt;script&gt; tag should wait.'), 'Why every tag should wait.')
  assertEquals(plainText('<p>One<!-- <b>x</b> --> two<script>go()</script> three</p>'), 'One two three')
})
