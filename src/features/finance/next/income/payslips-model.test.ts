import { describe, expect, it } from 'vitest';
import type { Payslip } from '@/lib/finance/payslip';
import {
  fillDraftFromRead, projectHeadlineYear, takenOff,
  draftOf, groupPayslips, headlineScope, loanVerdict, parseMoney, payslipFromDraft, shareOf, studentLoanRepaid, summarise,
} from './payslips-model';

const slip = (id: string, payDate: string, employer: string | undefined, gross: number, net: number): Payslip => ({
  id, payDate, employer, gross, net, incomeTax: 100, nationalInsurance: 50, pensionEmployee: 20,
  pensionEmployer: 0, studentLoan: 0, otherDeductions: 0,
});

const slips = [
  slip('a', '2026-03-28', 'Ellery', 1000, 700),
  slip('b', '2026-04-28', 'Harbour', 2000, 1500),
  slip('c', '2026-05-28', 'Harbour', 2000, 1500),
];

describe('groupPayslips', () => {
  it('orders tax years newest first and splits at 6 April', () => {
    const g = groupPayslips(slips, 'tax');
    expect(g.map(x => x.title)).toEqual(['2026/27', '2025/26']);
    expect(g[0].slips.map(s => s.id)).toEqual(['c', 'b']);
  });
  it('groups by calendar year and employer', () => {
    expect(groupPayslips(slips, 'calendar').map(x => x.title)).toEqual(['2026']);
    const e = groupPayslips(slips, 'employer');
    expect(e.map(x => x.title)).toEqual(['Harbour', 'Ellery']);
    expect(e[0].summary.count).toBe(2);
  });
  it('treats a missing employer as its own group and a group of one as valid', () => {
    const g = groupPayslips([slip('x', '2026-01-01', undefined, 10, 5)], 'employer');
    expect(g).toHaveLength(1);
    expect(g[0].title).toBe('No employer');
  });
  it('puts undated payslips last', () => {
    const g = groupPayslips([slip('x', 'nope', 'A', 1, 1), ...slips], 'calendar');
    expect(g.map(x => x.title)).toEqual(['2026', 'Date unknown']);
  });
  it('returns nothing for no payslips', () => {
    expect(groupPayslips([], 'tax')).toEqual([]);
  });
});

describe('totals', () => {
  it('computes deductions as gross minus net', () => {
    expect(summarise(slips)).toMatchObject({ count: 3, gross: 5000, net: 3700, deductions: 1300, taxAndNi: 450, pension: 60 });
  });
  it('is all zero when empty', () => {
    expect(summarise([])).toMatchObject({ count: 0, gross: 0, net: 0, deductions: 0 });
  });
  it('scopes the headline to the newest group, or all time for employers', () => {
    expect(headlineScope(groupPayslips(slips, 'tax'), 'tax')).toMatchObject({ label: 'tax year 2026/27', summary: { count: 2 } });
    expect(headlineScope(groupPayslips(slips, 'employer'), 'employer')).toMatchObject({ label: 'all time', summary: { count: 3 } });
    expect(headlineScope([], 'calendar').summary.count).toBe(0);
  });
});

describe('loanVerdict and shareOf', () => {
  const f = (n: number) => `£${n}`;
  it('words the gap', () => {
    expect(loanVerdict(1390, 1387, f)).toBe('£3 more than owed');
    expect(loanVerdict(1380, 1387, f)).toBe('£7 less');
    expect(loanVerdict(1387, 1387, f)).toBe('matches');
    expect(loanVerdict(1, null, f)).toBeNull();
  });
  it('clamps shares and survives zero gross', () => {
    expect(shareOf(50, 200)).toBe(25);
    expect(shareOf(5, 0)).toBe(0);
    expect(shareOf(300, 200)).toBe(100);
  });
});

describe('studentLoanRepaid', () => {
  const loan = (id: string, payDate: string, employer: string | undefined, studentLoan: number): Payslip => ({ ...slip(id, payDate, employer, 3000, 2200), studentLoan });
  it('totals every payslip and splits it by employer, latest employer first', () => {
    const r = studentLoanRepaid([
      loan('a', '2025-01-28', 'Ellery', 40), loan('b', '2025-02-28', 'Ellery', 41),
      loan('c', '2026-05-28', 'Harbour', 120.5), loan('d', '2026-06-28', ' Harbour ', 120.5),
      loan('e', '2026-07-28', 'Harbour', 0),
    ]);
    expect(r).toMatchObject({ total: 322, count: 4, since: '2025-01-28' });
    expect(r.rows.map(x => [x.employer, x.count, x.total, x.perSlip])).toEqual([['Harbour', 2, 241, 120.5], ['Ellery', 2, 81, 40.5]]);
  });
  it('is empty with no loan taken, and names a payslip with no employer', () => {
    expect(studentLoanRepaid([loan('a', '2026-01-28', 'Ellery', 0)])).toEqual({ total: 0, count: 0, since: null, rows: [] });
    expect(studentLoanRepaid([loan('a', '2026-01-28', undefined, 10)]).rows[0].employer).toBe('No employer');
  });
});

describe('payslip drafts', () => {
  const base = { id: 'p1', storagePath: 'docs/p1.pdf', notes: 'Bonus month', lines: undefined };

  it('opens a new payslip blank, dated today', () => {
    const d = draftOf(null, '2026-12-12');
    expect(d.payDate).toBe('2026-12-12');
    expect(d.gross).toBe('');
    expect(d.employer).toBe('');
  });

  it('opens a stored payslip with zero left blank', () => {
    const d = draftOf(slip('a', '2026-03-28', 'Ellery', 1000, 700), '2026-12-12');
    expect(d).toMatchObject({ payDate: '2026-03-28', employer: 'Ellery', gross: '1000', net: '700', incomeTax: '100', studentLoan: '' });
  });

  it('reads money as typed, with commas and a pound sign', () => {
    expect(parseMoney('')).toBe(0);
    expect(parseMoney(' £1,234.56 ')).toBe(1234.56);
    expect(parseMoney('.5')).toBe(0.5);
    expect(parseMoney('12.345')).toBe(12.345);
    expect(parseMoney('-50')).toBe(-50);
    expect(parseMoney('1e3')).toBeUndefined();
    expect(parseMoney('.')).toBeUndefined();
    expect(parseMoney('-')).toBeUndefined();
    expect(parseMoney('1-2')).toBeUndefined();
  });

  it('round-trips a stored payslip, keeping what the form does not show', () => {
    const p = { ...slip('p1', '2026-03-28', 'Ellery', 1000, 700), ...base };
    const out = payslipFromDraft(draftOf(p, '2026-12-12'), base);
    expect(out.payslip).toEqual(p);
  });

  it('keeps a refund: negative tax round-trips, negative gross or pension does not save', () => {
    const p = { ...slip('p1', '2026-03-28', 'Ellery', 1000, 900), ...base, incomeTax: -50 };
    expect(payslipFromDraft(draftOf(p, '2026-12-12'), base).payslip).toEqual(p);
    const d = { ...draftOf(p, '2026-12-12'), gross: '-1', pensionEmployer: '-2' };
    expect(payslipFromDraft(d, base).errors).toEqual({ gross: 'Cannot be below zero', pensionEmployer: 'Cannot be below zero' });
  });

  it('blanks a cleared employer rather than storing an empty name', () => {
    const d = { ...draftOf(null, '2026-12-12'), gross: '100', net: '90', employer: '  ' };
    expect(payslipFromDraft(d, base).payslip?.employer).toBeUndefined();
  });

  it('names each field that stops a save', () => {
    const d = { ...draftOf(null, '2026-02-30'), payDate: '2026-13-01', gross: 'abc', net: '', incomeTax: '1.2.3' };
    expect(payslipFromDraft(d, base).errors).toEqual({
      payDate: 'Pick the day you were paid',
      gross: 'Type an amount, like 1,234.56',
      incomeTax: 'Type an amount, like 1,234.56',
    });
  });

  it('needs gross pay or take-home', () => {
    expect(payslipFromDraft(draftOf(null, '2026-12-12'), base).errors).toEqual({ gross: 'Type the gross pay or the take-home' });
  });
});

describe('fillDraftFromRead', () => {
  const blank = draftOf(null, '2026-12-12');
  const read = { payDate: '2026-11-28', employer: 'Sample Co', gross: 3000, incomeTax: 400, net: 2200 };

  it('fills a new payslip from the read, keeping what was typed', () => {
    const typed = { ...blank, employer: 'Typed Ltd' };
    const out = fillDraftFromRead(typed, read, new Set(['employer']), blank);
    expect(out.draft).toMatchObject({ payDate: '2026-11-28', employer: 'Typed Ltd', gross: '3000', incomeTax: '400', net: '2200' });
    expect(out.filled).toBe(4);
    expect(out.differ).toEqual({ employer: 'Sample Co' });
  });

  it('returns untyped fields a second PDF did not find to blank, date and employer included', () => {
    const first = fillDraftFromRead(blank, { ...read, studentLoan: 90 }, new Set(), blank).draft;
    expect(first.studentLoan).toBe('90');
    const second = fillDraftFromRead(first, { gross: 3100 }, new Set(), blank).draft;
    expect(second).toMatchObject({ studentLoan: '', payDate: '2026-12-12', employer: '', gross: '3100' });
  });

  it('only fills blanks on an edit, and offers the PDF value where a stored one differs', () => {
    const stored = { ...blank, payDate: '2026-10-28', employer: 'sample co', gross: '3,000.00', incomeTax: '410', net: '' };
    const out = fillDraftFromRead(stored, read, new Set(), null);
    expect(out.draft).toMatchObject({ payDate: '2026-10-28', gross: '3,000.00', incomeTax: '410', net: '2200' });
    expect(out.filled).toBe(1);
    expect(out.differ).toEqual({ payDate: '2026-11-28', incomeTax: '400' });
  });
});

describe('takenOff', () => {
  const fmt = (n: number) => `£${n.toFixed(2)}`;
  it('writes a deduction with a minus and a refund with a plus', () => {
    expect(takenOff(50, fmt)).toBe('−£50.00');
    expect(takenOff(-50, fmt)).toBe('+£50.00');
  });
});

describe('projectHeadlineYear', () => {
  const monthly = { gross: 4000, net: 3000, taxAndNi: 800, pension: 200, studentLoan: 150 };
  const taxSlips = [
    { ...slip('apr', '2026-04-28', 'Harbour', 4000, 3000), studentLoan: 120 },
    { ...slip('nov', '2026-11-28', 'Harbour', 4000, 3000), studentLoan: 120 },
  ];

  it('projects remaining unpaid months for the current tax year', () => {
    // 14 Dec 2026 is tax month 8 (Dec..Mar = 4 unpaid months left).
    const groups = groupPayslips(taxSlips, 'tax');
    expect(projectHeadlineYear(groups, 'tax', monthly, '2026-12-14')).toEqual({
      remainingMonths: 4,
      gross: 24000,
      net: 18000,
      taxAndNi: 3500,
      pension: 840,
      studentLoan: 840,
    });
  });

  it('does not double-count the current tax month once paid', () => {
    const withDec = [...taxSlips, slip('dec', '2026-12-24', 'Harbour', 4000, 3000)];
    const groups = groupPayslips(withDec, 'tax');
    expect(projectHeadlineYear(groups, 'tax', monthly, '2026-12-28')).toMatchObject({
      remainingMonths: 3,
      gross: 24000,
      net: 18000,
    });
  });

  it('projects remaining unpaid months for the current calendar year and returns null once December is paid', () => {
    const groups = groupPayslips(taxSlips, 'calendar');
    expect(projectHeadlineYear(groups, 'calendar', monthly, '2026-12-14')).toEqual({
      remainingMonths: 1,
      gross: 12000,
      net: 9000,
      taxAndNi: 1100,
      pension: 240,
      studentLoan: 390,
    });
    const withDec = groupPayslips([...taxSlips, slip('dec', '2026-12-24', 'Harbour', 4000, 3000)], 'calendar');
    expect(projectHeadlineYear(withDec, 'calendar', monthly, '2026-12-28')).toBeNull();
  });

  it('returns null for employer grouping, past years, or missing salary', () => {
    expect(projectHeadlineYear(groupPayslips(taxSlips, 'employer'), 'employer', monthly, '2026-12-14')).toBeNull();
    expect(projectHeadlineYear(groupPayslips([slip('old', '2026-03-28', 'Harbour', 4000, 3000)], 'tax'), 'tax', monthly, '2026-12-14')).toBeNull();
    expect(projectHeadlineYear(groupPayslips(taxSlips, 'tax'), 'tax', null, '2026-12-14')).toBeNull();
    expect(projectHeadlineYear(groupPayslips(taxSlips, 'tax'), 'tax', { ...monthly, gross: 0 }, '2026-12-14')).toBeNull();
  });
});
