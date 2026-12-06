import { describe, expect, it } from 'vitest';
import {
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

  it('formats language and origin country', () => {
    expect(languageAndCountryLabel('en', ['GB'])).toBe('English · United Kingdom');
    expect(languageAndCountryLabel('ko', ['KR'])).toBe('Korean · South Korea');
    expect(languageAndCountryLabel(null, [])).toBeNull();
  });
});
