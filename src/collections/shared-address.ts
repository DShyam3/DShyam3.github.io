/** The part of an app's address that carries a page to save: `/articles?save=https://…`. */
const KEY = 'save=';

/**
 * The web address shared to the page, from a bookmark or the phone's Share
 * list. Those paste it in as it stands, so everything after `save=` belongs to
 * it, `&` included, and an app may put words before it. `search` is
 * the page's own, with its `#` part, which a pasted address may have too. Null
 * when there is none.
 */
export function sharedAddress(search: string): string | null {
  const at = search.indexOf(KEY);
  if (at < 1 || !/[?&]/.test(search[at - 1])) return null;
  let text = search.slice(at + KEY.length);
  // One that was encoded has no "://" of its own until it is decoded.
  if (!/^[^?&]*:\/\//.test(text)) {
    try {
      text = decodeURIComponent(text.replace(/\+/g, ' '));
    } catch {
      return null;
    }
  }
  return text.match(/https?:\/\/[^\s"<>]+/i)?.[0] ?? null;
}

export const sharingAddress = (path: string) => `${window.location.origin}${path}?${KEY}`;
