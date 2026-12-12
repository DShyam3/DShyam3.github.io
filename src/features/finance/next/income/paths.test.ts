import { describe, expect, it } from 'vitest';
import { incomeSubFromPath, isOldIncomePath, pathForIncome } from './paths';

describe('income paths', () => {
  it('reads the sub page from the URL', () => {
    expect(incomeSubFromPath('/finance/income')).toBe('');
    expect(incomeSubFromPath('/finance/income/payslips')).toBe('payslips');
    expect(incomeSubFromPath('/finance/income/breakdown')).toBe('breakdown');
    expect(incomeSubFromPath(pathForIncome('people'))).toBe('people');
  });

  it('opens the overview for an old bookmark or unknown segment', () => {
    expect(incomeSubFromPath('/finance/income/tax-income')).toBe('');
    expect(incomeSubFromPath('/finance/income/nonsense')).toBe('');
  });

  it('keeps the old page only under /old', () => {
    expect(isOldIncomePath('/finance/income/old')).toBe(true);
    expect(isOldIncomePath('/finance/income/old/')).toBe(true);
    expect(isOldIncomePath('/finance/income')).toBe(false);
    expect(isOldIncomePath('/finance/income/older')).toBe(false);
  });
});
