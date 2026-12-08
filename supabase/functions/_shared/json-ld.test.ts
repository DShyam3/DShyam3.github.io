import { assertEquals, assertJsonEquals } from './test-assert.ts'
import { jsonLdDocuments, ldImages, ldTypes } from './json-ld.ts'

Deno.test('reads every JSON-LD block, skipping malformed ones and other scripts', () => {
  const html = `<script>var a = 1</script>
    <script type="application/ld+json">{"@type":"Recipe"}</script>
    <script type='application/ld+json'>{ broken,</script>
    <SCRIPT TYPE=application/ld+json>[{"@type":"Product"}]</SCRIPT>`
  assertJsonEquals(jsonLdDocuments(html), [{ '@type': 'Recipe' }, [{ '@type': 'Product' }]])
})

Deno.test('a page of unclosed script tags is read in linear time', () => {
  const started = performance.now()
  jsonLdDocuments('<script type=application/ld+json '.repeat(5_000))
  jsonLdDocuments('<script type="application/ld+json">'.repeat(5_000))
  // Backtracking regexes took minutes on input this size.
  assertEquals(performance.now() - started < 1_000, true)
})

Deno.test('types lose their vocabulary prefix', () => {
  assertJsonEquals(ldTypes({ '@type': ['schema:Recipe', 'https://schema.org/HowTo', 'Product', 3] }), ['Recipe', 'HowTo', 'Product'])
})

Deno.test('images from strings, ImageObjects and lists; deep nesting stops, not throws', () => {
  assertJsonEquals(ldImages(['a.jpg', { url: 'b.jpg' }, { contentUrl: 'c.jpg' }, [['d.jpg']]]), ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'])
  let deep: unknown = 'deep.jpg'
  for (let i = 0; i < 20_000; i++) deep = [deep]
  assertJsonEquals(ldImages(deep), [])
})
