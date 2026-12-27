import { describe, expect, it } from 'vitest';
import {
  calculateDebtDrift,
  clearedYearOf,
  projectDebtBalance,
  rateDeal,
  rateInForce,
  withRateDeal,
  STUDENT_LOAN_WRITE_OFF_YEARS,
} from './debt';

const opts = { grossSalary: 0, repaymentRate: 9, threshold: 27295, currentYear: 2025 };

describe('projectDebtBalance', () => {
  it('opens at the present balance', () => {
    const points = projectDebtBalance({ balance: 1000, interestRate: 0, minPayment: 100 }, opts);
    expect(points[0]).toEqual({ year: 2025, balance: 1000, paid: 0, interest: 0, writtenOff: 0 });
  });

  it('clears an interest-free amortising debt in the expected time', () => {
    const points = projectDebtBalance({ balance: 1000, interestRate: 0, minPayment: 100 }, opts);
    const last = points[points.length - 1];
    expect(last.balance).toBe(0);
    expect(last.paid).toBeCloseTo(1000);
    expect(last.year).toBeCloseTo(2025 + 10 / 12);
  });

  it('accrues interest before applying the payment', () => {
    const points = projectDebtBalance({ balance: 1000, interestRate: 12, minPayment: 100 }, opts);
    const last = points[points.length - 1];
    expect(last.interest).toBeGreaterThan(0);
    expect(last.paid).toBeGreaterThan(1000);
  });

  it('is stable across runs for a given currentYear', () => {
    const debt = { balance: 5000, interestRate: 6, minPayment: 100 };
    expect(projectDebtBalance(debt, opts)).toEqual(projectDebtBalance(debt, opts));
  });

  it('writes off an income-contingent balance at the end of the plan term', () => {
    const points = projectDebtBalance(
      {
        balance: 50000,
        interestRate: 6,
        minPayment: 0,
        repaymentType: 'income_contingent',
        studentLoanPlan: 'plan2',
        startDate: '2000-01-01',
      },
      { ...opts, grossSalary: 30000 },
    );

    const last = points[points.length - 1];
    expect(last.balance).toBe(0);
    expect(last.writtenOff).toBeGreaterThan(0);
    // Plan 2 writes off 30 years after 2000, so five years past currentYear.
    expect(STUDENT_LOAN_WRITE_OFF_YEARS.plan2).toBe(30);
    expect(last.year).toBe(2030);
  });

  it('repays nothing income-contingent below the threshold', () => {
    const points = projectDebtBalance(
      {
        balance: 20000,
        interestRate: 0,
        minPayment: 500,
        repaymentType: 'income_contingent',
        writeOffYears: 5,
        startDate: '2025-01-01',
      },
      { ...opts, grossSalary: 20000 },
    );
    const last = points[points.length - 1];
    expect(last.paid).toBe(0);
    expect(last.writtenOff).toBe(20000);
  });

  it('an explicit writeOffYears overrides the plan default', () => {
    const points = projectDebtBalance(
      {
        balance: 10000,
        interestRate: 5,
        minPayment: 0,
        repaymentType: 'income_contingent',
        studentLoanPlan: 'plan2',
        writeOffYears: 2,
        startDate: '2025-01-01',
      },
      { ...opts, grossSalary: 30000 },
    );
    expect(points[points.length - 1].year).toBe(2027);
  });

  it('stops projecting a balance the payment can never cover', () => {
    const points = projectDebtBalance({ balance: 10000, interestRate: 20, minPayment: 10 }, opts);
    const last = points[points.length - 1];
    expect(last.balance).toBeGreaterThan(10000);
    expect(last.year).toBeCloseTo(2025 + 120 / 12);
    expect(last.writtenOff).toBe(0);
  });

  it('returns only the opening point for a cleared debt', () => {
    expect(projectDebtBalance({ balance: 0, interestRate: 5, minPayment: 100 }, opts)).toHaveLength(1);
  });

  it('includes historical points from startYear to currentYear when includeHistory is true', () => {
    const points = projectDebtBalance(
      {
        balance: 50000,
        originalAmount: 40000,
        interestRate: 7,
        minPayment: 100,
        startDate: '2020-09-01',
      },
      { ...opts, currentYear: 2025, includeHistory: true },
    );
    expect(points[0].year).toBe(2020);
    expect(points[0].balance).toBe(40000);
    expect(points[0].paid).toBe(0);

    const pt2023 = points.find(p => p.year === 2023);
    expect(pt2023).toBeDefined();
    expect(pt2023!.balance).toBeGreaterThan(40000);
    expect(pt2023!.balance).toBeLessThan(50000);

    const pt2025 = points.find(p => p.year === 2025);
    expect(pt2025).toBeDefined();
    expect(pt2025!.balance).toBe(50000);
  });

  // A stored 'YYYY-MM-DD' is a calendar day. `new Date('2000-01-01')` is UTC
  // midnight, which a local getter reads as 31 December 1999 anywhere west of
  // Greenwich. The cases below sit on the year boundary so that reading
  // matters; run them under TZ=America/Los_Angeles to see it.
  describe('reads stored dates as calendar days, whatever the timezone', () => {
    const writeOffYearFor = (startDate: string): number => {
      const points = projectDebtBalance(
        {
          balance: 50000,
          interestRate: 6,
          minPayment: 0,
          repaymentType: 'income_contingent',
          studentLoanPlan: 'plan2',
          startDate,
        },
        { ...opts, grossSalary: 30000 },
      );
      return points[points.length - 1].year;
    };

    it('counts the write-off from the year a loan started, either side of New Year', () => {
      expect(writeOffYearFor('1999-12-31')).toBe(2029);
      expect(writeOffYearFor('2000-01-01')).toBe(2030);
      expect(writeOffYearFor('2000-12-31')).toBe(2030);
      expect(writeOffYearFor('2001-01-01')).toBe(2031);
    });

    it('takes the start year from the first draw when there is no start date', () => {
      const points = projectDebtBalance(
        {
          balance: 50000,
          interestRate: 7,
          minPayment: 100,
          draws: [{ id: 'dw1', date: '2020-01-01', amount: 40000 }],
        },
        { ...opts, includeHistory: true },
      );
      expect(points[0].year).toBe(2020);
    });

    it('opens in the year of the latest observation when no year is passed', () => {
      const open = { grossSalary: 0, repaymentRate: 9, threshold: 27295 };
      const onNewYear = projectDebtBalance(
        {
          balance: 10000,
          interestRate: 0,
          minPayment: 100,
          observations: [
            { id: 'o1', debtId: 'd1', observedOn: '2024-06-01', balance: 12000, source: 'manual' as const },
            { id: 'o2', debtId: 'd1', observedOn: '2025-01-01', balance: 8000, source: 'manual' as const },
          ],
        },
        open,
      );
      expect(onNewYear[0]).toMatchObject({ year: 2025, balance: 8000 });

      // The statement date, not the day it was keyed in, names the year.
      const lagged = projectDebtBalance(
        {
          balance: 10000,
          interestRate: 0,
          minPayment: 100,
          observations: [
            { id: 'o1', debtId: 'd1', observedOn: '2026-03-01', statementDate: '2025-01-01', balance: 8000, source: 'statement' as const },
          ],
        },
        open,
      );
      expect(lagged[0].year).toBe(2025);
    });

    it('files an observation under the year its statement date names', () => {
      const points = projectDebtBalance(
        {
          balance: 50000,
          originalAmount: 40000,
          interestRate: 7,
          minPayment: 100,
          startDate: '2020-09-01',
          observations: [
            { id: 'o1', debtId: 'd1', observedOn: '2024-02-10', statementDate: '2023-01-01', balance: 45123.45, source: 'statement' as const },
          ],
        },
        { ...opts, includeHistory: true },
      );
      expect(points.find(p => p.year === 2023)!.balance).toBe(45123.45);
      expect(points.find(p => p.year === 2022)!.balance).not.toBe(45123.45);
    });
  });
});

describe('a rate that ends', () => {
  const today = '2026-06-10';
  const debt = { interestRate: 0, ratePeriods: [{ effectiveFrom: '2026-07-01', rate: 20 }] };

  it('reads and writes the last day of a deal', () => {
    expect(rateDeal(debt, today)).toEqual({ rate: 0, ends: '2026-06-30', then: 20 });
    expect(withRateDeal({ interestRate: 0 }, { rate: 0, ends: '2026-06-30', then: 20 }, today)).toEqual(debt);
    expect(withRateDeal(debt, rateDeal(debt, today), today)).toEqual(debt);
    expect(withRateDeal(debt, { rate: 0 }, today)).toEqual({ interestRate: 0, ratePeriods: [] });
    expect(rateDeal({ interestRate: 4 }, today)).toEqual({ rate: 4 });
  });

  it('keeps the old rate for the past once the deal has ended', () => {
    const later = '2026-08-01';
    expect(rateDeal(debt, later)).toEqual({ rate: 20 });
    expect(withRateDeal(debt, { rate: 20 }, later)).toEqual(debt);
    expect(withRateDeal(debt, { rate: 18 }, later)).toEqual({ interestRate: 0, ratePeriods: [...debt.ratePeriods, { effectiveFrom: later, rate: 18 }] });
  });

  it('leaves a second change alone', () => {
    const two = { interestRate: 0, ratePeriods: [{ effectiveFrom: '2028-01-01', rate: 25 }, ...debt.ratePeriods] };
    expect(withRateDeal(two, { rate: 0 }, today).ratePeriods).toEqual([{ effectiveFrom: '2028-01-01', rate: 25 }]);
    expect(withRateDeal(two, { rate: 0, ends: '2029-06-30', then: 21 }, today).ratePeriods).toEqual([{ effectiveFrom: '2029-07-01', rate: 21 }]);
  });
});

describe('rateInForce', () => {
  const periods = [
    { effectiveFrom: '2027-01-01', rate: 8 },
    { effectiveFrom: '2025-01-01', rate: 4 },
  ];

  it('falls back when there is no schedule at all', () => {
    expect(rateInForce(undefined, 6, new Date(2025, 5, 1))).toBe(6);
    expect(rateInForce([], 6, new Date(2025, 5, 1))).toBe(6);
  });

  it('picks the latest period that has already begun, unsorted input included', () => {
    expect(rateInForce(periods, 6, new Date(2026, 0, 1))).toBe(4);
    expect(rateInForce(periods, 6, new Date(2028, 0, 1))).toBe(8);
  });

  it('takes effect on the day itself, not the day after', () => {
    // A Date is read at its local day, so build it in local time. (The earlier
    // `new Date('2027-01-01')` is UTC midnight, which is 31 December in any
    // zone west of Greenwich; the expected value is unchanged.)
    expect(rateInForce(periods, 6, new Date(2027, 0, 1))).toBe(8);
    expect(rateInForce(periods, 6, new Date(2027, 0, 1, 23, 59, 59))).toBe(8);
  });

  it('does not apply a period before its day has begun, however late the day before', () => {
    expect(rateInForce(periods, 6, new Date(2026, 11, 31, 23, 59, 59))).toBe(4);
  });

  it('reads a YYYY-MM-DD string as a calendar day', () => {
    expect(rateInForce(periods, 6, '2027-01-01')).toBe(8);
    expect(rateInForce(periods, 6, '2026-12-31')).toBe(4);
    expect(rateInForce(periods, 6, '2024-12-31')).toBe(6);
  });

  it('falls back while every period is still in the future', () => {
    expect(rateInForce(periods, 6, new Date(2024, 0, 1))).toBe(6);
  });

  it('reads a timestamp string at its day, not as an unknown that lets the latest period win', () => {
    // 09:00 UTC is the same calendar day in every zone from UTC-9 to UTC+14
    // (midday would tip over in Auckland's summer). The latest period (8, from
    // 2027) must not apply to a day in 2026.
    expect(rateInForce(periods, 6, '2026-06-01T09:00:00Z')).toBe(4);
    expect(rateInForce(periods, 6, '2026-12-31T09:00:00Z')).toBe(4);
    expect(rateInForce(periods, 6, '2027-01-01T09:00:00Z')).toBe(8);
    expect(rateInForce(periods, 6, '2024-06-01T09:00:00Z')).toBe(6);
  });

  it('falls back when `on` names no real day, rather than letting the latest period win', () => {
    expect(rateInForce(periods, 6, 'not a date')).toBe(6);
    expect(rateInForce(periods, 6, '')).toBe(6);
    expect(rateInForce(periods, 6, new Date(Number.NaN))).toBe(6);
  });

  it('does not roll a day that does not exist into the next month', () => {
    // `new Date('2026-02-30')` is 2 March; the day is unknown, so the fallback stands.
    expect(rateInForce([{ effectiveFrom: '2026-03-01', rate: 9 }], 6, '2026-02-30')).toBe(6);
    expect(rateInForce(periods, 6, '2026-13-01')).toBe(6);
  });

  it('ignores a period with an unparseable date rather than throwing', () => {
    expect(rateInForce([{ effectiveFrom: 'nonsense', rate: 99 }], 6, new Date(2026, 0, 1))).toBe(6);
  });
});

describe('projectDebtBalance with a rate schedule', () => {
  const scheduleOpts = { ...opts, today: new Date(2025, 0, 1) };

  it('leaves a debt without periods exactly as it was', () => {
    const debt = { balance: 10000, interestRate: 5, minPayment: 200 };
    expect(projectDebtBalance({ ...debt, ratePeriods: [] }, scheduleOpts))
      .toEqual(projectDebtBalance(debt, scheduleOpts));
  });

  it('charges more interest once a fix reverts to a higher rate', () => {
    const fixThenRevert = projectDebtBalance(
      {
        balance: 200000,
        interestRate: 3,
        minPayment: 1200,
        ratePeriods: [
          { effectiveFrom: '2025-01-01', rate: 3 },
          { effectiveFrom: '2027-01-01', rate: 8 },
        ],
      },
      scheduleOpts,
    );
    const fixedThroughout = projectDebtBalance(
      { balance: 200000, interestRate: 3, minPayment: 1200 },
      scheduleOpts,
    );
    const after = (points: typeof fixThenRevert) =>
      points.find(p => p.year === 2030)!;
    expect(after(fixThenRevert).interest).toBeGreaterThan(after(fixedThroughout).interest);
    expect(after(fixThenRevert).balance).toBeGreaterThan(after(fixedThroughout).balance);
  });

  it('uses the debt rate for months before any period starts', () => {
    // The schedule opens two years in, so the first two years run at 10%.
    const scheduled = projectDebtBalance(
      {
        balance: 10000,
        interestRate: 10,
        minPayment: 300,
        ratePeriods: [{ effectiveFrom: '2027-01-01', rate: 0 }],
      },
      scheduleOpts,
    );
    const flat = projectDebtBalance(
      { balance: 10000, interestRate: 10, minPayment: 300 },
      scheduleOpts,
    );
    expect(scheduled.find(p => p.year === 2026)!.interest)
      .toBeCloseTo(flat.find(p => p.year === 2026)!.interest, 6);
  });

  it('applies a period that starts on the first day of the projection to its first month', () => {
    // Local midnight on 1 January is still 31 December in UTC east of
    // Greenwich, so an instant comparison would skip month one there.
    const scheduled = projectDebtBalance(
      {
        balance: 10000,
        interestRate: 0,
        minPayment: 100,
        ratePeriods: [{ effectiveFrom: '2025-01-01', rate: 12 }],
      },
      scheduleOpts,
    );
    const flat = projectDebtBalance(
      { balance: 10000, interestRate: 12, minPayment: 100 },
      scheduleOpts,
    );
    expect(scheduled.find(p => p.year === 2026)!.interest)
      .toBeCloseTo(flat.find(p => p.year === 2026)!.interest, 6);
  });

  it('switches rate in the month a period begins, in a summer month too', () => {
    // Month 5 from 1 January is 1 June. In Europe/London that is midnight BST,
    // an hour before midnight UTC on 31 May.
    const withJune = projectDebtBalance(
      {
        balance: 10000,
        interestRate: 0,
        minPayment: 0,
        ratePeriods: [{ effectiveFrom: '2025-06-01', rate: 12 }],
      },
      scheduleOpts,
    );
    // Months 6..12 at 1% a month, none before.
    const year1 = withJune.find(p => p.year === 2026)!;
    expect(year1.interest).toBeCloseTo(10000 * (Math.pow(1.01, 7) - 1), 6);
  });

  it('clamps month-end dates when stepping months so Jan 31 + 1 month stays in February', () => {
    // Rate switches on 1 March. Stepping 1 month from 31 January must land on
    // 28 February (still 0%), not overflow to 3 March (12%).
    const projected = projectDebtBalance(
      {
        balance: 10000,
        interestRate: 0,
        minPayment: 0,
        ratePeriods: [{ effectiveFrom: '2025-03-01', rate: 12 }],
      },
      { ...opts, today: new Date(2025, 0, 31) },
    );
    // Months 0 (Jan 31) and 1 (Feb 28) at 0%; months 2..11 (Mar..Dec) at 1% (10 months).
    const year1 = projected.find(p => p.year === 2026)!;
    expect(year1.interest).toBeCloseTo(10000 * (Math.pow(1.01, 10) - 1), 6);
  });
});

describe('projectDebtBalance for PCP', () => {
  it('settles at the balloon instead of clearing', () => {
    const points = projectDebtBalance(
      { balance: 20000, interestRate: 0, minPayment: 500, repaymentType: 'pcp', finalPayment: 8000 },
      opts,
    );
    const last = points[points.length - 1];
    expect(last.balance).toBe(8000);
    // 12000 of depreciation at 500 a month, and the balloon is not paid.
    expect(last.paid).toBe(12000);
  });

  it('does not count the balloon as paid', () => {
    const withBalloon = projectDebtBalance(
      { balance: 20000, interestRate: 0, minPayment: 500, repaymentType: 'pcp', finalPayment: 8000 },
      opts,
    );
    const asHirePurchase = projectDebtBalance(
      { balance: 20000, interestRate: 0, minPayment: 500 },
      opts,
    );
    expect(withBalloon[withBalloon.length - 1].paid).toBeLessThan(
      asHirePurchase[asHirePurchase.length - 1].paid,
    );
  });

  it('reaches the balloon sooner than it would reach zero', () => {
    const pcp = projectDebtBalance(
      { balance: 20000, interestRate: 0, minPayment: 500, repaymentType: 'pcp', finalPayment: 8000 },
      opts,
    );
    const hp = projectDebtBalance({ balance: 20000, interestRate: 0, minPayment: 500 }, opts);
    expect(pcp[pcp.length - 1].year).toBeLessThan(hp[hp.length - 1].year);
  });

  it('does nothing when the balloon already covers the balance', () => {
    const points = projectDebtBalance(
      { balance: 5000, interestRate: 5, minPayment: 300, repaymentType: 'pcp', finalPayment: 8000 },
      opts,
    );
    expect(points).toHaveLength(1);
    expect(points[0].balance).toBe(5000);
  });

  it('treats a pcp without a final payment as ordinary amortisation', () => {
    const noBalloon = projectDebtBalance(
      { balance: 6000, interestRate: 0, minPayment: 500, repaymentType: 'pcp' },
      opts,
    );
    expect(noBalloon[noBalloon.length - 1].balance).toBe(0);
  });
});

describe('projectDebtBalance anchored on observations', () => {
  it('anchors the opening balance to the latest observation', () => {
    const debt = {
      balance: 10000,
      interestRate: 0,
      minPayment: 100,
      observations: [
        { id: 'o1', debtId: 'd1', observedOn: '2024-01-01', balance: 12000, source: 'manual' as const },
        { id: 'o2', debtId: 'd1', observedOn: '2025-01-01', balance: 8000, source: 'statement' as const },
      ],
    };
    const points = projectDebtBalance(debt, opts);
    expect(points[0].balance).toBe(8000);
  });

  it('picks the later observation in the same year even when observations are given newest-first', () => {
    const points = projectDebtBalance(
      {
        balance: 8000,
        originalAmount: 15000,
        interestRate: 0,
        minPayment: 100,
        startDate: '2022-01-01',
        observations: [
          { id: 'o-late', debtId: 'd1', observedOn: '2023-11-01', balance: 11000, source: 'manual' as const },
          { id: 'o-early', debtId: 'd1', observedOn: '2023-02-01', balance: 13500, source: 'manual' as const },
          { id: 'o-cur', debtId: 'd1', observedOn: '2025-01-01', balance: 8000, source: 'manual' as const },
        ],
      },
      { ...opts, currentYear: 2025, includeHistory: true },
    );
    expect(points.find(p => p.year === 2023)!.balance).toBe(11000);
  });
});

describe('calculateDebtDrift', () => {
  it('reports zero drift when observed balance exactly matches prediction', () => {
    // 10,000 borrowed at 0% with 200/month payment over 5 months = 9,000
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-01-01',
      targetBalance: 9000,
      targetDate: '2025-06-01',
      monthlyPayment: 200,
      interestRate: 0,
    });
    expect(res.monthsElapsed).toBe(5);
    expect(res.predictedBalance).toBe(9000);
    expect(res.drift).toBe(0);
    expect(res.impliedAnnualRate).toBeCloseTo(0, 1);
  });

  it('detects positive drift and higher implied interest rate when balance is higher than expected', () => {
    // Expected 9,000 at 0%, but actual observed is 9,500 (e.g. interest was charged)
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-01-01',
      targetBalance: 9500,
      targetDate: '2025-06-01',
      monthlyPayment: 200,
      interestRate: 0,
    });
    expect(res.drift).toBe(500);
    expect(res.impliedAnnualRate).toBeGreaterThan(0);
  });

  it('detects negative drift when balance is paid down faster than predicted', () => {
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-01-01',
      targetBalance: 8500,
      targetDate: '2025-06-01',
      monthlyPayment: 200,
      interestRate: 0,
    });
    expect(res.drift).toBe(-500);
    expect(res.impliedAnnualRate).toBeLessThan(0);
  });

  it('recovers recorded interest rate accurately under amortisation', () => {
    // Test that an amortising loan at 6% produces an implied rate ~6%
    const rate = 6.0;
    // Step 12 months manually to get exact target balance
    let b = 20000;
    const payment = 400;
    for (let m = 1; m <= 12; m++) {
      b += b * (rate / 100 / 12);
      b -= payment;
    }
    const res = calculateDebtDrift({
      anchorBalance: 20000,
      anchorDate: '2024-01-01',
      targetBalance: Math.round(b * 100) / 100,
      targetDate: '2025-01-01',
      monthlyPayment: payment,
      interestRate: rate,
    });
    expect(res.drift).toBeCloseTo(0, 1);
    expect(res.impliedAnnualRate).toBeCloseTo(rate, 0);
  });

  it('counts months between the calendar days written, not between shifted instants', () => {
    // 1 March to 16 April is 1 month and 15 days: 1.49 months, which rounds
    // down. Read as UTC midnight and then by local getters, west of Greenwich
    // that becomes 28 February to 15 April and rounds up.
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-03-01',
      targetBalance: 9800,
      targetDate: '2025-04-16',
      monthlyPayment: 200,
      interestRate: 0,
    });
    expect(res.monthsElapsed).toBe(1);
    expect(res.predictedBalance).toBe(9800);
  });

  it('applies a rate period from the day it takes effect', () => {
    // Monthly steps fall on the 15th. The 12% period begins on 15 March, so
    // 15 March to 15 July are charged 1% a month and 15 February is not:
    // five steps, not four or six.
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-01-15',
      targetBalance: 0,
      targetDate: '2025-07-15',
      monthlyPayment: 0,
      interestRate: 0,
      ratePeriods: [{ effectiveFrom: '2025-03-15', rate: 12 }],
    });
    expect(res.monthsElapsed).toBe(6);
    expect(res.predictedBalance).toBe(Math.round(10000 * Math.pow(1.01, 5) * 100) / 100);
  });

  it('does not overflow Jan 31 + 1 month into March when checking rate periods', () => {
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-01-31',
      targetBalance: 10000,
      targetDate: '2025-02-28',
      monthlyPayment: 0,
      interestRate: 0,
      ratePeriods: [{ effectiveFrom: '2025-03-01', rate: 12 }],
    });
    expect(res.monthsElapsed).toBe(1);
    expect(res.predictedBalance).toBe(10000);
    expect(res.drift).toBe(0);
  });

  it('returns the anchor untouched when the target is not after it', () => {
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-06-01',
      targetBalance: 9000,
      targetDate: '2025-06-01',
      monthlyPayment: 200,
      interestRate: 5,
    });
    expect(res.monthsElapsed).toBe(0);
    expect(res.predictedBalance).toBe(10000);
    expect(res.drift).toBe(-1000);
  });

  it('returns the anchor untouched when a date is not a real day', () => {
    const res = calculateDebtDrift({
      anchorBalance: 10000,
      anchorDate: '2025-02-30',
      targetBalance: 9000,
      targetDate: '2025-06-01',
      monthlyPayment: 200,
      interestRate: 5,
    });
    expect(res.monthsElapsed).toBe(0);
    expect(res.predictedBalance).toBe(10000);
  });
});

describe('clearedYearOf', () => {
  const ends = (balance: number, today: Date) =>
    clearedYearOf(projectDebtBalance({ balance, interestRate: 0, minPayment: 100, repaymentType: 'amortising' } as never, { grossSalary: 0, repaymentRate: 0, threshold: 0, currentYear: today.getFullYear(), today }), 0, today);

  it('counts months from today, so six payments from January end this year', () => {
    expect(ends(600, new Date(2026, 0, 10))).toBe(2026);
    expect(ends(1200, new Date(2026, 0, 10))).toBe(2027);
    expect(ends(600, new Date(2026, 5, 10))).toBe(2026);
    expect(ends(600, new Date(2026, 8, 10))).toBe(2027);
  });
  it('is this year for nothing owed, and null for a debt its payments never clear', () => {
    expect(ends(0, new Date(2026, 8, 10))).toBe(2026);
    expect(clearedYearOf(projectDebtBalance({ balance: 1000, interestRate: 30, minPayment: 1, repaymentType: 'amortising' } as never, { grossSalary: 0, repaymentRate: 0, threshold: 0, currentYear: 2026 }), 0, new Date(2026, 0, 1))).toBeNull();
  });
});
