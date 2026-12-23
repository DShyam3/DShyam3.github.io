import { describe, expect, it } from 'vitest';
import {
  findEmploymentGaps, jobPackage, linkRolesToPay, monthRangesOverlap, parseResumeMonth, summarizeEmployment, type EmploymentRecord,
} from './employment-history';
import type { Payslip, PayslipLine } from './payslip';

let seq = 0;
const slip = (employer: string | undefined, payDate: string, gross: number, over: Partial<Payslip> = {}): Payslip => ({
  id: `p${seq += 1}`,
  payDate,
  employer,
  gross,
  incomeTax: 0,
  nationalInsurance: 0,
  pensionEmployee: 0,
  pensionEmployer: 0,
  studentLoan: 0,
  otherDeductions: 0,
  net: gross,
  ...over,
});

const AS_OF = '2026-10-15';

const acmeLines = (base: number, extra: PayslipLine[] = []): PayslipLine[] => [
  { label: 'Base pay', kind: 'payment', amount: base },
  { label: 'Pension', kind: 'benefit', amount: 100 },
  ...extra,
];
const gym: PayslipLine = { label: 'Gym', kind: 'benefit', amount: 20 };

const acme = (): Payslip[] => [
  slip('Acme Robotics', '2025-11-28', 1730.77, { lines: acmeLines(1730.77, [gym]), pensionEmployee: 69.23 }),
  slip('Acme Robotics', '2025-12-31', 2500, { lines: acmeLines(2500, [gym]), pensionEmployee: 100 }),
  slip('Acme Robotics', '2026-01-30', 2500, { lines: acmeLines(2500, [gym, { label: 'Gym arrears', kind: 'benefit', amount: 60 }]), pensionEmployee: 100 }),
  slip('Acme Robotics', '2026-02-27', 2500, { lines: acmeLines(2500), pensionEmployee: 100 }),
  slip('Acme Robotics', '2026-06-30', 1730.77, { lines: acmeLines(1730.77), pensionEmployee: 69.23 }),
];

const northwind = (): Payslip[] => [
  slip('Northwind Marine', '2026-06-30', 1292.31),
  slip('Northwind Marine', '2026-07-31', 4000),
  slip('Northwind Marine', '2026-08-31', 4000, { pensionEmployee: 200, pensionEmployer: 415 }),
  slip('Northwind Marine', '2026-09-30', 4000, { pensionEmployee: 200, pensionEmployer: 415 }),
];

const contoso = (): Payslip[] => [
  slip('Contoso Labs', '2022-07-29', 1384.62),
  slip('Contoso Labs', '2022-08-31', 1500),
  slip('Contoso Labs', '2022-09-30', 1900),
  slip('Contoso Labs', '2022-10-31', 1500),
  slip('Contoso Labs', '2023-08-31', 1500),
];

const only = (slips: Payslip[], asOf = AS_OF): EmploymentRecord => {
  const out = summarizeEmployment(slips, asOf);
  expect(out).toHaveLength(1);
  return out[0];
};

describe('summarizeEmployment basics', () => {
  it('returns nothing for no payslips', () => {
    expect(summarizeEmployment([], AS_OF)).toEqual([]);
  });

  it('leaves salary, start and end null for a single payslip', () => {
    const r = only([slip('Acme Robotics', '2026-08-31', 2500)]);
    expect(r.payslipCount).toBe(1);
    expect(r.monthlySalary).toBeNull();
    expect(r.annualSalary).toBeNull();
    expect(r.annualPackage).toBeNull();
    expect(r.startDate).toBeNull();
    expect(r.endDate).toBeNull();
  });

  it('names a blank employer Unattributed', () => {
    expect(only([slip('  ', '2026-08-31', 100)]).employer).toBe('Unattributed');
    expect(only([slip(undefined, '2026-08-31', 100)]).employer).toBe('Unattributed');
  });

  it('merges spelling variants and keeps the newest spelling', () => {
    const r = only([
      slip('Acme Robotics', '2026-07-31', 2500),
      slip(' acme robotics ', '2026-08-31', 2500),
    ]);
    expect(r.employer).toBe('acme robotics');
    expect(r.payslipCount).toBe(2);
    expect(r.monthlySalary).toBe(2500);
  });

  it('counts a gross-0 payslip but ignores it for salary and dates', () => {
    const r = only([
      slip('Acme Robotics', '2026-06-30', 0),
      slip('Acme Robotics', '2026-07-31', 2500),
      slip('Acme Robotics', '2026-08-31', 2500),
    ]);
    expect(r.payslipCount).toBe(3);
    expect(r.totals.count).toBe(3);
    expect(r.firstPayDate).toBe('2026-06-30');
    expect(r.monthlySalary).toBe(2500);
    expect(r.startDate).toBeNull();
  });

  it('breaks a salary-mode tie towards the most recent payslip', () => {
    const r = only([
      slip('Acme Robotics', '2026-05-31', 2000),
      slip('Acme Robotics', '2026-06-30', 2000),
      slip('Acme Robotics', '2026-07-31', 2600),
      slip('Acme Robotics', '2026-08-31', 2600),
    ]);
    expect(r.monthlySalary).toBe(2600);
  });

  it('needs two payslips sharing a base pay before naming a salary', () => {
    const r = only([slip('Acme Robotics', '2026-07-31', 2000), slip('Acme Robotics', '2026-08-31', 2100)]);
    expect(r.monthlySalary).toBeNull();
  });

  it('orders employers newest last pay first', () => {
    const out = summarizeEmployment([...contoso(), ...northwind()], AS_OF);
    expect(out.map(r => r.employer)).toEqual(['Northwind Marine', 'Contoso Labs']);
  });

  it('sums totals in pounds and pence', () => {
    const r = only([slip('Acme Robotics', '2026-07-31', 0.1), slip('Acme Robotics', '2026-08-31', 0.2)]);
    expect(r.totals.gross).toBe(0.3);
    expect(r.totals.count).toBe(2);
  });
});

describe('Acme Robotics (lines, part months at both ends)', () => {
  const r = only(acme(), '2026-09-01');

  it('infers start and end from the part-month payslips', () => {
    expect(r.monthlySalary).toBe(2500);
    expect(r.annualSalary).toBe(30000);
    expect(r.startDate).toBe('2025-11-10');
    expect(r.endDate).toBe('2026-06-19');
    expect(r.isCurrent).toBe(false);
  });

  it('reads the employee pension percent', () => {
    expect(r.pensionEmployeePercent).toBe(4);
    expect(r.pensionEmployerPercent).toBeNull();
    expect(r.pensionEmployerAnnual).toBeNull();
    expect(r.annualPackage).toBe(30000);
  });

  it('groups pay items, folding arrears into a backdated item', () => {
    const items = r.payItems;
    expect(items.find(i => i.label === 'Gym')).toMatchObject({ count: 3, typical: 20, total: 60, kind: 'benefit' });
    expect(items.find(i => i.label === 'Gym (backdated)')).toMatchObject({ count: 1, total: 60 });
    expect(items.some(i => /pension|base/i.test(i.label))).toBe(false);
    expect(items[0].label).toBe('Gym');
  });
});

describe('Northwind Marine (no lines, employer pension)', () => {
  it('infers the start and the pension figures', () => {
    const r = only(northwind());
    expect(r.startDate).toBe('2026-06-22');
    expect(r.endDate).toBeNull();
    expect(r.monthlySalary).toBe(4000);
    expect(r.pensionEmployeePercent).toBe(5);
    expect(r.pensionEmployerPercent).toBe(10.38);
    expect(r.pensionEmployerAnnual).toBe(4980);
    expect(r.annualPackage).toBe(52980);
    expect(r.pensionStartDate).toBe('2026-08-31');
  });

  it('is current within 45 days of asOf and not after', () => {
    expect(only(northwind(), '2026-10-15').isCurrent).toBe(true);
    expect(only(northwind(), '2026-11-14').isCurrent).toBe(true);
    expect(only(northwind(), '2026-11-15').isCurrent).toBe(false);
    expect(only(northwind(), '2027-01-31').isCurrent).toBe(false);
  });
});

describe('Contoso Labs (extras, older job)', () => {
  const r = only(contoso());

  it('infers the start from 20 working days', () => {
    expect(r.monthlySalary).toBe(1500);
    expect(r.startDate).toBe('2022-07-04');
  });

  it('flags the month paid above salary as an extra', () => {
    expect(r.extras).toEqual([{ payDate: '2022-09-30', amount: 400 }]);
  });

  it('does not treat a pound of drift as an extra', () => {
    const near = only([
      slip('Contoso Labs', '2022-08-31', 1500),
      slip('Contoso Labs', '2022-09-30', 1501),
      slip('Contoso Labs', '2022-10-31', 1500),
    ]);
    expect(near.extras).toEqual([]);
  });
});

describe('proration fallbacks', () => {
  it('uses calendar days when working days do not fit', () => {
    // 10 of 30 calendar days of a 3000 month at annual/365 is not a whole working-day count.
    const base = Math.round((36000 / 365) * 10 * 100) / 100;
    const r = only([
      slip('Acme Robotics', '2026-04-30', base),
      slip('Acme Robotics', '2026-05-29', 3000),
      slip('Acme Robotics', '2026-06-30', 3000),
    ]);
    expect(r.startDate).toBe('2026-04-21');
  });

  it('leaves the start null when a part payment is not a clean proration', () => {
    const r = only([
      slip('Acme Robotics', '2026-06-30', 1111.11),
      slip('Acme Robotics', '2026-07-31', 2500),
      slip('Acme Robotics', '2026-08-31', 2500),
    ]);
    expect(r.startDate).toBeNull();
  });

  it('ignores a negative base on the first payslip', () => {
    const r = only([
      slip('Acme Robotics', '2026-06-30', -50),
      slip('Acme Robotics', '2026-07-31', 2500),
      slip('Acme Robotics', '2026-08-31', 2500),
    ]);
    expect(r.startDate).toBeNull();
    expect(r.monthlySalary).toBe(2500);
  });

  it('excludes a payslip with payments but no base line from the salary mode', () => {
    const bonus: PayslipLine[] = [{ label: 'Bonus', kind: 'payment', amount: 900 }];
    const r = only([
      slip('Acme Robotics', '2026-06-30', 900, { lines: bonus }),
      slip('Acme Robotics', '2026-07-31', 2500),
      slip('Acme Robotics', '2026-08-31', 2500),
    ]);
    expect(r.monthlySalary).toBe(2500);
    expect(r.extras).toEqual([]);
    expect(r.payItems).toEqual([{ label: 'Bonus', kind: 'payment', count: 1, total: 900, typical: 900 }]);
  });

  it('uses the tax-year boundary-free calendar month of the pay date', () => {
    // 5 April and 6 April pay dates land in the month their date says.
    const r = only([
      slip('Acme Robotics', '2026-04-06', 2500),
      slip('Acme Robotics', '2026-05-06', 2500),
    ]);
    expect(r.firstPayDate).toBe('2026-04-06');
  });
});

describe('findEmploymentGaps', () => {
  const records = (slips: Payslip[]) => summarizeEmployment(slips, AS_OF);

  it('reports the months between two jobs', () => {
    const out = findEmploymentGaps(records([...contoso(), ...acme()]));
    expect(out).toEqual([{ from: '2023-09', to: '2025-10' }]);
  });

  it('reports no gap when the next job starts the month the last ends', () => {
    expect(findEmploymentGaps(records([...acme(), ...northwind()]))).toEqual([]);
  });

  it('does not count overlapping jobs as gaps', () => {
    const long = [slip('Long Co', '2020-01-31', 1000), slip('Long Co', '2024-01-31', 1000)];
    const mid = [slip('Mid Co', '2021-05-31', 1000), slip('Mid Co', '2021-06-30', 1000)];
    const late = [slip('Late Co', '2021-08-31', 1000), slip('Late Co', '2021-09-30', 1000)];
    expect(findEmploymentGaps(records([...long, ...mid, ...late]))).toEqual([]);
  });

  it('crosses a year boundary', () => {
    const a = [slip('Acme Robotics', '2024-11-30', 1000)];
    const b = [slip('Northwind Marine', '2025-02-28', 1000)];
    expect(findEmploymentGaps(records([...a, ...b]))).toEqual([{ from: '2024-12', to: '2025-01' }]);
  });

  it('is empty for no records or one', () => {
    expect(findEmploymentGaps([])).toEqual([]);
    expect(findEmploymentGaps(records(acme()))).toEqual([]);
  });
});

describe('parseResumeMonth', () => {
  it('reads month names, short names and ISO dates', () => {
    expect(parseResumeMonth('September 2024')).toBe('2024-09');
    expect(parseResumeMonth('Sep 2024')).toBe('2024-09');
    expect(parseResumeMonth('sept 2024')).toBe('2024-09');
    expect(parseResumeMonth('2024-09')).toBe('2024-09');
    expect(parseResumeMonth('2024-09-15')).toBe('2024-09');
  });

  it('reads present markers', () => {
    expect(parseResumeMonth('Present')).toBe('present');
    expect(parseResumeMonth('present')).toBe('present');
    expect(parseResumeMonth(' Current ')).toBe('present');
  });

  it('returns null for blank or unparseable text', () => {
    expect(parseResumeMonth(undefined)).toBeNull();
    expect(parseResumeMonth('   ')).toBeNull();
    expect(parseResumeMonth('Smarch 2024')).toBeNull();
    expect(parseResumeMonth('2024-13')).toBeNull();
    expect(parseResumeMonth('sometime')).toBeNull();
  });
});

describe('monthRangesOverlap', () => {
  it('is inclusive at both ends', () => {
    expect(monthRangesOverlap({ from: '2024-01', to: '2024-06' }, { from: '2024-06', to: '2024-09' }, '2026-10')).toBe(true);
    expect(monthRangesOverlap({ from: '2024-01', to: '2024-06' }, { from: '2024-07', to: '2024-09' }, '2026-10')).toBe(false);
  });

  it('treats present as the as-of month', () => {
    expect(monthRangesOverlap({ from: '2026-09', to: '2026-10' }, { from: '2025-01', to: 'present' }, '2026-10')).toBe(true);
    expect(monthRangesOverlap({ from: '2026-11', to: '2026-12' }, { from: '2025-01', to: 'present' }, '2026-10')).toBe(false);
  });
});

const series = (months: string[], bases: number[], over: Partial<Payslip> = {}): Payslip[] =>
  months.map((m, i) => slip('Fable Dynamics', `${m}-28`, bases[i], over));

const raiseSlips = (): Payslip[] =>
  series(
    ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09'],
    [3000, 3000, 3000, 3000, 3300, 3300, 3300],
  );

describe('payHistory and payChanges', () => {
  it('splits a persisting raise into two runs with one change', () => {
    const r = only(raiseSlips());
    expect(r.payHistory).toEqual([
      { from: '2026-03', to: '2026-06', monthlyBase: 3000, payslips: 4 },
      { from: '2026-07', to: '2026-09', monthlyBase: 3300, payslips: 3 },
    ]);
    expect(r.payChanges).toEqual([{ month: '2026-07', from: 3000, to: 3300, changePercent: 10, tentative: false }]);
  });

  it('merges a one-off bonus month back into the run', () => {
    const r = only(series(['2026-05', '2026-06', '2026-07', '2026-08'], [3000, 3000, 3600, 3000]));
    expect(r.payHistory).toEqual([{ from: '2026-05', to: '2026-08', monthlyBase: 3000, payslips: 4 }]);
    expect(r.payChanges).toEqual([]);
  });

  it('marks a raise seen only on the latest payslip as tentative', () => {
    const r = only(series(['2026-05', '2026-06', '2026-07', '2026-08', '2026-09'], [3000, 3000, 3000, 3000, 3300]));
    expect(r.payChanges).toEqual([{ month: '2026-09', from: 3000, to: 3300, changePercent: 10, tentative: true }]);
  });

  it('excludes inferred part-month first and last payslips', () => {
    const r = only(acme(), '2026-09-01');
    expect(r.payHistory).toEqual([{ from: '2025-12', to: '2026-02', monthlyBase: 2500, payslips: 3 }]);
    expect(r.payChanges).toEqual([]);
  });

  it('is empty without payslips that have a base, and ignores a drift under a pound', () => {
    expect(only([slip('Fable Dynamics', '2026-08-28', 0)]).payHistory).toEqual([]);
    const r = only(series(['2026-06', '2026-07', '2026-08'], [3000, 3000.5, 3000]));
    expect(r.payHistory).toHaveLength(1);
  });

  it('reports a drop as a negative change', () => {
    const r = only(series(['2026-05', '2026-06', '2026-07', '2026-08'], [3000, 3000, 2700, 2700]));
    expect(r.payChanges[0].changePercent).toBe(-10);
  });
});

describe('inference regressions', () => {
  it('does not read a pay rise as a part-month start', () => {
    // October 2026 has 22 weekdays; 3000 is 20/22 of 3300, a clean proration by coincidence of a 10% rise.
    const r = only(series(['2026-10', '2026-11', '2026-12', '2027-01'], [3000, 3300, 3300, 3300]), '2027-01-30');
    expect(r.startDate).toBeNull();
  });

  it('does not end a current job on unpaid days in the latest payslip', () => {
    const weekdays = 22; // October 2026
    const unpaid = Math.round(((39600 / 260) * (weekdays - 2)) * 100) / 100;
    const r = only(series(['2026-08', '2026-09', '2026-10'], [3300, 3300, unpaid]), '2026-10-31');
    expect(r.endDate).toBeNull();
    expect(r.isCurrent).toBe(true);
    expect(r.monthlySalary).toBe(3300);
    expect(r.payHistory).toEqual([{ from: '2026-08', to: '2026-09', monthlyBase: 3300, payslips: 2 }]);
    expect(r.payChanges).toEqual([]);
    expect(linkRolesToPay(r, [{ id: 'a', title: 'Engineer', from: '2026-01', to: 'present' }], '2026-10').prompts).toEqual([]);
  });

  it('ends a leaver when the next employer is already paying', () => {
    const old = [
      slip('Acme Robotics', '2026-01-30', 2500), slip('Acme Robotics', '2026-02-27', 2500),
      slip('Acme Robotics', '2026-03-31', 2500), slip('Acme Robotics', '2026-04-30', 1730.77),
    ];
    const out = summarizeEmployment([...old, slip('Northwind Marine', '2026-05-29', 4000)], '2026-05-31');
    const a = out.find(r => r.employer === 'Acme Robotics');
    expect(a?.endDate).not.toBeNull();
    expect(a?.isCurrent).toBe(false);
    expect(out.find(r => r.employer === 'Northwind Marine')?.isCurrent).toBe(true);
  });

  it('reports the salary now, not the most common historic one', () => {
    const r = only(series(['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08'], [3000, 3000, 3000, 3300, 3300, 3400]), '2026-08-31');
    expect(r.monthlySalary).toBe(3300);
    expect(r.annualSalary).toBe(39600);
  });

  it('flags no extras for a persisting raise without lines', () => {
    expect(only(raiseSlips(), '2026-09-30').extras).toEqual([]);
  });

  it('counts a pay date up to 31 days ahead as current', () => {
    const r = only(series(['2026-10', '2026-11'], [3000, 3000]).map((p, i) => (i === 1 ? { ...p, payDate: '2026-12-24' } : p)), '2026-12-20');
    expect(r.isCurrent).toBe(true);
    expect(only([slip('X', '2027-02-01', 100)], '2026-12-20').isCurrent).toBe(false);
  });
});

describe('linkRolesToPay', () => {
  const eng = { id: 'a', title: 'Engineer', from: '2025-01', to: '2026-02' };
  const senior = { id: 'b', title: 'Senior Engineer', from: '2026-03', to: 'present' as const };
  const rec = (bases: number[]): EmploymentRecord =>
    only(series(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05'].slice(0, bases.length), bases), '2026-06-10');
  const raised = (): EmploymentRecord => rec([3000, 3000, 3000, 3000, 3000, 3000, 3300, 3300, 3300]);

  it('gives each role its run and raises no prompt when a role starts with the raise', () => {
    const out = linkRolesToPay(raised(), [eng, senior], '2026-06');
    expect(out.linked.map(l => l.role.id)).toEqual(['b', 'a']);
    expect(out.linked[0].pay).toEqual([{ from: '2026-03', to: '2026-05', monthlyBase: 3300 }]);
    expect(out.linked[1].pay).toEqual([{ from: '2025-09', to: '2026-02', monthlyBase: 3000 }]);
    expect(out.unlinkedPay).toEqual([]);
    const both = linkRolesToPay(raised(), [{ ...eng, from: '2025-01', to: 'present' as const }], '2026-06');
    expect(both.linked[0].pay.map(p => p.from)).toEqual(['2026-03', '2025-09']);
    expect(out.prompts).toEqual([]);
  });

  it('prompts when a raise has no role near it', () => {
    const out = linkRolesToPay(raised(), [eng], '2026-06');
    expect(out.prompts).toEqual([
      { kind: 'pay-change-without-role', month: '2026-03', from: 3000, to: 3300, changePercent: 10, tentative: false },
    ]);
    expect(out.unlinkedPay).toEqual([{ from: '2026-03', to: '2026-05', monthlyBase: 3300 }]);
  });

  it('accepts a role starting within a month of the change', () => {
    const near = { ...senior, from: '2026-04' };
    expect(linkRolesToPay(raised(), [eng, near], '2026-06').prompts).toEqual([]);
  });

  it('prompts no-role when there are no roles', () => {
    const out = linkRolesToPay(rec([3000, 3000, 3000]), [], '2026-06');
    expect(out.prompts).toEqual([{ kind: 'no-role' }]);
    expect(out.linked).toEqual([]);
    expect(out.unlinkedPay).toHaveLength(1);
  });

  it('does not prompt for a small cost-of-living rise', () => {
    const out = linkRolesToPay(rec([3000, 3000, 3000, 3000, 3000, 3000, 3045, 3045, 3045]), [eng], '2026-06');
    expect(out.prompts).toEqual([]);
  });

  it('gives a run starting before every role to the earliest role when it overlaps', () => {
    const late = { id: 'c', title: 'Analyst', from: '2025-11', to: 'present' as const };
    const out = linkRolesToPay(rec([3000, 3000, 3000, 3000]), [late], '2026-06');
    expect(out.linked[0].pay).toHaveLength(1);
    expect(out.unlinkedPay).toEqual([]);
  });

  it('puts a run wholly before every role in unlinkedPay', () => {
    const later = { id: 'c', title: 'Analyst', from: '2026-04', to: 'present' as const };
    const out = linkRolesToPay(rec([3000, 3000, 3000]), [later], '2026-06');
    expect(out.linked[0].pay).toEqual([]);
    expect(out.unlinkedPay).toHaveLength(1);
  });

  it('orders prompts no-role first, then changes newest first', () => {
    const r = only(series(
      ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'],
      [3000, 3000, 3300, 3300, 3600, 3600],
    ), '2026-07-10');
    const out = linkRolesToPay(r, [], '2026-07');
    expect(out.prompts.map(p => (p.kind === 'no-role' ? 'no-role' : p.month))).toEqual(['no-role', '2026-05', '2026-03']);
  });
});

describe('jobPackage', () => {
  const pkg = (): EmploymentRecord =>
    only(series(['2026-06', '2026-07', '2026-08'], [4166.67, 4166.67, 4166.67], { pensionEmployee: 208.33, pensionEmployer: 450 }));

  it('takes the sacrificed amount out of the employer figure', () => {
    // 450 - 208.33 = 241.67 (5.8% of 4,166.67); total is 50,000.04 + 2,900.04 + 1,800.
    expect(jobPackage(pkg(), { salarySacrifice: true, benefitsAnnual: 1800 })).toEqual({
      salary: 50000.04,
      employerPensionMonthly: 241.67,
      employerPensionPercent: 5.8,
      employerPensionAnnual: 2900.04,
      sacrificedMonthly: 208.33,
      benefitsAnnual: 1800,
      total: 54700.08,
    });
  });

  it('uses the printed employer figure without salary sacrifice', () => {
    const j = jobPackage(pkg(), { salarySacrifice: false });
    expect(j).toMatchObject({ employerPensionMonthly: 450, employerPensionAnnual: 5400, sacrificedMonthly: null, benefitsAnnual: 0 });
  });

  it('does not subtract when the employer figure is below the employee one', () => {
    const r = only(series(['2026-06', '2026-07'], [4000, 4000], { pensionEmployee: 300, pensionEmployer: 200 }));
    expect(jobPackage(r, { salarySacrifice: true })).toMatchObject({ employerPensionMonthly: 200, sacrificedMonthly: null });
  });

  it('has no employer pension when none was printed', () => {
    const r = only(series(['2026-06', '2026-07'], [4000, 4000]));
    expect(jobPackage(r, { salarySacrifice: true })).toMatchObject({
      employerPensionMonthly: null, employerPensionPercent: null, employerPensionAnnual: 0, total: 48000,
    });
  });

  it('is null when no salary is established', () => {
    expect(jobPackage(only([slip('Fable Dynamics', '2026-08-28', 3000)]), { salarySacrifice: false })).toBeNull();
  });
});
