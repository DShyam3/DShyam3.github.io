import { buildHighDpiFaviconUrl, parseLinkUrl } from '@/collections/link-icons';
import type { FormValues } from '@/collections/types';

const siteOf = (url: string) => parseLinkUrl(url)?.hostname.replace(/^www\./, '') ?? '';

/** A favicon this form put there itself, as opposed to a picture someone chose. */
const isBuiltIcon = (icon: string) =>
  icon.startsWith('https://www.google.com/s2/favicons?') || icon === buildHighDpiFaviconUrl('apple.com');

/**
 * What the icon should become once the address is `values.url`. `saved` is the
 * link being edited. Null leaves the icon alone: an icon the owner typed or
 * uploaded is theirs, and a saved icon stays while the site does.
 */
export function iconForAddress(
  values: FormValues,
  saved?: { url: string; icon: string | null },
): Partial<FormValues> | null {
  const parsed = parseLinkUrl(values.url ?? '');
  if (!parsed?.hostname) return null;
  const icon = values.icon?.trim() ?? '';
  const next = buildHighDpiFaviconUrl(parsed.hostname);
  if (icon === next) return null;
  if (!icon) return { icon: next };
  if (saved) {
    const savedIcon = saved.icon?.trim() ?? '';
    // Back on the saved site, after trying another: its own icon returns.
    if (siteOf(saved.url) === siteOf(values.url)) {
      return icon !== savedIcon && isBuiltIcon(icon) ? { icon: savedIcon || next } : null;
    }
    const uploaded = icon.includes('/storage/v1/object/public/photos/');
    if (icon === savedIcon && !uploaded) return { icon: next };
  }
  return isBuiltIcon(icon) ? { icon: next } : null;
}
