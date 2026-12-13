import { describe, expect, it } from 'vitest';
import { UK_STANDARD_TAX_INPUT, calculateUkTax, type UkTaxInput } from '@/lib/finance/uk-tax-calculator';
import {
  applyChange,
  availableChanges,
  changeDelta,
  KEPT_PARTS,
  keptChanges,
  keptCurve,
  keptSteps,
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

describe('keptSteps', () => {
  const rows = keptSteps(at(60_000, plain));

  it('reads each step against the engine', () => {
    expect(rows).toHaveLength(14);
    expect(rows[0]).toMatchObject({ from: 20_000, to: 30_000, kept: 7200, pence: 72 });
    expect(rows.find(r => r.from === 100_000)?.pence).toBe(38);
  });
  it('marks exactly the row holding the salary', () => {
    expect(rows.filter(r => r.mine).map(r => r.from)).toEqual([60_000]);
  });
  it('starts at the step with no salary or a NaN one, and marks nothing', () => {
    for (const income of [0, NaN, -5]) {
      const r = keptSteps(at(income, plain));
      expect(r[0].from).toBe(10_000);
      expect(r.some(x => x.mine)).toBe(false);
    }
  });
  it('rejects bad options and caps rows', () => {
    expect(keptSteps(at(60_000), { step: 0 })).toEqual([]);
    expect(keptSteps(at(60_000), { step: NaN })).toEqual([]);
    expect(keptSteps(at(60_000), { rows: -1 })).toEqual([]);
    expect(keptSteps(at(60_000), { rows: 500 })).toHaveLength(40);
    expect(keptSteps(at(60_000), { step: 5000, rows: 3 })).toHaveLength(3);
  });
});

describe('keptCurve', () => {
  const tiles = (c: ReturnType<typeof keptCurve>) => {
    expect(c.bands[0].from).toBe(0);
    expect(c.bands[c.bands.length - 1].to).toBe(c.maxIncome);
    c.bands.forEach((b, i) => {
      if (i > 0) expect(b.from).toBe(c.bands[i - 1].to);
      expect(b.to).toBeGreaterThan(b.from);
      expect(b.to - b.from).toBeGreaterThanOrEqual(250);
      expect(b.pence).toBeGreaterThanOrEqual(0);
      expect(b.pence).toBeLessThanOrEqual(100);
      // Kept plus the parts is every penny of the next £1.
      expect(b.pence + KEPT_PARTS.reduce((n, k) => n + b.parts[k], 0)).toBe(100);
      if (i > 0) expect([b.pence, b.parts]).not.toEqual([c.bands[i - 1].pence, c.bands[i - 1].parts]);
    });
  };

  it('reads the standard rUK bands with the trap in the taper', () => {
    const c = keptCurve(at(60_000, plain));
    tiles(c);
    expect(c.bands.map(b => [b.to, b.pence])).toEqual([[12_570, 100], [50_270, 72], [100_000, 58], [125_140, 38], [c.maxIncome, 53]]);
    expect(c.bands.map(b => b.mark)).toEqual([null, null, null, 'trap', null]);
  });
  it('shows a sweet band after the higher-rate edge with a net-pay pension', () => {
    const c = keptCurve(at(60_000, { pensionShare: 0.05, pensionBasis: 'salary', pensionMethod: 'net-pay' }));
    tiles(c);
    const sweet = c.bands.find(b => b.mark === 'sweet');
    expect(sweet).toBeDefined();
    expect(Math.abs(sweet!.from - 50_270)).toBeLessThanOrEqual(50);
    // Take-home only: 21p lost and 5p to the pension leaves 74p.
    expect(Math.abs(sweet!.pence - 74)).toBeLessThanOrEqual(1);
    expect(sweet!.parts.pension).toBe(5);
    const trap = c.bands.filter(b => b.mark === 'trap');
    expect(trap).toHaveLength(1);
    expect(Math.abs(trap[0].pence - 36)).toBeLessThanOrEqual(1);
    expect(trap[0].from).toBeGreaterThan(100_000);
    expect(trap[0].to).toBeLessThan(135_000);
  });
  it('sizes the curve to the salary, with a floor and a cap', () => {
    expect(keptCurve(at(0, plain)).maxIncome).toBe(160_000);
    expect(keptCurve(at(NaN, plain)).maxIncome).toBe(160_000);
    expect(keptCurve(at(200_000, plain)).maxIncome).toBe(240_000);
    expect(keptCurve(at(2_000_000, plain)).maxIncome).toBe(500_000);
    expect(keptCurve(at(0, plain)).bands.length).toBeGreaterThan(0);
  });
  it('tiles for Scotland and the self-employed', () => {
    for (const over of [{ region: 'scotland' as const }, { kind: 'self-employed' as const }, { region: 'scotland' as const, undergradPlan: 'plan2' as const }]) {
      tiles(keptCurve(at(45_000, over)));
    }
  });
  it('averages at every £2,000 and stays in 0..100', () => {
    const c = keptCurve(at(60_000, plain));
    expect(c.average).toHaveLength(80);
    expect(c.average[0]).toEqual({ income: 2000, pence: 100 });
    expect(c.average[c.average.length - 1].income).toBe(160_000);
    c.average.forEach(a => {
      expect(a.pence).toBeGreaterThanOrEqual(0);
      expect(a.pence).toBeLessThanOrEqual(100);
    });
  });
});

describe('kept parts and changes', () => {
  it('splits each standard band into tax and NI', () => {
    const c = keptCurve(at(60_000, plain));
    expect(c.bands.map(b => [b.from, b.parts.tax, b.parts.ni, b.tapering])).toEqual([
      [0, 0, 0, false],
      [12_570, 20, 8, false],
      [50_270, 40, 2, false],
      [100_000, 60, 2, true],
      [125_140, 45, 2, false],
    ]);
  });

  it('names what moves at each step, the taper included', () => {
    const changes = keptChanges(keptCurve(at(60_000, plain)).bands);
    expect(changes.map(ch => [ch.at, ch.was, ch.pence, ch.taper, ch.taxBand])).toEqual([
      [12_570, 100, 72, null, 'basic'],
      [50_270, 72, 58, null, 'higher'],
      [100_000, 58, 38, 'starts', 'higher'],
      [125_140, 38, 53, 'ends', 'additional'],
    ]);
    expect(changes[0].parts).toEqual([{ part: 'tax', from: 0, to: 20 }, { part: 'ni', from: 0, to: 8 }]);
    expect(changes[1].parts).toEqual([{ part: 'tax', from: 20, to: 40 }, { part: 'ni', from: 8, to: 2 }]);
  });

  it('shows the student loan starting at its threshold', () => {
    const ch = keptChanges(keptCurve(at(40_000, { ...plain, undergradPlan: 'plan2' })).bands).find(c => c.at === 29_385);
    expect(ch?.parts).toEqual([{ part: 'loan', from: 0, to: 9 }]);
    expect(ch?.pence).toBe(63);
  });

  it('shows the child benefit charge starting at £60,000 and ending at £80,000', () => {
    const changes = keptChanges(keptCurve(at(70_000, { ...plain, children: 2 })).bands);
    const start = changes.find(c => c.at === 60_000);
    const end = changes.find(c => c.at === 80_000);
    expect(start?.parts.find(p => p.part === 'charge')?.from).toBe(0);
    expect(start?.parts.find(p => p.part === 'charge')?.to).toBeGreaterThan(0);
    expect(end?.parts.find(p => p.part === 'charge')?.to).toBe(0);
    expect(end?.pence).toBeGreaterThan(start?.pence ?? 100);
  });

  it('splits every £10k step so kept and parts make 100', () => {
    const steps = keptSteps(at(60_000, { ...plain, undergradPlan: 'plan2', children: 1 }));
    steps.forEach(s => expect(s.pence + KEPT_PARTS.reduce((n, k) => n + s.parts[k], 0)).toBe(100));
    expect(steps[0].parts).toMatchObject({ tax: 20, ni: 8, charge: 0 });
  });

  it('keeps every band adding to 100 for Scotland, the self-employed and a loan with children', () => {
    for (const over of [{ region: 'scotland' as const }, { kind: 'self-employed' as const }, { undergradPlan: 'plan1' as const, children: 3 }]) {
      for (const b of keptCurve(at(90_000, { ...plain, ...over })).bands) {
        expect(b.pence + KEPT_PARTS.reduce((n, k) => n + b.parts[k], 0)).toBe(100);
      }
    }
  });
});

describe('pension as its own part', () => {
  it('shows a relief-at-source pension starting and stopping at the qualifying limits', () => {
    const changes = keptChanges(keptCurve(at(60_000)).bands);
    const starts = changes.find(c => c.at === 6_240);
    const stops = changes.find(c => c.at === 50_270);
    // 5% of qualifying earnings, 80% of it from pay.
    expect(starts?.parts).toEqual([{ part: 'pension', from: 0, to: 4 }]);
    expect(starts?.pence).toBe(96);
    expect(stops?.parts).toContainEqual({ part: 'pension', from: 4, to: 0 });
    expect([stops?.was, stops?.pence]).toEqual([68, 78]);
  });

  it('agrees with the next-pound sentence and the raise card', () => {
    const input = at(30_000);
    const band = keptCurve(input).bands.find(b => b.from <= 30_000 && 30_000 < b.to);
    const split = poundSplit(input);
    expect(band?.pence).toBe(split.yours);
    expect(band?.parts.pension).toBe(split.pension);
    const row = keptSteps(input, { step: 1000 }).find(r => r.from === 30_000);
    expect(row?.kept).toBe(Math.round(raiseOf(input, 1000).kept));
  });

  it('averages take-home, as the salary headline does', () => {
    const c = keptCurve(at(30_000));
    const point = c.average.find(p => p.income === 30_000);
    expect(point?.pence).toBe(Math.round((calculateUkTax(at(30_000)).takeHome / 30_000) * 100));
  });
});
