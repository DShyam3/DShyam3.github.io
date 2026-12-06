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
