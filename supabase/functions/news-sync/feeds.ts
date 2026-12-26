/**
 * RSS 2.0 and Atom, read with patterns rather than an XML parser: the edge
 * runtime has no XML DOMParser, and a headline needs only four fields.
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

const unwrapCdata = (text: string) => text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')

/** Markup to plain text. Decoded twice because some feeds escape their HTML. */
export function plainText(raw: string): string {
  const once = decodeEntities(unwrapCdata(raw))
  const stripped = once.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim()
}

/**
 * A headline to plain text. Formatting goes only where it opens and closes
 * around something, so a headline about `<template>` keeps the word.
 */
export function titleText(raw: string): string {
  let text = decodeEntities(unwrapCdata(raw)).replace(/<br\s*\/?>|<img\s[^<>]*>/gi, ' ')
  for (let before = ''; before !== text;) {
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

/** Inner markup of the first `<tag>…</tag>` in `block`, or null. */
function element(block: string, tag: string): string | null {
  const match = block.match(new RegExp(`<${escapeTag(tag)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeTag(tag)}>`, 'i'))
  return match ? match[1] : null
}

function attribute(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))
  return match ? decodeEntities(match[2] ?? match[3] ?? '') : null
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
  const tags = entry.match(/<link\b[^>]*>/gi) ?? []
  for (const tag of tags) {
    const rel = attribute(tag, 'rel')
    if (!rel || rel === 'alternate') return attribute(tag, 'href')
  }
  return null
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
  const rss = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((m) => m[1])
  const atom = rss.length === 0
    ? [...xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)].map((m) => m[1])
    : []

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
