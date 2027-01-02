import { describe, expect, it } from 'vitest';
import { UK_STANDARD_TAX_INPUT, calculateUkTax, type UkTaxInput } from '@/lib/finance/uk-tax-calculator';
import {
  applyChange,
  availableChanges,
  changeAfterEdit,
  changeDelta,
  KEPT_PARTS,
  keptBands,
  keptChanges,
  payAxisMax,
  payPoints,
  penceOfPound,
  poundSplit,
  raiseOf,
  sliceRows,
  watchNotes,
  whereItGoes,
} from './calculator-model';

const at = (income: number, over: Partial<UkTaxInput> = {}): UkTaxInput => ({ ...UK_STANDARD_TAX_INPUT, income, ...over });
const plain = { pensionShare: 0, pensionContribution: 0 };

describe('penceOfPound', () => {
  it('always adds to 100p, rounding onto yours', () => {
    for (const [lost, pension] of [[0.285, 0.0449], [0.4, 0.05], [1.2, 0.3], [0.3333, 0.3333], [-0.1, 0], [NaN, NaN]]) {
      const p = penceOfPound(lost, pension);
      expect(p.yours + p.pension + p.lost).toBe(100);
      expect(p.yours).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('poundSplit', () => {
  it('splits tax, NI and loan into the lost pence', () => {
    const s = poundSplit(at(30_000, { ...plain, undergradPlan: 'plan2' }));
    expect(s.tax + s.ni + s.loan).toBe(s.lost);
    expect(s.tax).toBe(20);
    expect(s.loan).toBe(9);
    expect(s.yours + s.pension + s.lost).toBe(100);
  });
  it('is all yours at salary 0', () => {
    expect(poundSplit(at(0, plain))).toMatchObject({ yours: 100, lost: 0, pension: 0 });
  });
});

describe('sliceRows', () => {
  const rows = sliceRows(at(55_000, { undergradPlan: 'plan2' }));
  it('covers the salary in contiguous runs, each £1 split into 100p', () => {
    expect(rows[0].from).toBe(0);
    expect(rows[rows.length - 1].to).toBe(55_000);
    rows.forEach((r, i) => {
      if (i > 0) expect(r.from).toBe(rows[i - 1].to);
      expect(r.yours + r.tax + r.ni + r.loan + r.pension).toBe(100);
    });
    expect(rows.reduce((n, r) => n + r.amount, 0)).toBeCloseTo(55_000, 6);
  });
  it('keeps less of each £1 as the runs climb past the higher-rate line', () => {
    expect(rows[0]).toMatchObject({ tax: 0, ni: 0, loan: 0 });
    expect(rows[rows.length - 1].tax).toBeGreaterThan(rows[1].tax);
  });
  it('is empty without a salary', () => {
    expect(sliceRows(at(0))).toEqual([]);
  });
  it('uses whole-pound edges, so the runs add up to the salary exactly', () => {
    for (const salary of [55_000, 130_000, 41_234.56]) {
      const r = sliceRows(at(salary, { undergradPlan: 'plan2' }));
      expect(r.reduce((n, x) => n + x.amount, 0)).toBe(Math.round(salary));
      expect(r.every(x => Number.isInteger(x.from) && Number.isInteger(x.to))).toBe(true);
    }
    expect(sliceRows(at(Number.NaN))).toEqual([]);
  });
});

describe('whereItGoes', () => {
  it('shows per month or per year and drops empty rows', () => {
    const input = at(60_000, plain);
    const b = calculateUkTax(input);
    const year = whereItGoes(b, 60_000, 'year');
    const month = whereItGoes(b, 60_000, 'month');
    expect(year.map(r => r.key)).toEqual(['takeHome', 'tax', 'ni']);
    expect(month[0].value).toBeCloseTo(year[0].value / 12);
    expect(year[0].share).toBeCloseTo(b.takeHome / 60_000);
  });
  it('is all zero shares at salary 0', () => {
    expect(whereItGoes(calculateUkTax(at(0)), 0, 'year').every(r => r.share === 0)).toBe(true);
  });
});

describe('raiseOf', () => {
  it('keeps, pensions and loses; relief only under relief at source', () => {
    const ras = raiseOf(at(60_000, { pensionShare: 0.05, pensionBasis: 'salary' }));
    expect(ras.relief).toBeGreaterThan(0);
    expect(ras.kept).toBeGreaterThan(0);
    expect(ras.tax).toBeGreaterThan(0);
    const net = raiseOf(at(60_000, { pensionShare: 0.05, pensionBasis: 'salary', pensionMethod: 'net-pay' }));
    expect(net.relief).toBe(0);
  });
  it('keeps less than 40% in the allowance taper', () => {
    expect(raiseOf(at(110_000, plain)).kept).toBeLessThan(400);
  });
});

describe('changes', () => {
  it('offers only what is not already so', () => {
    expect(availableChanges(at(50_000))).toEqual(['pension10', 'sacrifice']);
    const full = at(50_000, { pensionShare: 0.1, pensionMethod: 'salary-sacrifice', undergradPlan: 'plan2' });
    expect(availableChanges(full)).toEqual(['noLoan']);
    expect(availableChanges(at(50_000, { kind: 'self-employed' }))).toEqual(['pension10']);
  });
  it('applies and measures a change a month', () => {
    const input = at(50_000, { undergradPlan: 'plan2' });
    expect(applyChange(input, null)).toBe(input);
    expect(applyChange(input, 'noLoan').undergradPlan).toBe('none');
    expect(changeDelta(input, 'noLoan')).toBeGreaterThan(0);
    expect(changeDelta(input, 'pension10')).toBeLessThan(0);
    expect(changeDelta(input, 'sacrifice')).toBeGreaterThan(0);
  });
});

describe('watchNotes', () => {
  it('names the pension that restores the allowance, saying when relief at source applies', () => {
    expect(watchNotes(at(110_000, plain))).toEqual([expect.objectContaining({ kind: 'taper', extraPension: 10_000, ras: true })]);
    expect(watchNotes(at(110_000, { ...plain, pensionMethod: 'salary-sacrifice' }))[0]).toMatchObject({ ras: false });
  });
  it('warns of the allowance taper within £10,000 of salary, measured in salary', () => {
    expect(watchNotes(at(95_000, plain))).toEqual([{ kind: 'taper-ahead', away: expect.closeTo(5_000, 2) }]);
    // A 10% salary sacrifice: income after pension is 94,500, so 100,000 needs 111,111 of salary.
    const sacrifice = { pensionShare: 0.1, pensionBasis: 'salary', pensionMethod: 'salary-sacrifice' } as const;
    expect(watchNotes(at(105_000, sacrifice))).toEqual([{ kind: 'taper-ahead', away: expect.closeTo(6_111.11, 1) }]);
    expect(watchNotes(at(85_000, plain))).toEqual([]);
  });
  it('says how much the child benefit charge takes, whether it takes it all, and what clears it', () => {
    const [half] = watchNotes(at(70_000, { ...plain, children: 1 }));
    expect(half).toMatchObject({ kind: 'clawback', full: false, extraPension: 9_801 });
    if (half.kind !== 'clawback') throw new Error('expected a clawback note');
    expect(half.charge).toBeCloseTo(half.childBenefit / 2, 0);
    expect(watchNotes(at(85_000, { ...plain, children: 1 }))[0]).toMatchObject({ kind: 'clawback', full: true });
  });
  it('warns of the charge ahead from where it is first taken, £60,200, only with children', () => {
    expect(watchNotes(at(55_000, { ...plain, children: 2 }))).toEqual([{ kind: 'clawback-ahead', away: expect.closeTo(5_200, 2) }]);
    expect(watchNotes(at(60_100, { ...plain, children: 1 }))).toEqual([{ kind: 'clawback-ahead', away: expect.closeTo(100, 2) }]);
    expect(watchNotes(at(55_000, plain))).toEqual([]);
  });
  it('flags a marriage allowance cliff just ahead, and nothing otherwise', () => {
    expect(watchNotes(at(48_000, { ...plain, marriageAllowance: true })).map(w => w.kind)).toEqual(['cliff']);
    expect(watchNotes(at(30_000, plain))).toEqual([]);
  });
});

describe('keptBands', () => {
  const tiles = (bands: ReturnType<typeof keptBands>, max: number) => {
    expect(bands[0]!.from).toBe(0);
    expect(bands[bands.length - 1]!.to).toBe(max);
    bands.forEach((b, i) => {
      if (i > 0) expect(b.from).toBe(bands[i - 1]!.to);
      expect(b.to - b.from).toBeGreaterThanOrEqual(250);
      // Kept plus the parts is every penny of the next £1.
      expect(b.pence + KEPT_PARTS.reduce((n, k) => n + b.parts[k], 0)).toBe(100);
      if (i > 0) expect([b.pence, b.parts]).not.toEqual([bands[i - 1]!.pence, bands[i - 1]!.parts]);
    });
  };

  it('reads the standard rUK bands', () => {
    const bands = keptBands(at(60_000, plain), 160_000);
    tiles(bands, 160_000);
    expect(bands.map(b => [b.to, b.pence])).toEqual([[12_570, 100], [50_270, 72], [100_000, 58], [125_140, 38], [160_000, 53]]);
  });
  it('keeps more for a stretch after the higher-rate edge with a net-pay pension', () => {
    const bands = keptBands(at(60_000, { pensionShare: 0.05, pensionBasis: 'salary', pensionMethod: 'net-pay' }), 160_000);
    tiles(bands, 160_000);
    const after = bands.find(b => Math.abs(b.from - 50_270) <= 50);
    // Take-home only: 21p lost and 5p to the pension leaves 74p.
    expect(Math.abs(after!.pence - 74)).toBeLessThanOrEqual(1);
    expect(after!.parts.pension).toBe(5);
  });
  it('tiles for Scotland, the self-employed and a loan with children', () => {
    for (const over of [{ region: 'scotland' as const }, { kind: 'self-employed' as const }, { ...plain, undergradPlan: 'plan1' as const, children: 3 }]) {
      tiles(keptBands(at(45_000, over), 165_000), 165_000);
    }
  });
});

describe('kept parts and changes', () => {
  it('splits each standard band into tax and NI', () => {
    const bands = keptBands(at(60_000, plain), 160_000);
    expect(bands.map(b => [b.from, b.parts.tax, b.parts.ni, b.tapering])).toEqual([
      [0, 0, 0, false],
      [12_570, 20, 8, false],
      [50_270, 40, 2, false],
      [100_000, 60, 2, true],
      [125_140, 45, 2, false],
    ]);
  });

  it('names what moves at each step, the taper included', () => {
    const changes = keptChanges(keptBands(at(60_000, plain), 160_000));
    expect(changes.map(ch => [ch.at, ch.taper, ch.taxBand])).toEqual([
      [12_570, null, 'basic'],
      [50_270, null, 'higher'],
      [100_000, 'starts', 'higher'],
      [125_140, 'ends', 'additional'],
    ]);
    expect(changes[0].parts).toEqual([{ part: 'tax', from: 0, to: 20 }, { part: 'ni', from: 0, to: 8 }]);
    expect(changes[1].parts).toEqual([{ part: 'tax', from: 20, to: 40 }, { part: 'ni', from: 8, to: 2 }]);
  });

  it('shows the student loan starting at its threshold', () => {
    const ch = keptChanges(keptBands(at(40_000, { ...plain, undergradPlan: 'plan2' }), 160_000)).find(c => c.at === 29_385);
    expect(ch?.parts).toEqual([{ part: 'loan', from: 0, to: 9 }]);
  });

  it('shows the child benefit charge starting at £60,000 and ending at £80,000', () => {
    const changes = keptChanges(keptBands(at(70_000, { ...plain, children: 2 }), 160_000));
    const start = changes.find(c => c.at === 60_000);
    const end = changes.find(c => c.at === 80_000);
    expect(start?.parts.find(p => p.part === 'charge')?.from).toBe(0);
    expect(start?.parts.find(p => p.part === 'charge')?.to).toBeGreaterThan(0);
    expect(end?.parts.find(p => p.part === 'charge')?.to).toBe(0);
  });
});

describe('pension as its own part', () => {
  it('shows a relief-at-source pension starting and stopping at the qualifying limits', () => {
    const changes = keptChanges(keptBands(at(60_000), 160_000));
    const starts = changes.find(c => c.at === 6_240);
    const stops = changes.find(c => c.at === 50_270);
    // 5% of qualifying earnings, 80% of it from pay.
    expect(starts?.parts).toEqual([{ part: 'pension', from: 0, to: 4 }]);
    expect(stops?.parts).toContainEqual({ part: 'pension', from: 4, to: 0 });
  });

  it('agrees with the next-pound sentence', () => {
    const input = at(30_000);
    const band = keptBands(input, 160_000).find(b => b.from <= 30_000 && 30_000 < b.to);
    const split = poundSplit(input);
    expect(band?.pence).toBe(split.yours);
    expect(band?.parts.pension).toBe(split.pension);
  });
});

describe('changeAfterEdit', () => {
  it('drops a change once the figure it set is typed by hand, and keeps it otherwise', () => {
    expect(changeAfterEdit('pension10', { pensionShare: 0.15 })).toBeNull();
    expect(changeAfterEdit('sacrifice', { pensionMethod: 'net-pay' })).toBeNull();
    expect(changeAfterEdit('noLoan', { undergradPlan: 'plan2' })).toBeNull();
    expect(changeAfterEdit('pension10', { children: 2 })).toBe('pension10');
    expect(changeAfterEdit(null, { pensionShare: 0.15 })).toBeNull();
  });
});

describe('payPoints', () => {
  const cases: [string, UkTaxInput][] = [
    ['relief at source', at(42_345)],
    ['net pay', at(42_345, { pensionMethod: 'net-pay' })],
    ['salary sacrifice', at(42_345, { pensionMethod: 'salary-sacrifice' })],
    ['self-employed', at(42_345, { kind: 'self-employed' })],
    ['two student loans', at(42_345, { undergradPlan: 'plan2', postgradLoan: true })],
    ['fixed pension', at(42_345, { pensionShare: 0, pensionContribution: 3_000 })],
    ['no pay', at(0)],
    ['pay over £200k', at(260_000)],
    ['marriage allowance', at(30_000, { marriageAllowance: true })],
    ['children', at(70_000, { children: 2 })],
  ];

  it.each(cases)('adds up to the pay at every point: %s', (_, input) => {
    const { points, max } = payPoints(input);
    for (const p of points) expect(p.takeHome + p.pension + p.loan + p.ni + p.tax).toBeCloseTo(p.pay + p.childBenefit, 2);
    expect(points[0]!.pay).toBe(0);
    expect(points[points.length - 1]!.pay).toBe(max);
    expect(points.find(p => p.pay === input.income)?.takeHome).toBe(calculateUkTax(input).takeHome);
    for (const band of keptBands(input, max)) expect(points.map(p => p.pay)).toContain(band.from);
    expect(points.length).toBeLessThan(100);
  });

  it('draws both sides of a cliff', () => {
    const points = payPoints(at(30_000, { ...plain, marriageAllowance: true })).points;
    const drop = points.findIndex((p, i) => i > 0 && p.takeHome < points[i - 1]!.takeHome);
    expect(points[drop]!.pay - points[drop - 1]!.pay).toBe(1);
  });

  it('ends the axis at £200k, and above the pay when that is higher', () => {
    expect([0, 30_000, 60_000, 200_000, 260_000].map(payAxisMax)).toEqual([200_000, 200_000, 200_000, 200_000, 300_000]);
  });
});
