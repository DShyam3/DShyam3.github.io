import { describe, expect, it } from 'vitest';
import {
  extractRentBuyProviders,
  extractUkCertification,
  formatMoneyCompact,
  formatVoteCount,
  languageAndCountryLabel,
} from './detail-facts';

describe('detail-facts', () => {
  it('formats vote counts and money compactly', () => {
    expect(formatVoteCount(850)).toBe('850');
    expect(formatVoteCount(142_300)).toBe('142K');
    expect(formatVoteCount(1_240_000)).toBe('1.2M');
    expect(formatVoteCount(0)).toBeNull();

    expect(formatMoneyCompact(165_000_000)).toBe('$165M');
    expect(formatMoneyCompact(1_000_000_000)).toBe('$1B');
    expect(formatMoneyCompact(850_000)).toBe('$850K');
    expect(formatMoneyCompact(0)).toBeNull();
  });

  it('extracts UK certification first and falls back to US', () => {
    expect(
      extractUkCertification('movie', {
        release_dates: {
          results: [
            { iso_3166_1: 'US', release_dates: [{ certification: 'R' }] },
            { iso_3166_1: 'GB', release_dates: [{ certification: '' }, { certification: '15' }] },
          ],
        },
      }),
    ).toBe('15');

    expect(
      extractUkCertification('tv', {
        content_ratings: {
          results: [{ iso_3166_1: 'US', rating: 'TV-MA' }],
        },
      }),
    ).toBe('TV-MA');
  });

  it('deduplicates rent and buy UK providers', () => {
    expect(
      extractRentBuyProviders({
        rent: [{ provider_name: 'Apple TV' }, { provider_name: 'Apple TV' }, { provider_name: 'Amazon Video' }],
        buy: [{ provider_name: 'Sky Store' }],
      }),
    ).toEqual({
      rent: ['Apple TV', 'Amazon Video'],
      buy: ['Sky Store'],
    });
  });

  it('formats language and origin country', () => {
    expect(languageAndCountryLabel('en', ['GB'])).toBe('English · United Kingdom');
    expect(languageAndCountryLabel('ko', ['KR'])).toBe('Korean · South Korea');
    expect(languageAndCountryLabel(null, [])).toBeNull();
  });
});
