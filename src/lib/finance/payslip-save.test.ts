import { describe, expect, it } from 'vitest';
import type { Payslip } from './payslip';
import { mergeImportedPayslip, payslipInTheWay, payslipToReplace, resolvePayslipWrite, type StoredPayslipMatch } from './payslip-save';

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

describe('payslipToReplace', () => {
  const saved = [slip({ id: 'nov', payDate: '2026-11-28', employer: 'Apex Aerospace' })];
  const week = (day: string, over: Partial<Payslip> = {}) => slip({ id: day, payDate: `2026-11-${day}`, gross: 700, net: 560, ...over });

  it('finds the same payslip saved under another employer, and not a different one of that date', () => {
    expect(payslipToReplace(saved, slip({ employer: 'Beacon Staffing' }), false)?.id).toBe('nov');
    expect(payslipToReplace(saved, slip({ employer: 'Beacon Staffing', gross: 1800, net: 1500 }), false)).toBeUndefined();
  });

  it('looks across the month only when the filename gave a month and no day', () => {
    expect(payslipToReplace(saved, slip({ payDate: '2026-11-01' }), true)?.id).toBe('nov');
    expect(payslipToReplace(saved, slip({ payDate: '2026-11-01' }), false)).toBeUndefined();
    // A name that says the 1st means the 1st.
    expect(payslipToReplace([week('08')], week('01'), false)).toBeUndefined();
  });

  it('lands a retry on the payslip the first try saved', () => {
    expect(payslipToReplace([week('28'), week('01')], week('01'), true)?.id).toBe('01');
  });

  it('keeps weekly payslips with equal pay apart', () => {
    let kept: Payslip[] = [];
    for (const day of ['07', '14', '21', '28']) {
      const file = week(day);
      const old = payslipToReplace(kept, file, false);
      kept = [file, ...kept.filter(p => p.id !== old?.id)];
    }
    expect(kept).toHaveLength(4);
    expect(payslipToReplace(kept, week('01'), true)).toBeUndefined();
    expect(payslipToReplace(kept, week('01', { gross: 0, net: 0 }), true)).toBeUndefined();
    expect(payslipInTheWay(kept, week('01'))).toBeUndefined();
    // A file that only says November would be saved as the 1st, over a payslip already there.
    expect(payslipInTheWay([week('01', { id: 'first' }), ...kept], week('01'))?.id).toBe('first');
  });

  it('picks the week with the same pay, and a lone payslip for a file with no figures', () => {
    const weeks = [week('28'), week('21', { gross: 800, net: 630 }), week('14', { gross: 650, net: 530 })];
    expect(payslipToReplace(weeks, week('01', { gross: 800, net: 630 }), true)?.id).toBe('21');
    expect(payslipToReplace(saved, slip({ payDate: '2026-11-01', employer: 'apex aerospace ', gross: 0, net: 0 }), true)?.id).toBe('nov');
    expect(payslipToReplace(saved, slip({ payDate: '2026-11-01', employer: 'Other', gross: 0, net: 0 }), true)).toBeUndefined();
  });
});

describe('mergeImportedPayslip', () => {
  const typed = slip({ id: 'old', payDate: '2026-11-28', employer: 'Apex Aerospace', incomeTax: 410, pensionEmployer: 250, otherDeductions: 100, notes: 'Kept note', storagePath: 'p/old.pdf', lines: [line] });
  const file = slip({ payDate: '2026-11-01', employer: 'Beacon Staffing', incomeTax: 0, pensionEmployer: 0, gross: 3100, net: 2300 });

  it('takes what the file said and keeps the rest, note included', () => {
    expect(mergeImportedPayslip(file, new Set(['employer', 'gross', 'net']), typed, 'p/new.pdf')).toEqual({
      ...typed, employer: 'Beacon Staffing', gross: 3100, net: 2300, lines: undefined, storagePath: 'p/new.pdf',
    });
  });

  it('clears a deduction that a file whose figures add up does not have', () => {
    const balanced = slip({ gross: 3000, incomeTax: 400, nationalInsurance: 200, pensionEmployee: 0, pensionEmployer: 0, net: 2400 });
    expect(mergeImportedPayslip(balanced, new Set(['gross', 'incomeTax', 'nationalInsurance', 'net']), typed, 'p/new.pdf'))
      .toMatchObject({ incomeTax: 400, pensionEmployee: 0, otherDeductions: 0, pensionEmployer: 250 });
  });

  it('keeps every figure and its lines when the file gave none', () => {
    expect(mergeImportedPayslip(slip({ gross: 0, net: 0 }), new Set(), typed)).toEqual(typed);
  });

  it('keeps the lines with the old document when the new one was not stored', () => {
    expect(mergeImportedPayslip(file, new Set(['gross', 'net']), typed)).toMatchObject({ gross: 3100, storagePath: 'p/old.pdf', lines: [line] });
  });

  it('is the file itself when nothing is saved yet', () => {
    expect(mergeImportedPayslip(file, new Set(['gross']), undefined, 'p/new.pdf')).toEqual({ ...file, storagePath: 'p/new.pdf' });
  });
});
