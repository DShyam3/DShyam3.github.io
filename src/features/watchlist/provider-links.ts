/**
 * Per-provider *search* URLs, not deep links.
 *
 * TMDB's `watch/providers` only returns `results.GB.link`, a JustWatch page --
 * it does not expose the provider-specific ids a real deep link
 * (`netflix.com/title/{id}`) would need, and this site has no other source
 * for them. The buildable version is a search page on the provider's own
 * site, built from the platform `sync-logic.ts` already resolves and the
 * title already stored. It lands a viewer one click from playing, but it
 * does not open the title itself -- do not describe it as doing so anywhere
 * this is surfaced (see docs/watchlist/HISTORY.md 8.A-C).
 *
 * Keyed off the exact display names `PLATFORM_ALLOWLIST` in `sync-logic.ts`
 * produces. `'Online'` and anything not on that allowlist have no known
 * search URL and return `null`.
 */

const PROVIDER_SEARCH_URLS: Record<string, (encodedTitle: string) => string> = {
  Netflix: (title) => `https://www.netflix.com/search?q=${title}`,
  'Prime Video': (title) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${title}`,
  // Disney+ and Channel 4 are SPAs with no public `?q=` search route (their
  // `/search?q=...` paths return 404), so open the service home/app instead.
  'Disney+': () => 'https://www.disneyplus.com/home',
  'Apple TV+': (title) => `https://tv.apple.com/gb/search?term=${title}`,
  'BBC iPlayer': (title) => `https://www.bbc.co.uk/iplayer/search?q=${title}`,
  ITVX: (title) => `https://www.itv.com/search?query=${title}`,
  NOW: (title) => `https://www.nowtv.com/watch/search?q=${title}`,
  'Paramount+': (title) => `https://www.paramountplus.com/gb/search/?q=${title}`,
  'Channel 4': () => 'https://www.channel4.com/',
  Crunchyroll: (title) => `https://www.crunchyroll.com/search?q=${title}`,
};

/**
 * A search URL (or home URL for SPAs without a public search query) for
 * `title` on `platform`, or `null` when the platform is `'Online'` / unknown.
 */
export function providerSearchUrl(
  platform: string | undefined | null,
  title: string,
): string | null {
  if (!platform) return null;
  const buildUrl = PROVIDER_SEARCH_URLS[platform];
  if (!buildUrl) return null;
  const cleanTitle = title.replace(/\s*\(\d{4}\)\s*$/, '').trim() || title;
  return buildUrl(encodeURIComponent(cleanTitle));
}

/**
 * Recognise a verified streaming-service deep link from a TMDB `homepage` URL.
 * Mirror of `watchLinkFromUrl` in `supabase/functions/_shared/wikidata-lookups.ts`.
 */
export function watchLinkFromUrl(raw: string | null | undefined): [string, string] | null {
  if (!raw || typeof raw !== 'string') return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  if (!path || path === '/home' || path === '/en-gb' || path === '/gb') return null;

  if (host === 'netflix.com') {
    const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(\d{1,12})$/i.exec(path);
    return m ? ['Netflix', `https://www.netflix.com/title/${m[1]}`] : null;
  }
  if (host === 'disneyplus.com') {
    if (/^\/(?:[a-z]{2}-[a-z]{2}\/)?(?:series|movies|browse|video)\/[A-Za-z0-9/_-]+$/i.test(path)) {
      return ['Disney+', `https://www.disneyplus.com${path}`];
    }
    return null;
  }
  if (host === 'primevideo.com' || host === 'app.primevideo.com') {
    const m = /^\/(?:region\/[a-z]+\/)?detail\/([A-Za-z0-9]{6,40})/i.exec(path);
    return m ? ['Prime Video', `https://www.primevideo.com/detail/${m[1]}`] : null;
  }
  if (host === 'amazon.co.uk' || host === 'amazon.com') {
    const m = /^\/(?:gp\/video\/detail|dp)\/([A-Za-z0-9]{6,40})/i.exec(path);
    return m ? ['Prime Video', `https://www.primevideo.com/detail/${m[1]}`] : null;
  }
  if (host === 'tv.apple.com') {
    const m = /^\/(?:[a-z]{2}\/)?(show|movie)\/(?:[^/]+\/)?(umc\.cmc\.[a-z0-9]{6,40})$/i.exec(path);
    if (m) return ['Apple TV+', `https://tv.apple.com/gb/${m[1].toLowerCase()}/${m[2]}`];
    return null;
  }
  if (host === 'bbc.co.uk') {
    if (/^\/(?:programmes|iplayer\/episodes|iplayer\/episode)\/[a-z0-9]{6,16}$/i.test(path)) {
      return ['BBC iPlayer', `https://www.bbc.co.uk${path}`];
    }
    return null;
  }
  if (host === 'itv.com') {
    if (/^\/watch\/[a-z0-9/-]{3,120}$/i.test(path)) {
      return ['ITVX', `https://www.itv.com${path}`];
    }
    return null;
  }
  if (host === 'nowtv.com') {
    if (/^\/watch\/[a-z0-9/-]{3,120}$/i.test(path)) {
      return ['NOW', `https://www.nowtv.com${path}`];
    }
    return null;
  }
  if (host === 'paramountplus.com') {
    if (/^\/(?:[a-z]{2}\/)?(?:shows|movies)\/[a-z0-9/_-]{2,120}$/i.test(path)) {
      return ['Paramount+', `https://www.paramountplus.com${path}`];
    }
    return null;
  }
  if (host === 'channel4.com') {
    if (/^\/programmes\/[a-z0-9-]{2,120}$/i.test(path)) {
      return ['Channel 4', `https://www.channel4.com${path}`];
    }
    return null;
  }
  if (host === 'crunchyroll.com') {
    if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:series|watch)\/G[A-Z0-9]{8,12}(?:\/[A-Za-z0-9_-]+)?$/i.test(path)) {
      return ['Crunchyroll', `https://www.crunchyroll.com${path}`];
    }
    return null;
  }
  return null;
}

/**
 * Best watch URL for `title` on `platform`: prefers a verified per-title deep
 * link from `watchLinks` (TMDB homepage or Wikidata streaming ID), falling back
 * to `providerSearchUrl`.
 */
export function providerWatchUrl(
  platform: string | undefined | null,
  title: string,
  watchLinks?: Record<string, string> | null,
): string | null {
  if (!platform) return null;
  const direct = watchLinks?.[platform];
  if (typeof direct === 'string' && /^https:\/\//i.test(direct)) {
    return direct;
  }
  return providerSearchUrl(platform, title);
}
