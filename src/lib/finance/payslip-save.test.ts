import { describe, expect, it } from 'vitest';
import type { Payslip } from './payslip';
import { resolvePayslipWrite, type StoredPayslipMatch } from './payslip-save';

const slip = (over: Partial<Payslip> = {}): Payslip => ({
  id: 'new', payDate: '2026-11-28', employer: 'Sample Co', gross: 3000, incomeTax: 400, nationalInsurance: 200,
  pensionEmployee: 150, pensionEmployer: 90, studentLoan: 0, otherDeductions: 0, net: 2250, ...over,
});
const line = { label: 'Basic pay', amount: 3000, kind: 'payment' as const };
const stored: StoredPayslipMatch = { id: 'old', storage_path: 'p/old.pdf', notes: 'Kept note', lines: [line] };

describe('resolvePayslipWrite', () => {
  it('writes a new payslip under its own id when no row has its date and employer', () => {
    expect(resolvePayslipWrite(slip(), null, new Set())).toEqual({ kind: 'write', id: 'new', storagePath: null, notes: null, lines: [] });
  });

  it('refuses a loaded payslip edited onto another row', () => {
    expect(resolvePayslipWrite(slip({ id: 'mine' }), stored, new Set(['mine', 'old']))).toEqual({ kind: 'conflict' });
  });

  it('lands an unloaded id on the stored row, keeping its document, notes and lines', () => {
    expect(resolvePayslipWrite(slip(), stored, new Set())).toEqual({
      kind: 'write', id: 'old', storagePath: 'p/old.pdf', notes: 'Kept note', lines: [line],
    });
  });

  it('drops the stored lines when the payslip brings a different document', () => {
    expect(resolvePayslipWrite(slip({ storagePath: 'p/new.pdf' }), stored, new Set())).toMatchObject({
      id: 'old', storagePath: 'p/new.pdf', lines: [],
    });
  });

  it('keeps nothing from itself when saving its own row: the payslip says what it holds', () => {
    expect(resolvePayslipWrite(slip({ id: 'old' }), stored, new Set(['old']))).toEqual({
      kind: 'write', id: 'old', storagePath: null, notes: null, lines: [],
    });
  });
});
