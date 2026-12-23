import { describe, expect, it } from 'vitest';
import {
  calendarYearOf, checkPayslip, compareToModel, deductionRate, effectiveTaxRate, estimatePayslipBikTax, findDuplicatePayslip, findMissingPayslipMonths, formatPayslipLineLabel, inTaxYear,
  grossSharePercent, groupPayslipLines, studentLoanExpectedInTaxYear, studentLoanPaidInTaxYear, sumPayslips, taxYearOf, totalDeductions, type Payslip,
} from './payslip';

const slip = (over: Partial<Payslip> = {}): Payslip => ({
  id: 'p1',
  payDate: '2026-08-28',
  gross: 4000,
  incomeTax: 600,
  nationalInsurance: 250,
  pensionEmployee: 200,
  pensionEmployer: 300,
  studentLoan: 150,
  otherDeductions: 0,
  net: 2800,
  ...over,
});

describe('groupPayslipLines', () => {
  it('has no payrolled benefits for missing or empty lines', () => {
    expect(groupPayslipLines(undefined)).toMatchObject({ biks: [], bikTotal: 0 });
    expect(groupPayslipLines([])).toMatchObject({ biks: [], bikTotal: 0 });
  });

  it('keeps a single payrolled benefit to the penny', () => {
    expect(groupPayslipLines([{ kind: 'bik', label: 'Health', amount: 12.34 }]).bikTotal).toBe(12.34);
  });

  it('totals only payrolled benefits in order, including negative adjustments', () => {
    const groups = groupPayslipLines([
      { kind: 'bik', label: 'Health', amount: 12.30 },
      { kind: 'benefit', label: 'Gym', amount: 15 },
      { kind: 'payment', label: 'Salary', amount: 1000 },
      { kind: 'bik', label: 'Correction', amount: -0.10 },
      { kind: 'deduction', label: 'Tax', amount: 50 },
    ]);
    expect(groups.biks.map(line => line.label)).toEqual(['Health', 'Correction']);
    expect(groups.bikTotal).toBe(12.20);
  });
});

describe('estimatePayslipBikTax', () => {
  it('estimates higher-rate (40%) tax on payrolled benefits from the payslip salary', () => {
    const est = estimatePayslipBikTax(slip({
      gross: 6000,
      pensionEmployee: 300,
      incomeTax: 1200,
      lines: [
        { kind: 'bik', label: 'Dental Insurance', amount: 40 },
        { kind: 'bik', label: 'Medical Insurance', amount: 100 },
        { kind: 'bik', label: 'Travel Insurance', amount: 10 },
      ],
    }));
    expect(est).not.toBeNull();
    // (40 + 100 + 10) x 40%.
    expect(est!.tax).toBe(60);
    expect(Math.round(est!.rate * 100)).toBe(40);
  });

  it('estimates basic-rate (20%) tax for a basic-rate salary', () => {
    const est = estimatePayslipBikTax(slip({
      gross: 2500,
      pensionEmployee: 125,
      incomeTax: 270,
      lines: [{ kind: 'bik', label: 'Medical', amount: 100 }],
    }));
    expect(est).toEqual({ tax: 20, rate: 0.2 });
  });

  it('clamps estimated benefit tax to the payslip income tax and returns null without positive BIK or tax', () => {
    expect(estimatePayslipBikTax(slip({ incomeTax: 10, lines: [{ kind: 'bik', label: 'Medical', amount: 100 }] }))?.tax).toBe(10);
    expect(estimatePayslipBikTax(slip({ lines: [] }))).toBeNull();
    expect(estimatePayslipBikTax(slip({ incomeTax: 0, lines: [{ kind: 'bik', label: 'Medical', amount: 100 }] }))).toBeNull();
  });
});

describe('grossSharePercent', () => {
  it('preserves signed shares and take-home above gross after a refund', () => {
    expect(grossSharePercent(750, 1000)).toBe(75);
    expect(grossSharePercent(0, 1000)).toBe(0);
    expect(grossSharePercent(-100, 1000)).toBe(-10);
    expect(grossSharePercent(1100, 1000)).toBeCloseTo(110);
  });

  it('omits undefined percentages for nonpositive gross or nonfinite values', () => {
    expect(grossSharePercent(100, 0)).toBeNull();
    expect(grossSharePercent(100, -1)).toBeNull();
    expect(grossSharePercent(100, Infinity)).toBeNull();
    expect(grossSharePercent(NaN, 1000)).toBeNull();
  });
});

describe('totalDeductions', () => {
  it('adds what came off gross', () => {
    expect(totalDeductions(slip())).toBe(1200);
  });

  it('excludes the employer pension contribution', () => {
    // The classic way to make net stop reconciling: it never came out of pay.
    expect(totalDeductions(slip({ pensionEmployer: 99999 }))).toBe(1200);
  });
});

describe('checkPayslip', () => {
  it('reconciles when gross minus deductions equals the stated net', () => {
    const check = checkPayslip(slip());
    expect(check.expectedNet).toBe(2800);
    expect(check.difference).toBe(0);
    expect(check.reconciles).toBe(true);
  });

  it('reports the gap when a figure was miskeyed', () => {
    const check = checkPayslip(slip({ net: 2750 }));
    expect(check.difference).toBe(-50);
    expect(check.reconciles).toBe(false);
  });

  it('tolerates floating-point noise rather than calling it a fault', () => {
    const check = checkPayslip(slip({ gross: 4000.1, net: 2800.1 }));
    expect(check.reconciles).toBe(true);
  });
});

describe('rates', () => {
  it('reports deductions and tax as shares of gross', () => {
    expect(deductionRate(slip())).toBeCloseTo(30, 6);
    expect(effectiveTaxRate(slip())).toBeCloseTo(21.25, 6);
  });

  it('returns zero on zero gross instead of NaN', () => {
    const empty = slip({ gross: 0 });
    expect(deductionRate(empty)).toBe(0);
    expect(effectiveTaxRate(empty)).toBe(0);
    expect(Number.isNaN(deductionRate(empty))).toBe(false);
  });
});

describe('sumPayslips', () => {
  it('totals every column and counts the slips', () => {
    const totals = sumPayslips([slip(), slip({ id: 'p2' })]);
    expect(totals.count).toBe(2);
    expect(totals.gross).toBe(8000);
    expect(totals.studentLoan).toBe(300);
    expect(totals.pensionEmployer).toBe(600);
  });

  it('returns zeroes for no payslips', () => {
    expect(sumPayslips([])).toEqual({
      count: 0, gross: 0, incomeTax: 0, nationalInsurance: 0,
      pensionEmployee: 0, pensionEmployer: 0, studentLoan: 0, otherDeductions: 0, net: 0,
    });
  });
});

describe('taxYearOf', () => {
  it('starts the year on 6 April', () => {
    expect(taxYearOf('2026-04-06')).toBe(2026);
    expect(taxYearOf('2026-04-05')).toBe(2025);
  });

  it('puts the calendar new year in the previous tax year', () => {
    expect(taxYearOf('2027-01-15')).toBe(2026);
    expect(taxYearOf('2026-12-31')).toBe(2026);
  });

  it('handles a date well inside the year', () => {
    expect(taxYearOf('2026-08-28')).toBe(2026);
  });

  it('still reads a full timestamp, which the payslips page passes for "now"', () => {
    // Midday UTC is the same calendar day in every zone from -11 to +11.
    expect(taxYearOf('2026-08-28T12:00:00.000Z')).toBe(2026);
    expect(taxYearOf('2027-01-15T12:00:00.000Z')).toBe(2026);
  });

  it('puts a timestamp on the right side of 6 April by its local day', () => {
    // 09:00 UTC is the same calendar day in every zone from UTC-9 to UTC+14.
    expect(taxYearOf('2026-04-06T09:00:00.000Z')).toBe(2026);
    expect(taxYearOf('2026-04-05T09:00:00.000Z')).toBe(2025);
  });

  it('reads a leap day and the turn of the calendar year from the string itself', () => {
    expect(taxYearOf('2024-02-29')).toBe(2023);
    expect(taxYearOf('2026-01-01')).toBe(2025);
    expect(taxYearOf('2026-12-31')).toBe(2026);
  });

  it('is NaN for something that is not a date, rather than a plausible year', () => {
    expect(taxYearOf('')).toBeNaN();
    expect(taxYearOf('not a date')).toBeNaN();
  });
});

describe('calendarYearOf', () => {
  it('runs January to December, so either side of 6 April is the same year', () => {
    expect(calendarYearOf('2026-04-05')).toBe(2026);
    expect(calendarYearOf('2026-04-06')).toBe(2026);
  });

  it('turns over on 1 January, where the tax year does not', () => {
    expect(calendarYearOf('2026-12-31')).toBe(2026);
    expect(calendarYearOf('2027-01-01')).toBe(2027);
    expect(taxYearOf('2027-01-01')).toBe(2026);
  });

  it('reads a pay date from the string itself, whatever the timezone', () => {
    expect(calendarYearOf('2024-02-29')).toBe(2024);
    expect(calendarYearOf('2027-01-01')).toBe(2027);
  });

  it('still reads a full timestamp, which the payslips page passes for "now"', () => {
    // Mid-year, so no timezone moves it into another calendar year.
    expect(calendarYearOf('2026-08-28T12:00:00.000Z')).toBe(2026);
  });

  it('is NaN for something that is not a date, rather than a plausible year', () => {
    expect(calendarYearOf('')).toBeNaN();
    expect(calendarYearOf('not a date')).toBeNaN();
  });
});

describe('tax-year selection', () => {
  const slips = [
    slip({ id: 'a', payDate: '2026-03-28', studentLoan: 100 }), // 2025/26
    slip({ id: 'b', payDate: '2026-04-28', studentLoan: 150 }), // 2026/27
    slip({ id: 'c', payDate: '2027-02-28', studentLoan: 175 }), // 2026/27
  ];

  it('selects by tax year, not calendar year', () => {
    expect(inTaxYear(slips, 2026).map(p => p.id)).toEqual(['b', 'c']);
    expect(inTaxYear(slips, 2025).map(p => p.id)).toEqual(['a']);
  });

  it('totals the student loan actually repaid in a tax year', () => {
    expect(studentLoanPaidInTaxYear(slips, 2026)).toBe(325);
    expect(studentLoanPaidInTaxYear(slips, 2024)).toBe(0);
  });
});

describe('compareToModel', () => {
  it('reports the gap and how far off it is', () => {
    expect(compareToModel(325, 300)).toEqual({
      actual: 325, modelled: 300, difference: 25, percentOff: 8.33,
    });
  });

  it('signs the difference so the payslip taking more is positive', () => {
    expect(compareToModel(280, 300).difference).toBe(-20);
  });

  it('distinguishes nothing to compare from a comparison of zero', () => {
    expect(compareToModel(325, null)).toEqual({
      actual: 325, modelled: null, difference: null, percentOff: null,
    });
    expect(compareToModel(325, 0)).toEqual({
      actual: 325, modelled: 0, difference: 325, percentOff: null,
    });
  });
});

describe('formatPayslipLineLabel', () => {
  it('translates arrears to backdated for clarity', () => {
    expect(formatPayslipLineLabel('Gym arrears')).toBe('Gym (backdated)');
    expect(formatPayslipLineLabel('Gym Arrears')).toBe('Gym (backdated)');
    expect(formatPayslipLineLabel('Gym - arrears')).toBe('Gym (backdated)');
    expect(formatPayslipLineLabel('Gym (arrears)')).toBe('Gym (backdated)');
    expect(formatPayslipLineLabel('arrears')).toBe('Backdated');
    expect(formatPayslipLineLabel('Arrears')).toBe('Backdated');
    expect(formatPayslipLineLabel('Pension arrears')).toBe('Pension (backdated)');
  });

  it('leaves standard payroll labels unchanged', () => {
    expect(formatPayslipLineLabel('Basic Salary')).toBe('Basic Salary');
    expect(formatPayslipLineLabel('Gym')).toBe('Gym');
    expect(formatPayslipLineLabel('Pension')).toBe('Pension');
  });
});

describe('studentLoanExpectedInTaxYear', () => {
  // An invented 2026/27: one month at one job, a May paid by both employers,
  // then the new job, with the pension sacrificed from July.
  const sample = [
    slip({ id: 'apr', payDate: '2026-04-30', gross: 2800, pensionEmployee: 100, studentLoan: 20 }),
    slip({ id: 'may-old', payDate: '2026-05-31', gross: 1900, pensionEmployee: 60, studentLoan: 0 }),
    slip({ id: 'may-new', payDate: '2026-05-31', gross: 1500, pensionEmployee: 0, studentLoan: 0 }),
    slip({ id: 'jun', payDate: '2026-06-30', gross: 4000, pensionEmployee: 0, studentLoan: 139 }),
    slip({ id: 'jul', payDate: '2026-07-31', gross: 4000, pensionEmployee: 210, studentLoan: 120 }),
    slip({ id: 'aug', payDate: '2026-08-31', gross: 4000, pensionEmployee: 210, studentLoan: 120 }),
    slip({ id: 'sep', payDate: '2026-09-30', gross: 4000, pensionEmployee: 210, studentLoan: 120 }),
    slip({ id: 'oct', payDate: '2026-10-31', gross: 4000, pensionEmployee: 210, studentLoan: 120 }),
  ];
  const plan2 = { annualThreshold: 29385, ratePercent: 9, pensionType: 'salary_sacrifice' as const };

  it('judges each payslip on its own pay, not today\'s salary times the count', () => {
    // 22 + 0 + 0 + 139 + 120 x 4. Today's £120.71 x 8 payslips would say
    // £965.68 and call £639 deducted a £327 shortfall.
    expect(studentLoanExpectedInTaxYear(sample, 2026, plan2)).toBe(641);
    expect(studentLoanPaidInTaxYear(sample, 2026)).toBe(639);
  });

  it('owes nothing on a payslip under a month\'s threshold, even in a month with two', () => {
    expect(studentLoanExpectedInTaxYear(sample.filter(p => p.id.startsWith('may')), 2026, plan2)).toBe(0);
  });

  it('charges on gross when the pension is not salary sacrifice', () => {
    // floor(9% x (4,000 - 2,448.75)) = 139 rather than 120.
    expect(studentLoanExpectedInTaxYear([sample[5]], 2026, { ...plan2, pensionType: 'net_pay' })).toBe(139);
  });

  it('keeps payslips from before a change of pension method on the old one', () => {
    // August and September after pension (120 each), October on gross (139).
    const changed = { ...plan2, pensionType: 'net_pay' as const, pensionTypeBefore: 'salary_sacrifice' as const, pensionTypeSince: '2026-10-31' };
    expect(studentLoanExpectedInTaxYear(sample.slice(5), 2026, changed)).toBe(120 * 2 + 139);
  });

  it('counts only the tax year asked for', () => {
    expect(studentLoanExpectedInTaxYear(sample, 2025, plan2)).toBe(0);
  });

  it('gives no figure when a payslip is not a number, rather than skipping it', () => {
    expect(studentLoanExpectedInTaxYear([...sample, slip({ id: 'bad', payDate: '2026-11-30', gross: Number.NaN })], 2026, plan2))
      .toBeUndefined();
  });

  it('subtracts non-pension benefit sacrifice lines when payslip.lines is present', () => {
    const withGym = slip({
      id: 'apr-gym',
      payDate: '2026-04-30',
      gross: 3000,
      pensionEmployee: 120,
      otherDeductions: 23.99,
      studentLoan: 36,
      lines: [
        { label: 'Pension', amount: 120, kind: 'benefit' },
        { label: 'Gym', amount: 23.99, kind: 'benefit' },
      ],
    });
    // floor(9% x (3,000 - 120 - 23.99 - 2,448.75)) = 36 rather than 38.
    expect(studentLoanExpectedInTaxYear([withGym], 2026, plan2)).toBe(36);
  });
});

describe('findDuplicatePayslip', () => {
  const existing = [
    slip({ id: 'hr-nov', payDate: '2026-11-30', employer: 'HarbourRobotics' }),
    slip({ id: 'anon-oct', payDate: '2026-10-31', employer: undefined }),
  ];

  it('matches same pay date and employer case-insensitively with trimming', () => {
    expect(findDuplicatePayslip(existing, { payDate: '2026-11-30', employer: ' harbourrobotics ' })?.id).toBe('hr-nov');
  });

  it('matches when both employers are blank', () => {
    expect(findDuplicatePayslip(existing, { payDate: '2026-10-31', employer: '' })?.id).toBe('anon-oct');
  });

  it('ignores the row currently being edited', () => {
    expect(findDuplicatePayslip(existing, { payDate: '2026-11-30', employer: 'HarbourRobotics', excludeId: 'hr-nov' })).toBeUndefined();
  });

  it('does not match a different employer on the same date', () => {
    expect(findDuplicatePayslip(existing, { payDate: '2026-11-30', employer: 'Ellery' })).toBeUndefined();
  });

  it('matches same month and employer when monthFallback is enabled for placeholder dates', () => {
    expect(findDuplicatePayslip(existing, { payDate: '2026-11-01', employer: 'HarbourRobotics', monthFallback: true })?.id).toBe('hr-nov');
    expect(findDuplicatePayslip(existing, { payDate: '2026-11-01', employer: 'HarbourRobotics', monthFallback: false })).toBeUndefined();
  });

  it('matches same pay date, gross, and net even when employer name differs', () => {
    expect(findDuplicatePayslip(existing, { payDate: '2026-11-30', employer: 'Ellery', gross: 4000, net: 2800 })?.id).toBe('hr-nov');
  });

  it('matches same month, gross, and net when monthFallback is enabled even if employer differs', () => {
    expect(findDuplicatePayslip(existing, { payDate: '2026-11-01', employer: 'Ellery', gross: 4000, net: 2800, monthFallback: true })?.id).toBe('hr-nov');
  });
});

describe('findMissingPayslipMonths', () => {
  it('returns any YYYY-MM gaps between earliest and latest dates', () => {
    expect(findMissingPayslipMonths(['2026-01-31', '2026-04-30', '2026-02-28'])).toEqual(['2026-03']);
  });

  it('returns empty when fewer than two months or no gaps exist', () => {
    expect(findMissingPayslipMonths(['2026-01-31'])).toEqual([]);
    expect(findMissingPayslipMonths(['2026-01-31', '2026-02-28'])).toEqual([]);
  });
});
