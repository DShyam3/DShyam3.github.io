import { describe, expect, it } from 'vitest';
import type { Payslip, PayslipTotals } from '@/lib/finance/payslip';
import {
  axisMoney, barHeights, daysUntilText, moneyTicks, sharePercent, employerInitials, monthlyPay, payBar, paydayMoveNote, payShare, percentOf, taxMonthIndex,
} from './overview-model';

const slip = (payDate: string, gross: number, net: number): Payslip => ({
  id: payDate, payDate, gross, net, incomeTax: 0, nationalInsurance: 0, pensionEmployee: 0,
  pensionEmployer: 0, studentLoan: 0, otherDeductions: 0,
});

describe('percentOf', () => {
  it('rounds and guards a missing whole', () => {
    expect(percentOf(7458, 36560)).toBe(20);
    expect(percentOf(5, 0)).toBeNull();
    expect(percentOf(Number.NaN, 10)).toBeNull();
  });
});

describe('monthlyPay', () => {
  const bonus = { ...slip('2026-07-28', 5060, 3500), lines: [{ label: 'Salary', amount: 4500, kind: 'payment' as const }, { label: 'Performance bonus', amount: 560, kind: 'payment' as const }] };
  const slips = [slip('2026-04-28', 4500, 3000), slip('2026-06-26', 4500, 3000), bonus, slip('2026-08-28', 4800, 3200)];
  const bars = monthlyPay(slips, 2026, 3000, '2026-09-10');
  it('runs April to March', () => {
    expect(bars.map(b => b.label).slice(0, 2)).toEqual(['Apr', 'May']);
    expect(bars[11].label).toBe('Mar');
  });
  it('marks payslip months actual and flags only pay the payslip names as extra', () => {
    expect(bars[0].kind).toBe('actual');
    expect(bars[3]).toMatchObject({ kind: 'actual', value: 3500, extra: 560 });
    // A pay rise is not extra pay.
    expect(bars[4]).toMatchObject({ kind: 'actual', value: 3200, extra: 0 });
  });
  it('leaves a past month with no payslip empty and expects only months still to come', () => {
    expect(bars[1]).toMatchObject({ kind: 'none', value: 0 });
    expect(bars[5]).toMatchObject({ kind: 'expected', value: 3000 });
    expect(bars[11]).toMatchObject({ kind: 'expected', value: 3000 });
  });
  it('has no expected bars without a figure', () => {
    expect(monthlyPay([], 2026, 0, '2026-04-01').every(b => b.kind === 'none')).toBe(true);
  });
  it('ignores another tax year', () => {
    expect(monthlyPay([slip('2026-04-05', 1, 1)], 2026, 0, '2026-04-01')[0].kind).toBe('none');
  });
  it('puts a payslip on 1 to 5 April in the last tax month, not the first', () => {
    const b = monthlyPay([slip('2026-04-28', 3000, 3000), slip('2027-04-03', 2000, 2000)], 2026, 0, '2027-04-04');
    expect(b[0]).toMatchObject({ kind: 'actual', value: 3000 });
    expect(b[11]).toMatchObject({ label: 'Mar', kind: 'actual', value: 2000 });
  });
  it('marks every month past once the tax year is over', () => {
    expect(monthlyPay([], 2025, 3000, '2026-09-01').every(b => b.kind === 'none')).toBe(true);
  });
});

describe('taxMonthIndex', () => {
  it('counts tax months from the 6th', () => {
    expect(taxMonthIndex('2026-04-06', 2026)).toBe(0);
    expect(taxMonthIndex('2026-05-05', 2026)).toBe(0);
    expect(taxMonthIndex('2026-05-06', 2026)).toBe(1);
    expect(taxMonthIndex('2027-01-02', 2026)).toBe(8);
    expect(taxMonthIndex('2027-04-05', 2026)).toBe(11);
    expect(taxMonthIndex('2027-04-06', 2026)).toBe(-1);
    expect(taxMonthIndex('2026-04-05', 2026)).toBe(-1);
    expect(taxMonthIndex('nonsense', 2026)).toBe(-1);
  });
});

describe('barHeights', () => {
  it('scales to the tallest and survives all zeros', () => {
    expect(barHeights([{ label: 'a', kind: 'actual', value: 50, extra: 0 }, { label: 'b', kind: 'actual', value: 100, extra: 0 }])).toEqual([50, 100]);
    expect(barHeights([{ label: 'a', kind: 'none', value: 0, extra: 0 }])).toEqual([0]);
  });
  it('scales to an axis top when given one', () => {
    expect(barHeights([{ label: 'a', kind: 'actual', value: 3000, extra: 0 }], 4000)).toEqual([75]);
  });
});

describe('moneyTicks, axisMoney and sharePercent', () => {
  it('rounds the axis up past the tallest bar in round steps', () => {
    expect(moneyTicks(3780)).toEqual([0, 2000, 4000]);
    expect(moneyTicks(2693)).toEqual([0, 1000, 2000, 3000]);
    expect(moneyTicks(950)).toEqual([0, 500, 1000]);
    expect(moneyTicks(0)).toEqual([]);
    expect(moneyTicks(Number.NaN)).toEqual([]);
  });
  it('labels money and shares briefly', () => {
    expect([axisMoney(0), axisMoney(800), axisMoney(2000), axisMoney(2500), axisMoney(-80)]).toEqual(['£0', '£800', '£2k', '£2.5k', '−£80']);
    expect([sharePercent(71.6), sharePercent(0.3), sharePercent(0)]).toEqual(['72%', '<1%', '0%']);
  });
});

describe('payBar and payShare', () => {
  it('limits the bar width but keeps the actual percentage after refunds', () => {
    expect(payBar(1100, 1000)).toEqual({ pct: 100, label: '110%' });
    expect(payBar(-100, 1000)).toEqual({ pct: 0, label: '−10%' });
    expect(payBar(-1, 1000)).toEqual({ pct: 0, label: '−<1%' });
    expect(payBar(50, 200)).toEqual({ pct: 25, label: '25%' });
    expect(payBar(1, 1000)).toEqual({ pct: 0.1, label: '<1%' });
    expect(payBar(5, 0)).toEqual({ pct: 0, label: undefined });
  });
  const totals = { count: 1, gross: 1000, incomeTax: 150, nationalInsurance: 60, pensionEmployee: 50, pensionEmployer: 0, studentLoan: 40, otherDeductions: 0, net: 700 } as PayslipTotals;
  it('is a share of gross', () => {
    expect(payShare(totals).map(r => r.pct)).toEqual([70, 15, 6, 5, 4]);
  });
  it('is empty with no gross', () => {
    expect(payShare({ ...totals, gross: 0 })).toEqual([]);
  });
  it('shows other deductions only when there are some, so shares add up', () => {
    const rows = payShare({ ...totals, net: totals.net - 200, otherDeductions: 200 });
    expect(rows[rows.length - 1]).toMatchObject({ key: 'other', amount: 200 });
    expect(Math.round(rows.reduce((n, r) => n + r.pct, 0))).toBe(100);
  });
  it('prints the true shares when a tax refund takes pay above gross', () => {
    const rows = payShare({ ...totals, incomeTax: -100, nationalInsurance: 0, pensionEmployee: 0, studentLoan: 0, otherDeductions: -50, net: 1150 });
    expect(rows.map(r => [r.key, r.pct, r.share])).toEqual([
      ['net', 100, '115%'], ['tax', 0, '−10%'], ['ni', 0, '0%'], ['pension', 0, '0%'], ['loan', 0, '0%'], ['other', 0, '−5%'],
    ]);
  });
});

describe('small formatters', () => {
  it('takes initials', () => {
    expect(employerInitials('Harbour & Finch')).toBe('HF');
    expect(employerInitials('acme')).toBe('A');
    expect(employerInitials(undefined)).toBe('–');
  });
  it('explains a moved payday', () => {
    expect(paydayMoveNote(false, null)).toBeNull();
    expect(paydayMoveNote(true, 'bank_holiday')).toBe('moved for a bank holiday');
    expect(paydayMoveNote(true, 'weekend')).toBe('moved for the weekend');
  });
  it('words days away', () => {
    expect([0, 1, 12].map(daysUntilText)).toEqual(['today', 'tomorrow', 'in 12 days']);
  });
  it('writes halves', () => {
  });
});
