import type { TMDBDetails, TMDBRegionProviders } from './tmdb-types';

/** Compact vote count for IMDb/TMDB badges: 850 -> "850", 142300 -> "142K", 1240000 -> "1.2M". */
export function formatVoteCount(count: number | null | undefined): string | null {
  if (count == null || !Number.isFinite(count) || count <= 0) return null;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${Math.round(count / 1_000)}K`;
  return String(Math.round(count));
}

/** Compact USD figure for film budget & box office: 165000000 -> "$165M", 1250000000 -> "$1.3B". */
export function formatMoneyCompact(amount: number | null | undefined): string | null {
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return null;
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (amount >= 1_000_000) return `$${Math.round(amount / 1_000_000)}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000)}K`;
  return `$${Math.round(amount)}`;
}

/** Extract UK (BBFC) certification from TMDB `release_dates` / `content_ratings`, falling back to US. */
export function extractUkCertification(type: 'movie' | 'tv', data: TMDBDetails): string | null {
  if (type === 'movie') {
    const regions = data.release_dates?.results ?? [];
    for (const code of ['GB', 'US']) {
      const match = regions.find((r) => r.iso_3166_1 === code);
      const cert = match?.release_dates
        ?.map((d) => d.certification?.trim())
        .find((c): c is string => Boolean(c));
      if (cert) return cert;
    }
    return null;
  }

  const ratings = data.content_ratings?.results ?? [];
  for (const code of ['GB', 'US']) {
    const cert = ratings.find((r) => r.iso_3166_1 === code)?.rating?.trim();
    if (cert) return cert;
  }
  return null;
}

/** Deduplicated UK rent and buy provider names from TMDB `watch/providers.results.GB`. */
export function extractRentBuyProviders(gb: TMDBRegionProviders | undefined): {
  rent: string[];
  buy: string[];
} {
  const uniqueNames = (list?: { provider_name?: string }[]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of list ?? []) {
      const name = p.provider_name?.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      out.push(name);
      if (out.length >= 6) break;
    }
    return out;
  };
  return {
    rent: uniqueNames(gb?.rent),
    buy: uniqueNames(gb?.buy),
  };
}

let langNames: Intl.DisplayNames | null = null;
let regionNames: Intl.DisplayNames | null = null;

function displayLanguage(code: string): string {
  try {
    langNames ??= new Intl.DisplayNames(['en-GB'], { type: 'language' });
    return langNames.of(code) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

function displayRegion(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(['en-GB'], { type: 'region' });
    return regionNames.of(code) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** Readable language & origin label, e.g. "English · United Kingdom" or "Korean · South Korea". */
export function languageAndCountryLabel(
  language: string | null | undefined,
  countries: readonly string[] | null | undefined,
): string | null {
  const parts: string[] = [];
  if (language?.trim()) parts.push(displayLanguage(language.trim()));
  const firstCountry = countries?.find((c) => c.trim().length > 0);
  if (firstCountry) parts.push(displayRegion(firstCountry.trim().toUpperCase()));
  return parts.length > 0 ? parts.join(' · ') : null;
}
