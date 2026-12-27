import { supabase } from '@/integrations/supabase/client';

/** The topic of a site the owner follows, as against the feeds News came with. News sync reads these last. */
export const FOLLOWED = 'followed';

export interface FoundFeed {
  url: string;
  name: string;
  site: string | null;
}

const https = (value: unknown) => (typeof value === 'string' && /^https:\/\//i.test(value) ? value : null);

/** The feed in `links-metadata`'s answer, or why there is none, in words for the form. */
export function foundFeed(data: unknown): FoundFeed | string {
  const { ok, reason, feed } = (data ?? {}) as { ok?: unknown; reason?: unknown; feed?: { url?: unknown; name?: unknown; site?: unknown } };
  const url = https(feed?.url);
  if (ok === true && url) {
    const name = typeof feed?.name === 'string' ? feed.name.trim() : '';
    return { url, name: name || new URL(url).hostname.replace(/^www\./, ''), site: https(feed?.site) };
  }
  return reason === 'no_feed' ? 'That site has no feed to follow.' : "Couldn't read that site.";
}

/** Asks the server for the feed behind an address; a browser cannot read another site's page. */
export async function findFeed(address: string): Promise<FoundFeed | string> {
  const { data, error } = await supabase.functions.invoke('links-metadata', { body: { url: address, kind: 'feed' } });
  if (error) throw error;
  return foundFeed(data);
}

/** An id the table takes: small letters, figures and dashes, with an end of its own so two sites never share one. */
export const sourceId = (name: string, end = crypto.randomUUID().slice(0, 6)) =>
  [name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40), end].filter(Boolean).join('-');

/** The newest headlines with each followed site's latest among them, newest first. */
export function withFollowed<T extends { id: string; published_at: string | null }>(newest: readonly T[], followed: readonly T[]): T[] {
  const have = new Set(newest.map((item) => item.id));
  const older = followed.filter((item) => !have.has(item.id));
  const time = (item: T) => Date.parse(item.published_at ?? '') || 0;
  return older.length ? [...newest, ...older].sort((a, b) => time(b) - time(a)) : [...newest];
}
