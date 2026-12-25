import { describe, expect, it } from 'vitest';
import { incomeSubFromPath, pathForIncome } from './paths';

describe('income paths', () => {
  it('reads the sub page from the URL', () => {
    expect(incomeSubFromPath('/finance/income')).toBe('');
    expect(incomeSubFromPath('/finance/income/payslips')).toBe('payslips');
    expect(incomeSubFromPath('/finance/income/breakdown')).toBe('breakdown');
    expect(incomeSubFromPath(pathForIncome('tax-years'))).toBe('tax-years');
    expect(incomeSubFromPath(pathForIncome('people'))).toBe('people');
  });

  it('opens the overview for an old bookmark or unknown segment', () => {
    expect(incomeSubFromPath('/finance/income/tax-income')).toBe('');
    expect(incomeSubFromPath('/finance/income/nonsense')).toBe('');
    expect(incomeSubFromPath('/finance/income/old')).toBe('');
  });

  it('sends the old Tax Calculator address to the calculator', () => {
    expect(incomeSubFromPath('/finance/income/tax-calculator')).toBe('calculator');
  });
});
