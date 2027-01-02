import { describe, expect, it } from 'vitest';
import {
  balanceOnCard,
  clampedMonthDate,
  inferStatementDay,
  isKnownStatementPaid,
  nextWorkingDay,
  projectCardStatements,
  typicalStatementAmount,
} from './card-statements';
import type { BankAccount, MockTransaction } from './types';

const tx = (id: string, amount: number, date: string, bankAccountId = 'card-a', name = 'Shop'): MockTransaction => ({
  id,
  name,
  amount,
  date,
  category: 'Shopping',
  isReviewed: true,
  bankAccountId,
});

const card = (patch: Partial<BankAccount> = {}): BankAccount => ({
  id: 'card-a',
  name: 'Otter Rewards',
  type: 'credit',
  issuer: 'Otter Bank',
  balance: -640.5,
  annualFee: 0,
  ...patch,
});

describe('card-statements helpers', () => {
  it('clamps month-end days and shifts weekends/bank holidays to the next working day', () => {
    expect(clampedMonthDate('2026-02', 31)).toBe('2026-02-28');
    expect(clampedMonthDate('2028-02', 31)).toBe('2028-02-29');
    // 2026-10-17 is Saturday -> Monday 2026-10-19; with Monday a holiday -> Tuesday 2026-10-20.
    expect(nextWorkingDay('2026-10-17')).toBe('2026-10-19');
    expect(nextWorkingDay('2026-10-17', { '2026-10-19': 'Example Holiday' })).toBe('2026-10-20');
  });

  it('reconstructs historical balance on a card working backward from today', () => {
    const txs = [
      tx('p1', 120, '2026-09-25'),
      tx('p2', 80.5, '2026-09-30'),
      tx('r1', -20, '2026-10-01'), // refund after cut-off
    ];
    // Today owed is 640.50; after 2026-09-28 net change is +80.50 - 20 = +60.50 -> owed on 2026-09-28 was 580.00.
    expect(balanceOnCard(640.5, txs, '2026-09-28', '2026-10-02')).toBe(580);
  });

  it('infers the statement cut-off day from daily card transactions and past full repayments', () => {
    // Cut-off on the 20th every month, paid on the 15th next month.
    // Starting balance on 2026-07-20 = 0; purchases:
    //   Jul 25: +200, Aug 10: +100 -> Aug 20 statement = 300 (paid Sep 15: -300 on card)
    //   Aug 28: +150, Sep 12: +250 -> Sep 20 statement = 400 (after Sep 15 -300 payment)
    //   Sep 24: +90 -> today (2026-10-02) owed = 490.
    const cardTxs = [
      tx('c1', 200, '2026-07-25'),
      tx('c2', 100, '2026-08-10'),
      tx('c3', 150, '2026-08-28'),
      tx('c4', 250, '2026-09-12'),
      tx('rep1-in', -300, '2026-09-15', 'card-a', 'Direct Debit Payment'),
      tx('c5', 90, '2026-09-24'),
    ];
    const repayments = [
      tx('rep1', 300, '2026-09-15', 'main', 'OTTER CARD'),
    ];
    const day = inferStatementDay({
      owedNow: 490,
      cardTransactions: cardTxs,
      repayments,
      statementBalance: 400,
      statementDueDate: '2026-10-15',
      today: '2026-10-02',
    });
    expect(day).toBe(20);
  });

  it('marks a known statement paid once a full repayment lands in its window', () => {
    const c = card({ statementBalance: 400, statementDate: '2026-09-20', statementDueDate: '2026-10-15' });
    // Previous month's repayment (Sep 15) must not mark October's statement paid.
    expect(isKnownStatementPaid(c, [tx('prev', 350, '2026-09-15', 'main')], '2026-10-02')).toBe(false);
    // Repayment after statementDate covering the full balance settles it.
    expect(isKnownStatementPaid(c, [tx('now', 400, '2026-10-12', 'main')], '2026-10-13')).toBe(true);
  });

  it('computes median historical repayment only once at least two observations exist', () => {
    expect(typicalStatementAmount([tx('r1', 300, '2026-09-15', 'main')])).toBeNull();
    expect(typicalStatementAmount([tx('r1', 300, '2026-09-15', 'main')], 400)).toBe(350);
    expect(typicalStatementAmount([
      tx('r1', 200, '2026-07-15', 'main'),
      tx('r2', 800, '2026-08-15', 'main'),
      tx('r3', 310, '2026-09-15', 'main'),
    ])).toBe(310);
  });
});

describe('projectCardStatements', () => {
  it('uses an explicit full statement balance and due date even with zero repayment history', () => {
    // Models a newer card where statement balance (520) exceeds current balance (470) due to a post-statement refund.
    const { occurrences, summary } = projectCardStatements({
      card: card({ balance: -470, statementBalance: 520, statementDueDate: '2026-10-15' }),
      today: '2026-10-02',
      from: '2026-10-01',
      to: '2026-12-31',
      allPayments: [],
      repayments: [],
    });

    expect(occurrences[0]).toMatchObject({ date: '2026-10-15', amount: 520, basis: 'statement' });
    // 2026-11-15 is a Sunday -> shifted to Monday 2026-11-16; no repayment history yet -> null amount.
    expect(occurrences[1]).toMatchObject({ date: '2026-11-16', amount: null, basis: 'unknown' });
    expect(occurrences[2]).toMatchObject({ date: '2026-12-15', amount: null, basis: 'unknown' });
    expect(summary.dueDay).toBe(15);
  });

  it('uses exact statement for this month and floors next month guestimate by accrued spend', () => {
    const repayments = [
      tx('r1', 300, '2026-07-15', 'main'),
      tx('r2', 320, '2026-08-17', 'main'),
      tx('r3', 310, '2026-09-15', 'main'),
    ];
    const allPayments = [
      ...repayments,
      // Spend after statementDate (2026-09-20) already exceeds typical (£310) -> £450.
      tx('p1', 450, '2026-09-25', 'card-a'),
    ];
    const { occurrences, summary } = projectCardStatements({
      card: card({ balance: -850, statementBalance: 400, statementDate: '2026-09-20', statementDueDate: '2026-10-15' }),
      today: '2026-10-02',
      from: '2026-10-01',
      to: '2026-12-31',
      allPayments,
      repayments,
    });

    expect(occurrences[0]).toMatchObject({ date: '2026-10-15', amount: 400, basis: 'statement' });
    expect(occurrences[1]).toMatchObject({ date: '2026-11-16', amount: 450, basis: 'estimated' });
    expect(occurrences[2]).toMatchObject({ date: '2026-12-15', amount: 310, basis: 'estimated' });
    expect(summary.accruedSinceCutOff).toBe(450);
    expect(summary.typicalAmount).toBe(310);
  });

  it('reconstructs the closed statement from daily transactions when no statement balance is stored', () => {
    const cardTxs = [
      tx('c1', 200, '2026-07-21'),
      tx('c2', 100, '2026-08-10'),
      tx('c3', 150, '2026-08-21'),
      tx('c4', 250, '2026-09-12'),
      tx('rep1-in', -300, '2026-09-15', 'card-a', 'Direct Debit Payment'),
      tx('c5', 90, '2026-09-21'), // post-cut-off spend
    ];
    const repayments = [
      tx('r0', 260, '2026-08-17', 'main'),
      tx('r1', 300, '2026-09-15', 'main'),
    ];
    // Add matching July transactions so Aug 17 repayment (260) also matches Jul 20 balance.
    const allPayments = [
      tx('c0', 260, '2026-07-10'),
      tx('rep0-in', -260, '2026-08-17', 'card-a', 'Direct Debit Payment'),
      ...cardTxs,
      ...repayments,
    ];
    const { occurrences, summary } = projectCardStatements({
      card: card({ balance: -490 }),
      today: '2026-10-02',
      from: '2026-10-01',
      to: '2026-11-30',
      allPayments,
      repayments,
      historicalDueDay: 15,
    });

    // Cut-off inferred as 20th -> Sep 20 balance was £400 (not today's £490!).
    expect(summary.statementDay).toBe(20);
    expect(occurrences[0]).toMatchObject({ date: '2026-10-15', amount: 400, basis: 'reconstructed' });
    // Nov guestimate: median(260, 300) = 280 vs accrued 90 -> 280.
    expect(occurrences[1]).toMatchObject({ date: '2026-11-16', amount: 280, basis: 'estimated' });
  });

  it('drops the known statement once paid and projects next month cleanly', () => {
    const repayments = [
      tx('r1', 300, '2026-08-17', 'main'),
      tx('r2', 320, '2026-09-15', 'main'),
      tx('r3', 400, '2026-10-15', 'main'),
    ];
    const { occurrences } = projectCardStatements({
      card: card({ balance: -95, statementBalance: 400, statementDate: '2026-09-20', statementDueDate: '2026-10-15' }),
      today: '2026-10-16',
      from: '2026-10-01',
      to: '2026-11-30',
      allPayments: repayments,
      repayments,
    });

    expect(occurrences).toHaveLength(1);
    expect(occurrences[0]).toMatchObject({ date: '2026-11-16', amount: 320, basis: 'estimated' });
  });

  it('includes pending card spend in next month open-cycle estimate without altering this month statement', () => {
    const repayments = [
      tx('r1', 200, '2026-08-17', 'main'),
      tx('r2', 220, '2026-09-15', 'main'),
    ];
    const allPayments = [
      ...repayments,
      tx('p1', 120, '2026-09-25', 'card-a'),
    ];
    const { occurrences, summary } = projectCardStatements({
      card: card({
        balance: -520,
        pendingBalance: 240,
        statementBalance: 400,
        statementDate: '2026-09-20',
        statementDueDate: '2026-10-15',
      }),
      today: '2026-10-02',
      from: '2026-10-01',
      to: '2026-12-31',
      allPayments,
      repayments,
    });

    // Current statement stays exact (£400); next cycle combines £120 settled + £240 pending = £360 (> £210 median).
    expect(occurrences[0]).toMatchObject({ date: '2026-10-15', amount: 400, basis: 'statement' });
    expect(occurrences[1]).toMatchObject({ date: '2026-11-16', amount: 360, basis: 'estimated' });
    expect(occurrences[2]).toMatchObject({ date: '2026-12-15', amount: 210, basis: 'estimated' });
    expect(summary.accruedSinceCutOff).toBe(360);
  });

  it('does not double-count open-cycle spend into the month after next when the first due has not cut yet', () => {
    const repayments = [
      tx('r1', 200, '2026-08-17', 'main'),
      tx('r2', 220, '2026-09-15', 'main'),
      tx('r3', 400, '2026-10-15', 'main'),
    ];
    const allPayments = [
      ...repayments,
      tx('p1', 900, '2026-10-16', 'card-a'),
    ];
    const { occurrences } = projectCardStatements({
      card: card({
        balance: -900,
        statementBalance: 400,
        statementDate: '2026-09-20',
        statementDueDate: '2026-10-15',
      }),
      today: '2026-10-16',
      from: '2026-10-01',
      to: '2026-12-31',
      allPayments,
      repayments,
    });

    // Nov 16 is the open cycle (£900); Dec 15 falls back to median (£220), not £900 again.
    expect(occurrences[0]).toMatchObject({ date: '2026-11-16', amount: 900, basis: 'estimated' });
    expect(occurrences[1]).toMatchObject({ date: '2026-12-15', amount: 220, basis: 'estimated' });
  });
});
