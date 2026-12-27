import { parseLinkUrl } from './link-icons';

/** Added by whoever shared the link; they do not change the page. */
const TRACKING = /^(utm_.+|fbclid|gclid|igshid|igsh|si)$/;

/** An address reduced to the page it opens: http or https, www, a last slash and share tags do not matter. */
function pageOf(address: string): string | null {
  const url = parseLinkUrl(address);
  if (!url) return null;
  const query = [...url.searchParams].filter(([key]) => !TRACKING.test(key)).sort().map((pair) => pair.join('='));
  return [url.protocol.replace('http:', 'https:'), url.host.replace(/^www\./, ''), url.pathname.replace(/\/+$/, ''), query.join('&'), url.hash].join('|');
}

/** The saved link that opens the same page, leaving out the one being edited. */
export function savedAs<T extends { id: string; url: string | null }>(address: string, links: readonly T[], editing?: string): T | undefined {
  const page = pageOf(address);
  return page === null ? undefined : links.find((link) => link.id !== editing && pageOf(link.url ?? '') === page);
}
