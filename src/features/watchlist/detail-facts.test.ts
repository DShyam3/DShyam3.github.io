import { cinemaFacts } from '../../../supabase/functions/_shared/cinema-facts';
import { describe, expect, it } from 'vitest';
import {
  formatMoneyCompact,
  formatVoteCount,
  languageAndCountryLabel,
} from './detail-facts';

describe('detail-facts', () => {
  it('keeps UK cinema and digital dates, certificate and offer types distinct', () => {
    const facts = cinemaFacts('movie', {
      release_dates: { results: [
        { iso_3166_1: 'US', release_dates: [{ type: 3, certification: 'PG-13', release_date: '2024-01-01' }] },
        { iso_3166_1: 'GB', release_dates: [
          { type: 4, release_date: '2024-06-02' }, { type: 3, certification: '12A', release_date: '2024-03-05' },
          { type: 2, release_date: '2024-03-01' },
        ] },
      ] },
      'watch/providers': { results: { GB: { rent: [{ provider_name: 'A' }], buy: [{ provider_name: 'B' }] } } },
    });
    expect(facts).toMatchObject({ uk_cinema_date: '2024-03-01', uk_digital_date: '2024-06-02', certification: '12A', rent_providers: ['A'], buy_providers: ['B'] });
  });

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

  it('formats language and origin country', () => {
    expect(languageAndCountryLabel('en', ['GB'])).toBe('English · United Kingdom');
    expect(languageAndCountryLabel('ko', ['KR'])).toBe('Korean · South Korea');
    expect(languageAndCountryLabel(null, [])).toBeNull();
  });
});
