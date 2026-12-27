/**
 * RSS 2.0 and Atom, read with patterns rather than an XML parser: the edge
 * runtime has no XML DOMParser, and a headline needs only four fields.
 *
 * A feed is another site's text, and a pattern cannot be interrupted once it
 * runs, so each one here takes time in step with the length: a tag stops at the
 * next `<`, and one that never closes runs to the end once.
 */

export interface FeedItem {
  title: string
  url: string
  summary: string | null
  /** ISO timestamp, or null when the feed gives none we can read. */
  publishedAt: string | null
}

const TITLE_MAX = 300
const SUMMARY_MAX = 280
const NAME_MAX = 80
/** Markup of a title that is read; far past TITLE_MAX. */
const TITLE_RAW_MAX = 5_000
/** Formatting this deep in a title is not formatting. */
const TITLE_NESTING = 10

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match
  })
}

const unwrapCdata = (text: string) => text.replace(/<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)/g, '$1')

/** Markup to plain text. Decoded twice because some feeds escape their HTML. */
export function plainText(raw: string): string {
  const once = decodeEntities(unwrapCdata(raw))
  const stripped = once
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    // One that never closes is a word in the text, and keeps what follows it.
    .replace(/<(script|style)\b[\s\S]*?(<\/\1>|$)/gi, (block, _tag, end: string) => (end ? ' ' : block))
    .replace(/<[^<>]*>/g, ' ')
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim()
}

/**
 * A headline to plain text. Formatting goes only where it opens and closes
 * around something, so a headline about `<template>` keeps the word.
 */
export function titleText(raw: string): string {
  let text = decodeEntities(unwrapCdata(raw.slice(0, TITLE_RAW_MAX))).replace(/<br\s*\/?>|<img\s[^<>]*>/gi, ' ')
  for (let before = '', pass = 0; before !== text && pass < TITLE_NESTING; pass++) {
    before = text
    text = text.replace(/<(a|abbr|b|cite|code|del|div|em|font|h[1-6]|i|ins|kbd|mark|p|q|s|small|span|strong|sub|sup|u|var)(?:\s[^<>]*)?>([^<]*(?:<(?!\/?\1\b)[^<]*)*)<\/\1>/gi, '$2')
  }
  return decodeEntities(text).replace(/\s+/g, ' ').trim()
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

const escapeTag = (tag: string) => tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Inner markup of each `<tag>…</tag>` in `block`, in order, up to `max`. */
function elements(block: string, tag: string, max = Infinity): string[] {
  const opener = new RegExp(`<${escapeTag(tag)}(?:\\s[^<>]*)?>`, 'gi')
  const closer = new RegExp(`</${escapeTag(tag)}>`, 'gi')
  const found: string[] = []
  while (found.length < max && opener.exec(block)) {
    closer.lastIndex = opener.lastIndex
    const close = closer.exec(block)
    // With no closing tag left, no later opening one has its own either.
    if (!close) break
    found.push(block.slice(opener.lastIndex, close.index))
    opener.lastIndex = closer.lastIndex
  }
  return found
}

const element = (block: string, tag: string): string | null => elements(block, tag, 1)[0] ?? null

function attribute(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'<>]+))`, 'i'))
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : null
}

/**
 * An absolute http(s) address, or null. Anything else -- `javascript:`, a
 * relative path we cannot place, `data:` -- never reaches an `href`.
 */
export function safeUrl(raw: string | null, base: string): string | null {
  if (!raw) return null
  try {
    const url = new URL(decodeEntities(unwrapCdata(raw)).trim(), base)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

function isoDate(raw: string | null): string | null {
  if (!raw) return null
  const time = Date.parse(plainText(raw))
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

/** Atom: the `alternate` link (a link without `rel` is one). */
function atomLink(entry: string): string | null {
  const tags = entry.match(/<link\b[^<>]*>/gi) ?? []
  for (const tag of tags) {
    const rel = attribute(tag, 'rel')
    if (!rel || rel === 'alternate') return attribute(tag, 'href')
  }
  return null
}

/** What a feed calls itself, and the site it belongs to. */
export function feedAbout(xml: string, feedUrl: string): { name: string | null; site: string | null } {
  const first = xml.search(/<(?:item|entry)[\s>]/i)
  const head = xml.slice(0, first === -1 ? 0 : first)
  const name = clip(titleText(element(head, 'title') ?? ''), NAME_MAX)
  return { name: name || null, site: safeUrl(element(head, 'link') ?? atomLink(head), feedUrl) }
}

/** The feeds a page names in its head, comments left out. */
export function feedLinks(html: string, pageUrl: string): string[] {
  return (html.match(/<link\s[^<>]*>/gi) ?? []).flatMap((tag) => {
    const type = attribute(tag, 'type')?.toLowerCase()
    if (attribute(tag, 'rel')?.toLowerCase() !== 'alternate' || (type !== 'application/rss+xml' && type !== 'application/atom+xml')) return []
    const url = safeUrl(attribute(tag, 'href'), pageUrl)
    return url && !/comments/i.test(`${url} ${attribute(tag, 'title') ?? ''}`) ? [url] : []
  })
}

function readItem(block: string, atom: boolean, base: string): FeedItem | null {
  const rawTitle = element(block, 'title')
  const title = rawTitle ? clip(titleText(rawTitle), TITLE_MAX) : ''
  const rawLink = atom
    ? atomLink(block)
    : element(block, 'link') ?? element(block, 'guid')
  const url = safeUrl(rawLink, base)
  if (!title || !url) return null

  const rawSummary = atom
    ? element(block, 'summary') ?? element(block, 'content')
    : element(block, 'description') ?? element(block, 'content:encoded')
  const summary = rawSummary ? clip(plainText(rawSummary), SUMMARY_MAX) : ''

  const publishedAt = atom
    ? isoDate(element(block, 'published') ?? element(block, 'updated'))
    : isoDate(element(block, 'pubDate') ?? element(block, 'dc:date'))

  return { title, url, summary: summary || null, publishedAt }
}

/**
 * The newest `limit` items of an RSS or Atom document, newest first. Items
 * without a title or a usable http(s) link are dropped; a duplicate link
 * keeps its first appearance.
 */
export function parseFeed(xml: string, feedUrl: string, limit = 20): FeedItem[] {
  const rss = elements(xml, 'item')
  const atom = rss.length === 0 ? elements(xml, 'entry') : []

  const seen = new Set<string>()
  const items: FeedItem[] = []
  for (const block of rss.length ? rss : atom) {
    const item = readItem(block, rss.length === 0, feedUrl)
    if (!item || seen.has(item.url)) continue
    seen.add(item.url)
    items.push(item)
  }
  // Undated items keep their feed order, after the dated ones.
  const time = (item: FeedItem) => (item.publishedAt ? Date.parse(item.publishedAt) : -Infinity)
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => time(b.item) - time(a.item) || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item)
}
