/**
 * Reading a page's schema.org JSON-LD: the structured data a product or recipe
 * page declares about itself. Shared by item-image (a product's picture) and
 * links-metadata (a recipe). Everything here is page data: callers pick the
 * few values they need and clean them.
 */

/** A <script> opener and its attributes; `[^<>]` keeps a tag that never closes from running on. */
const SCRIPT_OPEN = /<script\b([^<>]*)>/gi
const SCRIPT_CLOSE = /<\/script/gi
const LD_TYPE = /\btype\s*=\s*["']?application\/ld\+json/i

/**
 * Every JSON-LD block on the page, parsed; a malformed block is skipped. One
 * forward pass: each script is found, its end located, and stepped over, so a
 * hostile page of unclosed tags costs linear time, not a regex backtrack.
 */
export function jsonLdDocuments(html: string): unknown[] {
  const documents: unknown[] = []
  const opener = new RegExp(SCRIPT_OPEN.source, SCRIPT_OPEN.flags)
  const closer = new RegExp(SCRIPT_CLOSE.source, SCRIPT_CLOSE.flags)
  for (let match = opener.exec(html); match; match = opener.exec(html)) {
    closer.lastIndex = opener.lastIndex
    const close = closer.exec(html)?.index ?? -1
    // A script that never closes runs to the end of the page.
    if (close === -1) break
    if (LD_TYPE.test(match[1])) {
      try {
        documents.push(JSON.parse(html.slice(opener.lastIndex, close)))
      } catch {
        // A malformed block says nothing.
      }
    }
    opener.lastIndex = close + '</script'.length
  }
  return documents
}

/** A node's types without a vocabulary prefix: "schema:Recipe" and "https://schema.org/Recipe" are both "Recipe". */
export function ldTypes(node: Record<string, unknown>): string[] {
  return ([] as unknown[])
    .concat(node['@type'] ?? [])
    .filter((type): type is string => typeof type === 'string')
    .map((type) => type.replace(/^.*[/:#]/, ''))
}

/** Image URLs a JSON-LD `image` value holds: a string, an ImageObject, or a list of either. */
export function ldImages(value: unknown, depth = 0): string[] {
  if (depth > 6) return []
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap((item) => ldImages(item, depth + 1))
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>
    const url = object.url ?? object.contentUrl
    return typeof url === 'string' ? [url] : []
  }
  return []
}
