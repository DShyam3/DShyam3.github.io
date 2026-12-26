import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import { parseFeed, plainText, safeUrl, titleText } from './feeds.ts'

const RSS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
  <atom:link href="https://example.com/feed" rel="self"/>
  <item>
    <title><![CDATA[Older & wiser]]></title>
    <link>https://example.com/older</link>
    <description>&lt;p&gt;Fish &amp;amp; chips&lt;/p&gt;</description>
    <pubDate>Mon, 01 Dec 2026 09:00:00 GMT</pubDate>
  </item>
  <item>
    <title>Newer model ships</title>
    <link>/relative/newer</link>
    <description><![CDATA[<p>Big <b>news</b> &mdash; today</p><script>alert(1)</script>]]></description>
    <pubDate>Thu, 04 Dec 2026 12:30:00 +0000</pubDate>
  </item>
  <item>
    <title>Bad link</title>
    <link>javascript:alert(1)</link>
  </item>
  <item>
    <title>Duplicate</title>
    <link>https://example.com/older</link>
  </item>
</channel></rss>`

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom">
  <link rel="self" href="https://blog.example/atom"/>
  <entry>
    <title type="html">Entry &lt;em&gt;one&lt;/em&gt;</title>
    <link rel="replies" href="https://blog.example/one#comments"/>
    <link href="https://blog.example/one"/>
    <published>2026-12-03T08:00:00Z</published>
    <summary>Short summary</summary>
  </entry>
  <entry>
    <title>Undated</title>
    <link rel="alternate" href='https://blog.example/two'/>
  </entry>
</feed>`

Deno.test('parseFeed reads RSS newest first, resolves relative links, drops unsafe and duplicate links', () => {
  const items = parseFeed(RSS, 'https://example.com/feed')
  assertJsonEquals(items, [
    {
      title: 'Newer model ships',
      url: 'https://example.com/relative/newer',
      summary: 'Big news — today',
      publishedAt: '2026-12-04T12:30:00.000Z',
    },
    {
      title: 'Older & wiser',
      url: 'https://example.com/older',
      summary: 'Fish & chips',
      publishedAt: '2026-12-01T09:00:00.000Z',
    },
  ])
})

Deno.test('parseFeed reads Atom alternate links and keeps undated entries last', () => {
  const items = parseFeed(ATOM, 'https://blog.example/atom')
  assertJsonEquals(items, [
    { title: 'Entry one', url: 'https://blog.example/one', summary: 'Short summary', publishedAt: '2026-12-03T08:00:00.000Z' },
    { title: 'Undated', url: 'https://blog.example/two', summary: null, publishedAt: null },
  ])
})

Deno.test('parseFeed honours the limit', () => {
  assertEquals(parseFeed(RSS, 'https://example.com/feed', 1).length, 1)
})

Deno.test('titleText removes formatting but keeps tags a headline names', () => {
  assertEquals(titleText('How &lt;template&gt; beats &lt;div&gt;'), 'How <template> beats <div>')
  assertEquals(titleText('<![CDATA[Why <b> is not <strong>]]>'), 'Why <b> is not <strong>')
  assertEquals(titleText('The &amp;lt;details&amp;gt; element'), 'The <details> element')
  assertEquals(titleText('&lt;a href="/x"&gt;A &lt;em&gt;big&lt;/em&gt; day&lt;/a&gt; for &lt;code&gt;x&lt;/code&gt;'), 'A big day for x')
  assertEquals(titleText('<h2>A <cite>Journal</cite> paper</h2><img src="x.png"/>'), 'A Journal paper')
  assertEquals(titleText('Fish &amp;amp; chips'), 'Fish & chips')
})

Deno.test('safeUrl allows only http(s)', () => {
  assertEquals(safeUrl('data:text/html,hi', 'https://a.example'), null)
  assertEquals(safeUrl('JavaScript:alert(1)', 'https://a.example'), null)
  assertEquals(safeUrl('https://a.example/x?y=1&amp;z=2', 'https://a.example'), 'https://a.example/x?y=1&z=2')
})

Deno.test('plainText clips nothing and collapses whitespace', () => {
  assertEquals(plainText('  a\n\n<br/>b  '), 'a b')
})
