import { describe, expect, it } from 'vitest';
import { creditUse,
  cashRateOf,
  deriveAlerts,
  isEmergencyTaxCode,
  COSTLY_DEBT_APR_PERCENT,
  CREDIT_UTILISATION_THRESHOLD_PERCENT,
  CREDIT_SCORE_LAPSE_MONTHS,
  MIN_ANNUAL_INTEREST_WORTH_NOTING,
  TAX_CODE_DRIFT_MONTHLY_THRESHOLD,
  type AlertInput,
  type AlertDebt,
  type AlertCreditCard,
  type FinanceAlert,
} from './alerts';
import { UK_TAX_YEARS } from './uk-tax-years';

const base: AlertInput = {
  hasBudget: true,
  totalBudget: 2000,
  totalSpent: 1200,
  liquidAssets: 9000,
  emergencyFundTarget: 8000,
  unreviewedCount: 0,
  bills: [],
  goals: [],
  debts: [],
  creditCards: [],
  creditBureaus: [],
  cashRatePercent: null,
};

const codes = (a: FinanceAlert[]) => a.map(x => x.code);
const bill = (o: Partial<AlertInput['bills'][number]> = {}) => ({
  id: 'b', name: 'Bill', amount: 100, dueDate: 10, isPaid: false, dueThisMonth: true, ...o,
});
const debt = (o: Partial<AlertDebt> = {}): AlertDebt => ({
  id: 'd', name: 'Debt', type: 'credit', repaymentType: 'amortising', balance: 1000, aprPercent: 20, ...o,
});
const card = (o: Partial<AlertCreditCard> = {}): AlertCreditCard => ({
  id: 'c', name: 'Card', balance: -100, creditLimit: 1000, ...o,
});

describe('a healthy position', () => {
  it('raises nothing', () => {
    expect(deriveAlerts(base, '2026-09-15')).toEqual([]);
  });
});

describe('emergency fund', () => {
  it('is critical when cash is below target', () => {
    const a = deriveAlerts({ ...base, liquidAssets: 7500 }, '2026-09-15');
    expect(a).toEqual([
      { code: 'emergency_fund_short', severity: 'critical', shortfall: 500, target: 8000 },
    ]);
  });

  it('speaks for the fund\'s own goal, and says when that will miss its date too', () => {
    const fund = { id: 'e', name: 'Rainy day', targetAmount: 8000, currentAmount: 5000, monthlyContribution: 500, targetDate: '2026-12-01', isEmergencyFund: true };
    const other = { ...fund, id: 't', name: 'Trip', isEmergencyFund: false };
    const alone = { code: 'emergency_fund_short', severity: 'critical', shortfall: 500, target: 8000, goalId: 'e' };
    expect(deriveAlerts({ ...base, liquidAssets: 7500, goals: [fund] }, '2026-09-15')).toEqual([{ ...alone, late: { monthsNeeded: 6, monthsAvailable: 3 } }]);
    expect(deriveAlerts({ ...base, liquidAssets: 7500, goals: [{ ...fund, targetDate: '' }] }, '2026-09-15')).toEqual([alone]);
    expect(codes(deriveAlerts({ ...base, liquidAssets: 7500, goals: [fund, other] }, '2026-09-15'))).toEqual(['emergency_fund_short', 'goal_off_track']);
    // Enough cash, but the goal is behind: its own alert says so.
    expect(codes(deriveAlerts({ ...base, liquidAssets: 9000, goals: [fund] }, '2026-09-15'))).toEqual(['goal_off_track']);
  });

  it('says nothing when no emergency fund is set', () => {
    expect(deriveAlerts({ ...base, emergencyFundTarget: 0, liquidAssets: 0 }, '2026-09-15')).toEqual([]);
  });
});

describe('bills', () => {
  it('treats an unpaid bill whose day has passed as overdue', () => {
    const a = deriveAlerts({ ...base, bills: [bill({ dueDate: 5, amount: 150 })] }, '2026-09-15');
    expect(a[0]).toMatchObject({ code: 'bills_overdue', count: 1, total: 150 });
  });

  it('warns about bills falling due within the week', () => {
    const a = deriveAlerts({ ...base, bills: [bill({ dueDate: 18 })] }, '2026-09-15');
    expect(a[0]).toMatchObject({ code: 'bills_due_soon', count: 1, withinDays: 7 });
  });

  it('ignores one due later in the month', () => {
    expect(codes(deriveAlerts({ ...base, bills: [bill({ dueDate: 28 })] }, '2026-09-15'))).toEqual([]);
  });

  it('ignores paid bills entirely', () => {
    const bills = [bill({ dueDate: 2, isPaid: true }), bill({ dueDate: 17, isPaid: true })];
    expect(codes(deriveAlerts({ ...base, bills }, '2026-09-15'))).toEqual([]);
  });

  it('ignores bills not due this month', () => {
    const bills = [bill({ dueDate: 2, dueThisMonth: false })];
    expect(codes(deriveAlerts({ ...base, bills }, '2026-09-15'))).toEqual([]);
  });

  it('sums each group rather than reporting one alert per bill', () => {
    const bills = [bill({ id: 'a', dueDate: 3, amount: 100 }), bill({ id: 'b', dueDate: 4, amount: 50 })];
    const a = deriveAlerts({ ...base, bills }, '2026-09-15');
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ count: 2, total: 150 });
  });
});

describe('budget', () => {
  it('warns once spending passes the budget', () => {
    const a = deriveAlerts({ ...base, totalSpent: 2300 }, '2026-09-15');
    expect(a[0]).toMatchObject({ code: 'over_budget', overBy: 300 });
  });

  it('reports the missing budget rather than claiming an overspend against zero', () => {
    const a = deriveAlerts({ ...base, hasBudget: false, totalBudget: 0, totalSpent: 1200 }, '2026-09-15');
    expect(codes(a)).toEqual(['no_budget']);
  });

  it('says nothing about the budget when it did not load', () => {
    expect(deriveAlerts({ ...base, hasBudget: null, totalBudget: 0, totalSpent: 1200 }, '2026-09-15')).toEqual([]);
  });
});

describe('goals', () => {
  const goal = { id: 'g1', name: 'Japan', targetAmount: 4000, currentAmount: 1000, targetDate: '2026-12-01' };

  it('flags a goal that cannot reach its date at the current rate', () => {
    // 3,000 left at 500 a month is 6 months, but only 3 remain.
    const a = deriveAlerts({ ...base, goals: [{ ...goal, monthlyContribution: 500 }] }, '2026-09-15');
    expect(a[0]).toMatchObject({ code: 'goal_off_track', monthsNeeded: 6, monthsAvailable: 3 });
  });

  it("counts a finished goal's money as moving on to the rest, as Plan does", () => {
    // Trip is full after one month, so its 500 joins Japan's 500: 3,000 takes 4 months, not 6.
    const trip = { id: 'g2', name: 'Trip', targetAmount: 500, currentAmount: 0, targetDate: '', monthlyContribution: 500 };
    const a = deriveAlerts({ ...base, goals: [{ ...goal, monthlyContribution: 500 }, trip] }, '2026-09-15');
    expect(a).toMatchObject([{ goalId: 'g1', monthsNeeded: 4, monthsAvailable: 3 }]);
  });

  it('says nothing when the rate is enough', () => {
    const a = deriveAlerts({ ...base, goals: [{ ...goal, monthlyContribution: 1200 }] }, '2026-09-15');
    expect(codes(a)).toEqual([]);
  });

  it('says nothing about an unfunded goal, which has no rate to be behind', () => {
    const a = deriveAlerts({ ...base, goals: [{ ...goal, monthlyContribution: 0 }] }, '2026-09-15');
    expect(codes(a)).toEqual([]);
  });

  it('says nothing about a goal already met', () => {
    const met = { ...goal, currentAmount: 4000, monthlyContribution: 100 };
    expect(codes(deriveAlerts({ ...base, goals: [met] }, '2026-09-15'))).toEqual([]);
  });

  it('says nothing about a goal with no deadline', () => {
    const open = { ...goal, targetDate: '', monthlyContribution: 10 };
    expect(codes(deriveAlerts({ ...base, goals: [open] }, '2026-09-15'))).toEqual([]);
  });
});

describe('costly debt beside idle cash', () => {
  it('fires when a costly debt sits beside cash beyond the emergency fund', () => {
    const a = deriveAlerts(
      {
        ...base,
        liquidAssets: 11000,
        emergencyFundTarget: 8000,
        debts: [debt({ id: 'd1', name: 'Store card', aprPercent: 24.9, balance: 2400 })],
      },
      '2026-09-15',
    );
    expect(a).toContainEqual({
      code: 'costly_debt_beside_cash',
      severity: 'warning',
      spareCash: 3000,
      costlyDebtTotal: 2400,
      coverable: 2400,
      annualInterestCovered: 597.6,
      highestAprDebtName: 'Store card',
      highestAprPercent: 24.9,
      aprThresholdPercent: COSTLY_DEBT_APR_PERCENT,
      cashRatePercent: null,
    });
  });

  it('allocates spare cash highest APR first across debts', () => {
    const a = deriveAlerts(
      {
        ...base,
        liquidAssets: 11000,
        emergencyFundTarget: 8000,
        debts: [
          debt({ id: 'd1', name: 'Store card', aprPercent: 24.9, balance: 2400 }),
          debt({ id: 'd2', name: 'Personal loan', aprPercent: 12, balance: 5000 }),
        ],
      },
      '2026-09-15',
    );
    const alert = a.find(x => x.code === 'costly_debt_beside_cash');
    expect(alert).toMatchObject({
      spareCash: 3000,
      costlyDebtTotal: 7400,
      coverable: 3000,
      annualInterestCovered: 669.6,
      highestAprDebtName: 'Store card',
      highestAprPercent: 24.9,
    });
  });

  it('says nothing when no emergency fund target is set', () => {
    const a = deriveAlerts(
      { ...base, liquidAssets: 11000, emergencyFundTarget: 0, debts: [debt({ aprPercent: 24.9, balance: 2400 })] },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('costly_debt_beside_cash');
  });

  it('says nothing when cash does not exceed the target', () => {
    const a = deriveAlerts(
      { ...base, liquidAssets: 8000, emergencyFundTarget: 8000, debts: [debt({ aprPercent: 24.9, balance: 2400 })] },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('costly_debt_beside_cash');
  });

  it('ignores student debt by type, income-contingent repayment, mortgage debt, and a sub-threshold loan', () => {
    const a = deriveAlerts(
      {
        ...base,
        liquidAssets: 20000,
        emergencyFundTarget: 8000,
        debts: [
          debt({ id: 'd1', type: 'student', aprPercent: 30, balance: 5000 }),
          debt({ id: 'd2', type: 'personal', repaymentType: 'income_contingent', aprPercent: 30, balance: 5000 }),
          debt({ id: 'd3', type: 'mortgage', aprPercent: 30, balance: 5000 }),
          debt({ id: 'd4', type: 'personal', aprPercent: 9.9, balance: 5000 }),
        ],
      },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('costly_debt_beside_cash');
  });

  it('includes a debt at exactly the APR threshold', () => {
    const a = deriveAlerts(
      {
        ...base,
        liquidAssets: 20000,
        emergencyFundTarget: 8000,
        debts: [debt({ aprPercent: COSTLY_DEBT_APR_PERCENT, balance: 1000 })],
      },
      '2026-09-15',
    );
    const alert = a.find(x => x.code === 'costly_debt_beside_cash');
    expect(alert).toMatchObject({ annualInterestCovered: 100 });
  });

  it('says nothing when the interest covered is below the noise floor', () => {
    // Spare £50 on a 24.9% card is 12.45 -- true, but not worth an alert.
    const a = deriveAlerts(
      { ...base, liquidAssets: 8050, emergencyFundTarget: 8000, debts: [debt({ aprPercent: 24.9, balance: 2400 })] },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('costly_debt_beside_cash');
  });

  describe('with a stated cash rate', () => {
    const withRate = (cashRatePercent: number | null, liquidAssets: number, debts: AlertDebt[]) =>
      deriveAlerts({ ...base, cashRatePercent, liquidAssets, emergencyFundTarget: 8000, debts }, '2026-09-15')
        .find(x => x.code === 'costly_debt_beside_cash');

    it('fires for a 6% loan that the 10% fallback would ignore', () => {
      const alert = withRate(4, 11000, [debt({ type: 'personal', aprPercent: 6, balance: 2000 })]);
      // 2000 * (6 - 4) / 100
      expect(alert).toMatchObject({ annualInterestCovered: 40, aprThresholdPercent: 4 });
    });

    it('ignores a loan exactly at the cash rate', () => {
      expect(withRate(4, 11000, [debt({ type: 'personal', aprPercent: 4, balance: 2000 })])).toBeUndefined();
    });

    it('counts a 24.9% card at (APR - cash rate) of what spare cash covers', () => {
      const alert = withRate(4, 11000, [debt({ aprPercent: 24.9, balance: 2400 })]);
      expect(alert).toMatchObject({ coverable: 2400, annualInterestCovered: 501.6 });
    });

    it('applies the noise floor to the net figure', () => {
      // Gross 1000 * 6% = 60, net 1000 * 2% = 20.
      expect(withRate(4, 9000, [debt({ aprPercent: 6, balance: 2000 })])).toBeUndefined();
      expect(withRate(null, 9000, [debt({ aprPercent: 6, balance: 2000 })])).toBeUndefined();
      expect(MIN_ANNUAL_INTEREST_WORTH_NOTING).toBe(25);
    });

    it('allocates highest APR first and nets each pound', () => {
      const alert = withRate(4, 11000, [
        debt({ id: 'd1', name: 'Store card', aprPercent: 24.9, balance: 2400 }),
        debt({ id: 'd2', name: 'Personal loan', aprPercent: 12, balance: 5000 }),
      ]);
      // 2400 * 20.9% + 600 * 8% = 501.6 + 48
      expect(alert).toMatchObject({ coverable: 3000, annualInterestCovered: 549.6 });
    });

    it('treats a rate of 0 as every positive-APR debt eligible, net equal to gross', () => {
      const alert = withRate(0, 11000, [debt({ aprPercent: 3, balance: 2000 })]);
      expect(alert).toMatchObject({ annualInterestCovered: 60, aprThresholdPercent: 0, cashRatePercent: 0 });
      expect(withRate(0, 11000, [debt({ aprPercent: 0, balance: 2000 })])).toBeUndefined();
    });

    it('carries the cash rate, or null on the fallback', () => {
      const debts = [debt({ aprPercent: 24.9, balance: 2400 })];
      expect(withRate(4, 11000, debts)).toMatchObject({ cashRatePercent: 4 });
      expect(withRate(null, 11000, debts)).toMatchObject({ cashRatePercent: null, aprThresholdPercent: 10 });
      expect(withRate(NaN, 11000, debts)).toMatchObject({ cashRatePercent: null });
    });
  });

  it('breaks ties deterministically by id', () => {
    const a = deriveAlerts(
      {
        ...base,
        liquidAssets: 20000,
        emergencyFundTarget: 8000,
        debts: [
          debt({ id: 'zeta', name: 'Zeta card', aprPercent: 20, balance: 1000 }),
          debt({ id: 'alpha', name: 'Alpha card', aprPercent: 20, balance: 1000 }),
        ],
      },
      '2026-09-15',
    );
    const alert = a.find(x => x.code === 'costly_debt_beside_cash');
    expect(alert).toMatchObject({ highestAprDebtName: 'Alpha card', highestAprPercent: 20 });
  });

  it('ignores a debt with a zero balance', () => {
    const a = deriveAlerts(
      { ...base, liquidAssets: 20000, emergencyFundTarget: 8000, debts: [debt({ aprPercent: 24.9, balance: 0 })] },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('costly_debt_beside_cash');
  });
});

describe('credit utilisation', () => {
  it('fires at 68% overall and identifies the highest card', () => {
    const a = deriveAlerts(
      {
        ...base,
        creditCards: [
          card({ id: 'c1', name: 'Card One', balance: -800, creditLimit: 1000 }),
          card({ id: 'c2', name: 'Card Two', balance: -560, creditLimit: 1000 }),
        ],
      },
      '2026-09-15',
    );
    expect(a).toContainEqual({
      code: 'credit_utilisation_high',
      severity: 'warning',
      utilisationPercent: 68,
      totalOwed: 1360,
      totalLimit: 2000,
      thresholdPercent: CREDIT_UTILISATION_THRESHOLD_PERCENT,
      highestCardName: 'Card One',
      highestCardPercent: 80,
    });
  });

  it('says nothing at 30.4%, which rounds down to the threshold', () => {
    const a = deriveAlerts(
      { ...base, creditCards: [card({ balance: -304, creditLimit: 1000 })] },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('credit_utilisation_high');
  });

  it('fires at 30.5%, which rounds up past the threshold', () => {
    const a = deriveAlerts(
      { ...base, creditCards: [card({ balance: -305, creditLimit: 1000 })] },
      '2026-09-15',
    );
    const alert = a.find(x => x.code === 'credit_utilisation_high');
    expect(alert).toMatchObject({ utilisationPercent: 31 });
  });

  it('ignores cards with a null or zero credit limit, even when maxed', () => {
    const a = deriveAlerts(
      {
        ...base,
        creditCards: [
          card({ id: 'maxed', creditLimit: null, balance: -5000 }),
          card({ id: 'zero-limit', creditLimit: 0, balance: -50 }),
          card({ id: 'ok', creditLimit: 1000, balance: -100 }),
        ],
      },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('credit_utilisation_high');
  });

  it('counts an in-credit balance as zero owed, not negative', () => {
    const a = deriveAlerts(
      { ...base, creditCards: [card({ balance: 50, creditLimit: 1000 })] },
      '2026-09-15',
    );
    expect(codes(a)).not.toContain('credit_utilisation_high');
  });

  it('says nothing with no cards', () => {
    expect(codes(deriveAlerts({ ...base, creditCards: [] }, '2026-09-15'))).not.toContain(
      'credit_utilisation_high',
    );
  });
});

describe('guidance alerts alongside existing ones', () => {
  it('keeps severity ordering with an overdue bill, costly debt and high utilisation together', () => {
    const a = deriveAlerts(
      {
        ...base,
        liquidAssets: 11000,
        emergencyFundTarget: 8000,
        bills: [bill({ dueDate: 5, amount: 150 })],
        debts: [debt({ id: 'd1', name: 'Store card', aprPercent: 24.9, balance: 2400 })],
        creditCards: [
          card({ id: 'c1', name: 'Card One', balance: -800, creditLimit: 1000 }),
          card({ id: 'c2', name: 'Card Two', balance: -560, creditLimit: 1000 }),
        ],
      },
      '2026-09-15',
    );
    expect(codes(a)).toEqual(['bills_overdue', 'costly_debt_beside_cash', 'credit_utilisation_high']);
    expect(a.map(x => x.severity)).toEqual(['critical', 'warning', 'warning']);
  });
});

describe('ordering and determinism', () => {
  it('puts the most serious first', () => {
    const a = deriveAlerts({
      ...base,
      liquidAssets: 100,
      totalSpent: 5000,
      unreviewedCount: 4,
      bills: [bill({ dueDate: 1 })],
    }, '2026-09-15');
    expect(a.map(x => x.severity)).toEqual(['critical', 'critical', 'warning', 'info']);
  });

  it('gives the same answer for the same day', () => {
    const input = { ...base, liquidAssets: 100, unreviewedCount: 2 };
    expect(deriveAlerts(input, '2026-09-15')).toEqual(deriveAlerts(input, '2026-09-15'));
  });

  it('depends on the date it is given, not on the clock', () => {
    const input = { ...base, bills: [bill({ dueDate: 10 })] };
    expect(codes(deriveAlerts(input, '2026-09-05'))).toEqual(['bills_due_soon']);
    expect(codes(deriveAlerts(input, '2026-09-15'))).toEqual(['bills_overdue']);
  });
});

describe('credit scores', () => {
  const bureau = (name: string, scoreDates: string[]) => ({ name, scoreDates });

  it('is due for a tracked bureau with nothing logged this month', () => {
    const a = deriveAlerts(
      {
        ...base,
        creditBureaus: [
          bureau('Experian', ['2026-07-28', '2026-08-30']),
          bureau('ClearScore', ['2026-09-01']),
          bureau('Credit Karma', ['2026-08-02']),
        ],
      },
      '2026-09-15',
    );
    expect(a).toEqual([
      { code: 'credit_scores_due', severity: 'info', bureauNames: ['Experian', 'Credit Karma'] },
    ]);
  });

  it('is due again on the first of the next month, across a year end', () => {
    const a = deriveAlerts({ ...base, creditBureaus: [bureau('Experian', ['2026-12-31'])] }, '2027-01-01');
    expect(codes(a)).toEqual(['credit_scores_due']);
  });

  it('stays silent once every tracked bureau is logged this month', () => {
    const a = deriveAlerts(
      { ...base, creditBureaus: [bureau('Experian', ['2026-08-30', '2026-09-01'])] },
      '2026-09-15',
    );
    expect(a).toEqual([]);
  });

  it('keeps reminding for 2 months, then treats the bureau as dropped', () => {
    expect(CREDIT_SCORE_LAPSE_MONTHS).toBe(2);
    // Latest listed first: rows come back unordered, so the rule must take the max.
    const at = (latest: string) =>
      codes(deriveAlerts({ ...base, creditBureaus: [bureau('Credit Karma', [latest, '2026-01-10'])] }, '2026-09-15'));
    expect(at('2026-07-01')).toEqual(['credit_scores_due']);
    expect(at('2026-06-30')).toEqual([]);
  });

  it('counts the lapse window across a year end', () => {
    const at = (latest: string) => codes(deriveAlerts({ ...base, creditBureaus: [bureau('Experian', [latest])] }, '2027-01-02'));
    expect(at('2026-11-30')).toEqual(['credit_scores_due']);
    expect(at('2026-10-31')).toEqual([]);
  });

  it('ignores a malformed date', () => {
    const a = deriveAlerts({ ...base, creditBureaus: [bureau('Experian', [''])] }, '2026-09-15');
    expect(a).toEqual([]);
  });

  it('ignores a score dated in a future month', () => {
    const a = deriveAlerts({ ...base, creditBureaus: [bureau('Experian', ['2026-10-01'])] }, '2026-09-15');
    expect(a).toEqual([]);
  });

  it('never nags about a bureau that has never been logged', () => {
    const a = deriveAlerts({ ...base, creditBureaus: [bureau('Experian', [])] }, '2026-09-15');
    expect(a).toEqual([]);
  });
});

describe('people alerts', () => {
  it('says how many payments from people wait to be matched, and what is still out', () => {
    const a = deriveAlerts({ ...base, people: { paidBackCount: 2, paidBackTotal: 1242.014, openCount: 1, openTotal: 86 } }, '2026-12-12');
    expect(a).toEqual([
      { code: 'people_paid_back', severity: 'info', count: 2, total: 1242.01 },
      { code: 'people_share_open', severity: 'info', count: 1, total: 86 },
    ]);
  });
  it('stays quiet with nothing to match', () => {
    expect(deriveAlerts({ ...base, people: { paidBackCount: 0, paidBackTotal: 0, openCount: 0, openTotal: 0 } }, '2026-12-12')).toEqual([]);
  });
});

describe('cashRateOf', () => {
  const acct = (type: string, balance: number, interestRate?: number | null) => ({ type, balance, interestRate });
  it('is the best stated rate when every current and savings account holding money states one', () => {
    expect(cashRateOf([acct('checking', 1_000, 0), acct('savings', 20_000, 4.5)])).toBe(4.5);
  });
  it('is unknown when any account holding cash leaves its rate out', () => {
    expect(cashRateOf([acct('checking', 1_000, 0), acct('savings', 20_000)])).toBeNull();
    expect(cashRateOf([acct('checking', 1_000, 0), acct('savings', 20_000, null)])).toBeNull();
  });
  it('ignores empty accounts and accounts that are not cash', () => {
    expect(cashRateOf([acct('savings', 5_000, 3), acct('savings', 0), acct('credit', -400), acct('investment', 9_000)])).toBe(3);
  });
  it('is unknown with no cash at all, or a rate that is not a number', () => {
    expect(cashRateOf([])).toBeNull();
    expect(cashRateOf([acct('savings', 5_000, Number.NaN)])).toBeNull();
  });
});

describe('payslips to match', () => {
  it('surfaces clear payslip-to-bank matches as an info alert', () => {
    const a = deriveAlerts({ ...base, payslipsToMatch: { count: 2, total: 5660.004 } }, '2026-12-21');
    expect(a).toEqual([{ code: 'payslips_to_match', severity: 'info', count: 2, total: 5660 }]);
  });

  it('stays quiet when no payslips wait to be matched', () => {
    expect(deriveAlerts({ ...base, payslipsToMatch: { count: 0, total: 0 } }, '2026-12-21')).toEqual([]);
  });
});

describe('tax rates missing', () => {
  it('speaks up a month before a tax year the app has no rates for', () => {
    const last = UK_TAX_YEARS[UK_TAX_YEARS.length - 1]!;
    expect(deriveAlerts(base, `${last + 1}-03-01`)).toEqual([]);
    expect(deriveAlerts(base, `${last + 1}-03-06`)).toEqual([{ code: 'tax_rates_missing', severity: 'info', taxYear: last + 1 }]);
    expect(deriveAlerts(base, `${last + 1}-07-01`)).toEqual([{ code: 'tax_rates_missing', severity: 'info', taxYear: last + 1 }]);
  });
});

describe('tax code check', () => {
  it('detects UK emergency and non-cumulative tax codes without false positives', () => {
    expect(isEmergencyTaxCode('1100LX')).toBe(true);
    expect(isEmergencyTaxCode('1257L W1')).toBe(true);
    expect(isEmergencyTaxCode('1257LM1')).toBe(true);
    expect(isEmergencyTaxCode('0T')).toBe(true);
    expect(isEmergencyTaxCode('BR')).toBe(true);
    expect(isEmergencyTaxCode('1257L')).toBe(false);
    expect(isEmergencyTaxCode('S1257L')).toBe(false);
    expect(isEmergencyTaxCode('K475')).toBe(false);
    expect(isEmergencyTaxCode('')).toBe(false);
  });

  it('warns on an emergency tax code together with monthly tax drift', () => {
    const a = deriveAlerts(
      { ...base, taxCheck: { taxCode: '1100LX', actualMonthlyTax: 700, expectedMonthlyTax: 600 } },
      '2026-12-21',
    );
    expect(a).toEqual([
      {
        code: 'tax_code_check',
        severity: 'warning',
        taxCode: '1100LX',
        isEmergencyCode: true,
        actualMonthlyTax: 700,
        expectedMonthlyTax: 600,
        monthlyDiff: 100,
      },
    ]);
  });

  it('warns on an emergency code even without a payslip comparison', () => {
    const a = deriveAlerts(
      { ...base, taxCheck: { taxCode: '1257L M1', actualMonthlyTax: null, expectedMonthlyTax: 600 } },
      '2026-12-21',
    );
    expect(a).toEqual([
      {
        code: 'tax_code_check',
        severity: 'warning',
        taxCode: '1257L M1',
        isEmergencyCode: true,
        actualMonthlyTax: null,
        expectedMonthlyTax: null,
        monthlyDiff: null,
      },
    ]);
  });

  it('warns on material tax drift even on a standard cumulative tax code', () => {
    const a = deriveAlerts(
      { ...base, taxCheck: { taxCode: '1257L', actualMonthlyTax: 600 + TAX_CODE_DRIFT_MONTHLY_THRESHOLD, expectedMonthlyTax: 600 } },
      '2026-12-21',
    );
    expect(a).toEqual([
      {
        code: 'tax_code_check',
        severity: 'warning',
        taxCode: '1257L',
        isEmergencyCode: false,
        actualMonthlyTax: 625,
        expectedMonthlyTax: 600,
        monthlyDiff: 25,
      },
    ]);
  });

  it('stays quiet for a standard code when monthly tax is within tolerance', () => {
    const a = deriveAlerts(
      { ...base, taxCheck: { taxCode: '1257L', actualMonthlyTax: 605, expectedMonthlyTax: 600 } },
      '2026-12-21',
    );
    expect(a).toEqual([]);
  });
});

describe('creditUse', () => {
  const c = (id: string, balance: number, creditLimit: number | null) => ({ id, name: `Card ${id}`, balance, creditLimit });

  it('adds up what is owed and lists the most used card first', () => {
    expect(creditUse([c('a', -100, 1000), c('b', -450.5, 500)])).toEqual({
      owed: 550.5, limit: 1500, percent: 37,
      cards: [
        { id: 'b', name: 'Card b', owed: 450.5, limit: 500, percent: 90 },
        { id: 'a', name: 'Card a', owed: 100, limit: 1000, percent: 10 },
      ],
    });
  });

  it('leaves a card with no usable limit out of both sides', () => {
    expect(creditUse([c('a', -100, 1000), c('b', -900, null), c('d', -900, 0)])).toMatchObject({ owed: 100, limit: 1000, percent: 10 });
    expect(creditUse([c('b', -900, null)])).toBeNull();
    expect(creditUse([])).toBeNull();
  });

  it('counts a card in credit as nothing owed', () => {
    expect(creditUse([c('a', 25, 1000)])).toMatchObject({ owed: 0, percent: 0 });
  });
});
