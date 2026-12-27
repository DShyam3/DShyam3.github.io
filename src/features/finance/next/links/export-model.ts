/** Finance as rows for a spreadsheet, headings first. Nothing here names a sort code, an account number or a card number. */

import type { Cell } from '@/lib/csv';
import { rateInForce } from '@/lib/finance/debt';
import type { Payslip } from '@/lib/finance/payslip';
import { taxYearOf } from '@/lib/finance/payslip';
import type { SplitPart } from '@/lib/finance/tx-splits';
import type { BankAccount, Debt, Goal, MockTransaction, RecurringBill } from '../../finance-types';
import { paymentRows } from '../spending/activity-model';

export type Rows = Cell[][];

export const EXPORTS = [
  { key: 'payments', label: 'Payments', dated: true },
  { key: 'payslips', label: 'Payslips', dated: true },
  { key: 'worth', label: 'Net worth over time', dated: true },
  { key: 'bills', label: 'Bills', dated: false },
  { key: 'accounts', label: 'Accounts', dated: false },
  { key: 'goals', label: 'Goals', dated: false },
  { key: 'debts', label: 'Debts', dated: false },
] as const;
export type ExportKey = (typeof EXPORTS)[number]['key'];

export interface Period { key: string; label: string; from: string | null; to: string | null }

/** This month, this tax year and the last, this calendar year, and everything. */
export function exportPeriods(today: string): Period[] {
  const year = Number(today.slice(0, 4));
  const tax = taxYearOf(today);
  const taxYear = (start: number, label: string): Period => ({
    key: `tax-${start}`, label: `${label} ${start}/${String((start + 1) % 100).padStart(2, '0')}`, from: `${start}-04-06`, to: `${start + 1}-04-05`,
  });
  return [
    { key: 'month', label: 'This month', from: `${today.slice(0, 7)}-01`, to: `${today.slice(0, 7)}-31` },
    taxYear(tax, 'Tax year'),
    taxYear(tax - 1, 'Tax year'),
    { key: 'year', label: String(year), from: `${year}-01-01`, to: `${year}-12-31` },
    { key: 'all', label: 'Everything', from: null, to: null },
  ];
}

export interface ExportData {
  payments: readonly MockTransaction[];
  splits: ReadonlyMap<string, readonly SplitPart[]>;
  accounts: readonly BankAccount[];
  goals: readonly Goal[];
  bills: readonly RecurringBill[];
  debts: readonly Debt[];
  payslips: readonly Payslip[];
  worth: readonly { capturedOn: string; netWorth: number }[];
}

export const billRows = (bills: readonly RecurringBill[], accounts: readonly BankAccount[]): Rows => {
  const names = new Map(accounts.map(a => [a.id, a.name]));
  return [
    ['Name', 'Amount', 'How often', 'Due day', 'Due month', 'Category', 'Provider', 'Paid from', 'Last paid'],
    ...bills.map(b => [b.name, b.amount, b.frequency, b.dueDate, b.frequency === 'annually' || b.frequency === 'quarterly' ? b.dueMonth : '', b.category ?? '', b.provider ?? '', names.get(b.linkedAccountId ?? '') ?? '', b.lastPaidDate ?? '']),
  ];
};

export const payslipRows = (slips: readonly Payslip[]): Rows => [
  ['Pay date', 'Employer', 'Gross', 'Income tax', 'National Insurance', 'Pension, yours', 'Pension, employer', 'Student loan', 'Other deductions', 'Take-home'],
  ...slips.map(p => [p.payDate, p.employer ?? '', p.gross, p.incomeTax, p.nationalInsurance, p.pensionEmployee, p.pensionEmployer, p.studentLoan, p.otherDeductions, p.net]),
];

export const contributionRows = (goal: Goal): Rows => [
  ['Date', 'Put in', 'Note'],
  ...[...goal.contributions].sort((a, b) => b.date.localeCompare(a.date)).map(c => [c.date, c.amount, c.note ?? '']),
];

export function exportRows(what: ExportKey, period: Pick<Period, 'from' | 'to'>, data: ExportData): Rows {
  const inside = (date: string) => (!period.from || date.slice(0, 10) >= period.from) && (!period.to || date.slice(0, 10) <= period.to);
  const newest = <T>(rows: readonly T[], date: (row: T) => string): T[] => rows.filter(row => inside(date(row))).sort((a, b) => date(b).localeCompare(date(a)));
  switch (what) {
    case 'payments': return paymentRows(newest(data.payments, tx => tx.date), data.splits, data.accounts, data.goals);
    case 'payslips': return payslipRows(newest(data.payslips, p => p.payDate));
    case 'worth': return [['Date', 'Net worth'], ...newest(data.worth, w => w.capturedOn).map(w => [w.capturedOn, w.netWorth])];
    case 'bills': return billRows(data.bills, data.accounts);
    case 'accounts': return [
      ['Name', 'Kind', 'Bank', 'Balance', 'Credit limit', 'Interest %', 'Yearly fee', 'Opened', 'Closed'],
      ...data.accounts.map(a => [a.name, a.type, a.issuer, a.balance, a.creditLimit, a.interestRate, a.annualFee, a.openedOn ?? '', a.closedOn ?? '']),
    ];
    case 'goals': return [
      ['Name', 'Saved', 'Target', 'Each month', 'Started', 'Target date', 'Status'],
      ...data.goals.map(g => [g.name, g.currentAmount, g.targetAmount, g.monthlyContribution ?? 0, g.startDate ?? '', g.targetDate, g.status ?? 'active']),
    ];
    case 'debts': return [
      ['Name', 'Kind', 'Lender', 'Balance', 'Borrowed', 'Interest %', 'Each month', 'Started'],
      ...data.debts.map(d => [d.name, d.type, d.lender, d.balance, d.originalAmount, rateInForce(d.ratePeriods, d.interestRate, new Date()), d.minPayment, d.startDate ?? '']),
    ];
  }
}
