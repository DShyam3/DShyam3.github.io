import { supabase } from '@/integrations/supabase/client';
import { parseLinkUrl } from '@/collections/link-icons';
import type { FormValues } from '@/collections/types';
import { priceLeftIn } from './private-details';

// Titles a shop's bot check or error page gives, matched whole so a product's name is not caught.
const REFUSAL =
  /^(access( to this page has been)? denied|just a moment|robot or human|robot check|are you a (robot|human)|attention required|verify (that )?you are (a )?human|pardon our interruption|sorry! something went wrong|403 forbidden|404 not found|page not found)[.!?…]*$/i;

const SEPARATOR = /(\s+[|\-–—·•]\s+|\s*:\s+)/;
const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The page's title without the shop's name on either end; '' when nothing else is left, or the page refused. */
export function productName(title: string, hostname: string): string {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  const labels = host.split('.').slice(0, -1);
  if (labels.length > 1 && /^(co|com|org|net|ac)$/.test(labels[labels.length - 1])) labels.pop();
  const shop = squash(labels[labels.length - 1] ?? '');
  const isDomain = (part: string) => part.trim().toLowerCase().replace(/^www\./, '') === host;
  const isShop = (part: string) => {
    if (isDomain(part)) return true;
    // "Example Official Store UK" is still Example: trailing words come off one at a time.
    for (let rest = squash(part); shop && rest; ) {
      if (rest === shop) return true;
      const shorter = rest.replace(/(official|online|shop|store|site|uk)$/, '');
      if (shorter === rest) break;
      rest = shorter;
    }
    return false;
  };

  // Parts at even places, what joined them at odd ones.
  let parts = title.trim().split(SEPARATOR);
  // A shop's domain part-way through is followed by its department, not more of the name.
  const domain = parts.findIndex((part, i) => i > 0 && i % 2 === 0 && isDomain(part));
  if (domain > 0) parts = parts.slice(0, domain - 1);
  while (parts.length && isShop(parts[0])) parts = parts.slice(2);
  while (parts.length && isShop(parts[parts.length - 1])) parts = parts.slice(0, -2);
  // Everyone can read a name, and prices are private.
  const kept: string[] = [];
  parts.forEach((part, i) => {
    if (i % 2 === 0 && !priceLeftIn(part)) kept.push(kept.length ? parts[i - 1] : '', part);
  });
  return kept.length && !REFUSAL.test(kept[1].trim()) ? kept.join('').trim() : '';
}

const https = (value: unknown): value is string => typeof value === 'string' && /^https:\/\//i.test(value);

/**
 * The name and picture a product page gives, and nothing else from it: never a
 * price. `{}` when the page names no product; throws when it could not be read.
 */
export async function fetchProduct(link: string): Promise<Partial<FormValues> | null> {
  const url = parseLinkUrl(link);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) return null;
  const { data, error } = await supabase.functions.invoke('links-metadata', { body: { url: url.href } });
  if (error) throw error;
  if (data?.ok !== true) throw new Error('The page could not be read');
  const { title, image } = data.article ?? {};
  const name = typeof title === 'string' ? productName(title, url.hostname) : '';
  if (!name) return {};
  if (https(image)) return { name, image };
  // A picture is a bonus: failing to find one must not lose the name.
  const found = await supabase.functions.invoke('item-image', { body: { action: 'find', url: url.href, want: 'product' } });
  const picture = (found.data?.images as unknown[] | undefined)?.find(https);
  return picture ? { name, image: picture } : { name };
}
