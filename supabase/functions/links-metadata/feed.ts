import { feedAbout, feedLinks, parseFeed } from '../news-sync/feeds.ts'
import { fetchPublic, type PublicFetchDeps } from '../_shared/public-fetch.ts'
import { readCapped } from '../_shared/read-capped.ts'
import { USER_AGENT, type MetadataError } from './metadata.ts'

/**
 * The RSS or Atom feed behind an address the owner pasted, for News to follow:
 * the address itself when it is a feed, otherwise the one its page names. Only
 * a feed the News sync could read is given back, since the same parser reads it.
 */

export type FeedRead =
  | { ok: true; feed: { url: string; name: string | null; site: string | null } }
  | { ok: false; reason: MetadataError | 'no_feed' }

export const MAX_FEED_BYTES = 2 * 1024 * 1024
/** Feeds a page names that are tried; the first is nearly always the one wanted. */
const TRIED = 2

type TextRead = { ok: true; text: string; url: URL } | { ok: false; reason: MetadataError }

export async function readFeed(address: string, deps: PublicFetchDeps): Promise<FeedRead> {
  const page = await readText(address, deps)
  if (!page.ok) return page
  const own = asFeed(page.text, page.url)
  if (own) return own
  for (const link of feedLinks(page.text, page.url.href).slice(0, TRIED)) {
    const linked = await readText(link, deps)
    const feed = linked.ok ? asFeed(linked.text, linked.url) : null
    if (feed) return feed
  }
  return { ok: false, reason: 'no_feed' }
}

function asFeed(text: string, url: URL): FeedRead | null {
  if (url.protocol !== 'https:' || !/<(?:rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 2_000))) return null
  return parseFeed(text, url.href, 1).length ? { ok: true, feed: { url: url.href, ...feedAbout(text, url.href) } } : null
}

/** News keeps only https feeds, so an http address is asked for over https. */
async function readText(address: string, deps: PublicFetchDeps): Promise<TextRead> {
  const result = await fetchPublic(address.replace(/^http:/i, 'https:'), deps, (target) =>
    deps.fetch(target, {
      method: 'GET',
      redirect: 'manual',
      signal: deps.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/html;q=0.8, */*;q=0.1' },
    }))
  if (!result.ok) return { ok: false, reason: result.error }
  if (!result.response.ok) {
    await result.response.body?.cancel().catch(() => {})
    return { ok: false, reason: 'http_error' }
  }
  try {
    const { bytes } = await readCapped(result.response, MAX_FEED_BYTES)
    return { ok: true, text: new TextDecoder().decode(bytes), url: result.url }
  } catch {
    return { ok: false, reason: deps.signal.aborted ? 'timeout' : 'connection' }
  }
}
