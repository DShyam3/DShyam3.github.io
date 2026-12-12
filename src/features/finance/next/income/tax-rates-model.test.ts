import { describe, expect, it } from 'vitest';
import { incomeTaxRows, loanRows, niRows } from './tax-rates-model';

const flat = (rows: { label: string; upTo: number | null; rate: number }[]) => rows.map(r => [r.label, r.upTo, r.rate]);

describe('tax rates table', () => {
  it('shows rUK bands on gross pay with the standard allowance', () => {
    expect(flat(incomeTaxRows('rUK'))).toEqual([
      ['Allowance', 12570, 0], ['Basic', 50270, 0.2], ['Higher', 125140, 0.4], ['Additional', null, 0.45],
    ]);
  });
  it('shows the six Scottish bands, the higher band ending at £75,000', () => {
    const rows = incomeTaxRows('scotland');
    expect(rows.map(r => r.label)).toEqual(['Allowance', 'Starter', 'Basic', 'Intermediate', 'Higher', 'Advanced', 'Top']);
    expect(rows.find(r => r.label === 'Higher')?.upTo).toBe(75000);
    expect(rows[rows.length - 1].upTo).toBeNull();
  });
  it('lists National Insurance and every loan plan', () => {
    expect(flat(niRows())).toEqual([['Nothing', 12570, 0], ['Main', 50270, 0.08], ['Upper', null, 0.02]]);
    expect(loanRows().map(r => [r.plan, r.over, r.rate])).toEqual([
      ['plan1', 26900, 0.09], ['plan2', 29385, 0.09], ['plan4', 33795, 0.09], ['plan5', 25000, 0.09], ['postgrad', 21000, 0.06],
    ]);
  });
});
