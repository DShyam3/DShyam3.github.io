import { buildHighDpiFaviconUrl, parseLinkUrl } from '@/collections/link-icons';
import type { FormValues } from '@/collections/types';

const siteOf = (url: string) => parseLinkUrl(url)?.hostname.replace(/^www\./, '') ?? '';

/** Whether `icon` is `address`'s own: its favicon, or a picture hosted on that site. */
function isIconOf(icon: string, address: string): boolean {
  const host = parseLinkUrl(address)?.hostname;
  if (!host) return false;
  if (icon === buildHighDpiFaviconUrl(host)) return true;
  try {
    const url = new URL(icon);
    const from =
      url.hostname === 'www.google.com' && url.pathname.startsWith('/s2/favicons')
        ? url.searchParams.get('domain') ?? ''
        : url.hostname;
    const site = siteOf(address);
    const iconSite = from.replace(/^www\./, '');
    return iconSite === site || iconSite.endsWith(`.${site}`);
  } catch {
    return false;
  }
}

/**
 * What the icon should become once the address is `values.url`, having been
 * `previous`. `saved` is the link being edited. Null leaves the icon alone:
 * an empty one is filled, and otherwise only the old site's own icon is
 * replaced. Anything else may be a picture the owner chose.
 */
export function iconForAddress(
  values: FormValues,
  previous: string,
  saved?: { url: string; icon: string | null },
): Partial<FormValues> | null {
  const address = values.url?.trim() ?? '';
  if (!address) return null;
  const icon = values.icon?.trim() ?? '';
  if (icon && (siteOf(address) === siteOf(previous) || !isIconOf(icon, previous))) return null;
  const host = parseLinkUrl(address)?.hostname;
  // Back on the saved site, after trying another: its own icon returns.
  const back = saved?.icon && siteOf(saved.url) === siteOf(address) ? saved.icon : null;
  const next = back ?? (host ? buildHighDpiFaviconUrl(host) : '');
  return next === icon ? null : { icon: next };
}
