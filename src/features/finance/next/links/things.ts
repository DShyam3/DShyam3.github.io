/**
 * Everything in Finance that opens as a card, and what each one touches. Pure: rows in, names and pounds out.
 *
 * A thing is named by a key, `shop:tesco` or `bill:<id>`. Every figure is one another page already
 * shows, taken from the same rows: spending from the ledger with transfers and refunds out, a category
 * from the ledger with split payments as their parts, and a month as Cash flow counts it.
 */

import { forecastBalance, type BalanceForecastInput } from '@/lib/finance/balance-forecast';
import { billFace, billTitle } from '@/lib/finance/bill-face';
import { atThisMonthsPrice, priceOn } from '@/lib/finance/bill-plan';
import { scheduleBills, settledBillIdsForCurrentMonth, weeksThisMonth } from '@/lib/finance/bill-schedule';
import { countsUnder, type Budgets } from '@/lib/finance/budget-carry';
import { monthlyCashFlow, type CashFlowMonth } from '@/lib/finance/cash-flow';
import { expectedRepeats, type ExpectedRepeat } from '@/lib/finance/expected-repeats';
import { clampedMonthDate, projectCardStatements, type CardStatementOccurrence, type CardStatementSummary } from '@/lib/finance/card-statements';
import { addMonths, epochDay } from '@/lib/finance/dates';
import type { UserHoliday } from '@/lib/finance/holiday-core';
import { canonicalMerchantName } from '@/lib/finance/merchant';
import { payeeMark } from '@/lib/finance/payee-mark';
import { shopLabelOf } from '@/lib/finance/merchant-category';
import { dayHeadline, dueOn, expectedOn, moneyDays, type DayExpected, type MoneyCalendarInput, type MoneyDay } from '@/lib/finance/money-calendar';
import type { ReceivedPay } from '@/lib/finance/pay-received';
import { sumPayslips, type Payslip } from '@/lib/finance/payslip';
import { isActiveRecurring, recurringPayments } from '@/lib/finance/recurring-detection';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import { withoutSavings } from '@/lib/finance/savings-payments';
import { planGoals, savedParts } from '@/lib/finance/goal-plan';
import { accountPayInStatus } from '@/lib/finance/pay-in-waiver';
import { formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { monthRange, shopId } from '../spending/activity-model';
import { carryText, leftText } from '../spending/spending-model';
import type { BankAccount, BudgetCategory, Debt, Goal, MockTransaction, RecurringBill } from '../../finance-types';
import { billsThisMonth } from '../../finance-defaults';
import { pathForTab } from '../../surfaces';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { pathForIncome } from '../income/paths';
import { payShare, percentOf, type ShareRow } from '../income/overview-model';
import { monthReview, toCashRows } from '../spending/cash-flow-model';
import { dayLabel } from '../today/today-model';

export const THING_KINDS = ['payment', 'shop', 'category', 'account', 'bill', 'bills', 'goal', 'debt', 'payslip', 'month', 'day', 'safe'] as const;
export type ThingKind = (typeof THING_KINDS)[number];
export type ThingKey = `${ThingKind}:${string}`;

export const keyOf = (kind: ThingKind, id: string): ThingKey => `${kind}:${id}`;

/** Null for anything that is not a key: a card's trail is read back from the browser's history. */
export const splitKey = (key: unknown): { kind: ThingKind; id: string } | null => {
  if (typeof key !== 'string') return null;
  const at = key.indexOf(':');
  const kind = THING_KINDS.find(k => k === key.slice(0, at));
  return kind ? { kind, id: key.slice(at + 1) } : null;
};

const shopNameOf = (tx: Pick<MockTransaction, 'merchant' | 'name'>): string => tx.merchant || tx.name;
export const shopKey = (raw: string): ThingKey => keyOf('shop', shopId(raw));
export const dayKey = (date: string): ThingKey => keyOf('day', date.slice(0, 10));
export const categoryKey = (name: string): ThingKey => keyOf('category', name.trim());

export interface LinkData {
  /** YYYY-MM-DD, local. */
  today: string;
  payments: readonly MockTransaction[];
  /** Payments with transfers out and refunds taken off. */
  ledger: readonly MockTransaction[];
  /** The same money, a split payment as its parts. */
  categoryLedger: readonly (MockTransaction & { partOf?: string })[];
  ownMoney: ReadonlySet<string>;
  /** Payments that paid a card, and which. */
  cardPayments: ReadonlyMap<string, string>;
  /** Cards with a payment sent that their own rows do not show yet, so what they owe is not known. */
  cardsBehind: ReadonlySet<string>;
  /** The bank a payment involves, worn when the money went to no shop. */
  bankOf: (tx: MockTransaction) => string | undefined;
  accounts: readonly BankAccount[];
  bills: readonly RecurringBill[];
  /** False while bills or transfers have not loaded: payments then prove nothing about a bill. */
  billsReady: boolean;
  /** False while transactions failed to load: monthly pay-in progress is then unknown. */
  paymentsReady?: boolean;
  budgetCategories: readonly BudgetCategory[];
  budgets: Budgets;
  goals: readonly Goal[];
  debts: readonly Debt[];
  payslips: readonly Payslip[];
  /** A student loan's part of what each payslip took. */
  loanPayments: (debtId: string) => readonly { date: string; amount: number }[];
  /** Payslip id to the bank payment confirmed as it. */
  payslipPayments: ReadonlyMap<string, string>;
  /** Pay as the bank shows it. */
  received: readonly ReceivedPay[];
  /** When pay comes, and how much a year. */
  pay: BalanceForecastInput['payday'];
  daysOff: readonly UserHoliday[];
  /** Bank holiday date to name. */
  bankHolidays: Readonly<Record<string, string>>;
}

export interface MonthValue {
  month: string;
  value: number;
  /** What that month had to spend. */
  limit?: number;
  /** Whether it went over, where the bar holds more than the limit is for. */
  over?: boolean;
  /** Not paid yet, only expected. */
  expected?: boolean;
}

export interface ThingStat {
  label: string;
  value: string;
  sub?: string;
}

export interface ThingView {
  name: string;
  figure: string;
  /** What the figure is, in a few words. */
  note: string;
  /** The figure is money short, over or owed past its limit. */
  bad?: boolean;
  /** One quiet line under it. */
  more?: string;
  /** Compact stat tiles under the chart (e.g. total paid and tenure on a bill). */
  stats?: ThingStat[];
  /** Twelve months ending with the newest that matters, the chosen one named. */
  bars?: { what: string; months: MonthValue[]; on: string };
  /** Short lists of what a month came down to. `usual` is what the same thing is most months. */
  lists?: { title: string; rows: { thing: ThingKey; name: string; amount: number; note: string; usual?: number }[] }[];
  /** How full: a goal, a debt paid off, a card's limit, a budget. */
  share?: { value: number; of: number; over?: boolean };
  /** Where a payslip's gross went. */
  parts?: (ShareRow & { to?: ThingKey })[];
  links: ThingKey[];
  /** Ids of the payments behind the figure, newest first. */
  payments: string[];
  /** What each payment counts for in the figure, where that can be less than all of it: part of a split, or the rest after a refund. */
  counted?: ReadonlyMap<string, number>;
  /** The page this lives on, already narrowed to it. */
  page: { to: string; label: string };
  /** Another page that says more of it. */
  also?: { to: string; label: string };
}

export interface Brief {
  name: string;
  figure: string;
  /** The owner's own picture for it. */
  emoji?: string;
  /** A category's place in the owner's list of budgets, or its budget's. Its colour goes by this. */
  place?: number;
}

/** The calendar steps eleven months on, and shows a week or so of the one after. */
const AHEAD_DAYS = 400;
const pence = (n: number): number => Math.round(n * 100);
const total = (rows: readonly { amount: number }[]): number => rows.reduce((sum, row) => sum + pence(row.amount), 0) / 100;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** December, or December 2025 for another year. */
export const monthName = (month: string, today: string): string =>
  `${MONTHS[Number(month.slice(5, 7)) - 1] ?? month}${month.slice(0, 4) === today.slice(0, 4) ? '' : ` ${month.slice(0, 4)}`}`;

const newestFirst = (a: MockTransaction, b: MockTransaction): number => b.date.localeCompare(a.date);
const plural = (n: number, one: string): string => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`;
export const formatYearsMonths = (months: number): string => {
  const safe = Math.max(0, Math.floor(months));
  if (safe === 0) return '< 1 month';
  const years = Math.floor(safe / 12);
  const rem = safe % 12;
  if (years === 0) return `${rem} ${rem === 1 ? 'month' : 'months'}`;
  if (rem === 0) return `${years} ${years === 1 ? 'year' : 'years'}`;
  return `${years} ${years === 1 ? 'yr' : 'yrs'} ${rem} ${rem === 1 ? 'mo' : 'mos'}`;
};
export const elapsedMonths = (fromIso: string, toIso: string): number => {
  const [sy, sm, sd] = [Number(fromIso.slice(0, 4)), Number(fromIso.slice(5, 7)), Number(fromIso.slice(8, 10))];
  const [ey, em, ed] = [Number(toIso.slice(0, 4)), Number(toIso.slice(5, 7)), Number(toIso.slice(8, 10))];
  return Math.max(0, (ey - sy) * 12 + (em - sm) - (ed < sd ? 1 : 0));
};
/** Twelve months ending now, or with the last month that had any, and the month to name. */
export const monthBarsData = (
  what: string,
  rows: readonly { date: string; amount: number }[],
  today: string,
  picked?: string,
  limitOf?: (month: string) => number | undefined,
) => {
  const thisMonth = today.slice(0, 7);
  const sums = new Map<string, number>();
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    sums.set(month, (sums.get(month) ?? 0) + pence(row.amount));
  }
  const last = [...sums.keys()].sort().pop();
  const end = picked && picked < addMonths(thisMonth, -11) ? addMonths(picked, 5) : last && last < addMonths(thisMonth, -11) ? last : thisMonth;
  const months = Array.from({ length: 12 }, (_, i) => addMonths(end, i - 11)).map(month => {
    const limit = limitOf?.(month);
    return { month, value: (sums.get(month) ?? 0) / 100, ...(limit !== undefined && { limit }) };
  });
  const on = picked && months.some(m => m.month === picked) ? picked
    : limitOf?.(end) !== undefined ? end : [...months].reverse().find(m => m.value > 0)?.month ?? end;
  return { what, months, on };
};

export const billStats = (paid: readonly MockTransaction[], status: RecurringBill['status'], today: string): ThingStat[] | undefined => {
  if (paid.length === 0) return undefined;
  const sum = money(total(paid));
  const count = plural(paid.length, 'payment');
  let firstIso = paid[0]!.date.slice(0, 10);
  let lastIso = firstIso;
  for (const row of paid) {
    const day = row.date.slice(0, 10);
    if (day < firstIso) firstIso = day;
    if (day > lastIso) lastIso = day;
  }
  const firstLabel = formatMonthYear(firstIso);
  const lastLabel = formatMonthYear(lastIso);
  if (!status || status === 'active') {
    return [
      { label: 'Paid so far', value: sum, sub: count },
      { label: 'Had for', value: formatYearsMonths(elapsedMonths(firstIso, today)), sub: `Since ${firstLabel}` },
    ];
  }
  const second: ThingStat = paid.length === 1
    ? { label: 'Paid on', value: firstLabel }
    : {
      label: status === 'dismissed' ? 'Span' : 'Paid for',
      value: formatYearsMonths(elapsedMonths(firstIso, lastIso)),
      sub: firstLabel === lastLabel ? firstLabel : `${firstLabel}–${lastLabel}`,
    };
  return [{ label: 'Paid in all', value: sum, sub: count }, second];
};
const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
  const list = map.get(key);
  if (list) list.push(value); else map.set(key, [value]);
};
/** A name without its punctuation, so "sainsburys" finds Sainsbury's. */
const plain = (name: string): string => name.toLowerCase().replace(/['\u2019`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const lower = (name: string | null | undefined): string => (name ?? '').trim().toLowerCase();
const words = (name: string | null | undefined): string => lower(name).replace(/[^a-z0-9]+/g, ' ').trim();
/** Whole pounds for anything large enough that pence are noise. */
export const money = (amount: number): string =>
  `${amount < 0 ? '−' : ''}${Math.abs(amount) >= 1000 ? formatWholeGBP(Math.abs(amount)) : formatGBP(Math.abs(amount))}`;

/** The keys of `rows` that hold the most money, largest first. */
const biggest = <T extends { amount: number }>(rows: readonly T[], keyFor: (row: T) => string, limit: number): string[] => {
  const sums = new Map<string, number>();
  for (const row of rows) if (row.amount > 0) sums.set(keyFor(row), (sums.get(keyFor(row)) ?? 0) + pence(row.amount));
  return [...sums].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([key]) => key);
};

/** Which bills are settled this month, and the date each is next due, or was missed. */
export function billState(bills: readonly RecurringBill[], ledger: readonly MockTransaction[], today: string, ready: boolean) {
  const evidence = new Map((ready ? bills : []).flatMap(bill => {
    const paid = recurringPayments(ledger, bill, today);
    return paid.length > 0 ? [[bill.id, paid.map(tx => tx.date)] as const] : [];
  }));
  const from = `${today.slice(0, 7)}-01`;
  const { occurrences } = scheduleBills(bills, from, `${addMonths(today.slice(0, 7), 13)}-01`, today, evidence);
  const nextDue = new Map<string, string>();
  for (const { billId, date, status } of occurrences) {
    if ((status === 'overdue' || status === 'due') && !nextDue.has(billId)) nextDue.set(billId, date);
  }
  return { settled: settledBillIdsForCurrentMonth(bills, today, evidence), nextDue, evidence };
}

export interface Links {
  /** Null when the thing is gone, or never was. */
  brief: (key: string) => Brief | null;
  /** `month` picks one of the bars; the figure and the payments follow it. */
  view: (key: string, month?: string) => ThingView | null;
  /** Things by name, best match first. */
  find: (query: string, limit?: number) => ThingKey[];
  payment: (id: string) => MockTransaction | undefined;
  /** What each day in a range holds. Reaches a year ahead. */
  days: (from: string, to: string) => MoneyDay[];
  /** What repeats with no bill to say so. */
  repeats: () => readonly ExpectedRepeat[];
  /** The date a bill is next due, or was missed. */
  due: (billId: string) => string | undefined;
  /** What a logo is looked up by: a shop's bank text, a bill's provider, an account's bank. */
  mark: (key: string) => string | null;
  /** What the picture of a payment, or of a shop's newest one, needs beside its name. */
  money: (key: string) => { ownMoney: boolean; bank?: string };
}

/** A repeat wears its newest payment's mark, and a card repayment the card's. */
export const repeatKey = (item: DayExpected): ThingKey => (item.cardId === undefined ? keyOf('payment', item.paymentId) : keyOf('account', item.cardId));

const dueWords = (day: MoneyDay) => (dueOn(day) === 0 ? 'expected' : expectedOn(day) === 0 ? 'due' : 'due or expected');
/** A day's headline in words. */
const dayLine = (day: MoneyDay): Pick<ThingView, 'figure' | 'note'> | null => {
  const head = dayHeadline(day);
  if (!head) return null;
  const { kind, amount } = head;
  return {
    figure: `${kind === 'pay' || kind === 'in' ? '+' : ''}${money(amount)}`,
    note: kind === 'due'
      ? dueWords(day)
      : kind === 'card'
        ? (day.expected.some(e => e.cardBasis === 'statement') ? 'card statement due' : 'card payment expected')
        : kind === 'pay' && !day.pay!.landed ? 'pay expected' : kind,
  };
};

export function buildLinks(data: LinkData): Links {
  const { today } = data;
  const thisMonth = today.slice(0, 7);
  const bills = data.bills.filter(isActiveRecurring);
  const { settled, nextDue, evidence } = billState(bills, data.ledger, today, data.billsReady);
  const paymentById = new Map(data.payments.map(tx => [tx.id, tx]));
  const accountById = new Map(data.accounts.map(a => [a.id, a]));
  // Index all bills (including stopped and dismissed) so their cards and payment history can still be opened.
  const billById = new Map(data.bills.map(b => [b.id, b]));
  const billMarks = new Map<string, string>();
  const billMark = (bill: RecurringBill): string => {
    const cached = billMarks.get(bill.id);
    if (cached !== undefined) return cached;
    const picked = [bill.provider, bill.name].find(candidate => candidate && payeeMark(candidate).kind === 'brand');
    const latest = !picked && data.billsReady ? recurringPayments(data.ledger, bill, today)[0] : undefined;
    const fromPayment = latest ? shopNameOf(latest) : '';
    const resolved = picked ?? (fromPayment && payeeMark(fromPayment).kind === 'brand' ? fromPayment : (bill.provider || billFace(bill).company));
    billMarks.set(bill.id, resolved);
    return resolved;
  };
  const goalById = new Map(data.goals.map(g => [g.id, g]));
  const goalPlan = planGoals(data.goals, savedParts(data.goals), 600);
  const debtById = new Map(data.debts.map(d => [d.id, d]));
  const payslipById = new Map(data.payslips.map(p => [p.id, p]));
  const payslipOfPayment = new Map([...data.payslipPayments].map(([slip, tx]) => [tx, slip]));
  const accountOf = (tx: MockTransaction): string => tx.bankAccountId || tx.accountId || '';

  // Bank text to shop, worked out once a spelling: a ledger repeats the same few hundred.
  const slugs = new Map<string, string>();
  const slugOf = (raw: string): string => {
    let slug = slugs.get(raw);
    if (slug === undefined) slugs.set(raw, slug = shopId(raw));
    return slug;
  };

  // Money out only: an employer that pays in is not a shop.
  const spending = data.ledger.filter(tx => tx.amount > 0 && tx.date.slice(0, 10) <= today).sort(newestFirst);
  const shops = new Map<string, MockTransaction[]>();
  const spentFrom = new Map<string, MockTransaction[]>();
  for (const tx of spending) {
    const text = shopNameOf(tx).trim();
    if (text) push(shops, slugOf(text), tx);
    push(spentFrom, accountOf(tx), tx);
  }
  const nameFor = (tx: MockTransaction): string => (isUncategorisedTransaction(tx) ? '' : tx.category.trim());
  const filed = new Map<string, (MockTransaction & { partOf?: string })[]>();
  const spelling = new Map<string, string>();
  for (const tx of [...data.categoryLedger].filter(row => row.amount > 0 && row.date.slice(0, 10) <= today).sort(newestFirst)) {
    // No category at all is Other, which can have a budget. The bank's old buckets are no category anyone picked.
    const name = nameFor(tx) || (tx.category?.trim() ? '' : countsUnder(tx.category));
    if (!name) continue;
    push(filed, lower(name), tx);
    if (!spelling.has(lower(name))) spelling.set(lower(name), name);
  }

  /** A budget group with the lines inside it, or one line, or a plain name. Only a group has a budget: Budget sets none on a line. */
  const categoryOf = (id: string) => {
    const group = data.budgetCategories.find(b => lower(b.name) === lower(id));
    if (group) return { id: group.id, name: group.name, emoji: group.emoji, names: data.budgets.namesOf(group.id), items: group.items, group: null };
    const parent = data.budgetCategories.find(b => b.id === data.budgets.ownerOf(id));
    const item = parent?.items.find(i => lower(i.name) === lower(id));
    if (parent && item) return { id: null, name: item.name, emoji: item.emoji || parent.emoji, names: [item.name], items: [], group: parent };
    const name = spelling.get(lower(id));
    return name ? { id: null, name, emoji: undefined, names: [name], items: [], group: null } : null;
  };
  const rowsIn = (names: readonly string[]) => [...new Set(names.map(lower))].flatMap(name => filed.get(name) ?? []).sort(newestFirst);

  let cash: Map<string, CashFlowMonth> | null = null;
  const cashMonth = (month: string): CashFlowMonth | undefined => {
    if (!cash) {
      const first = data.payments.reduce((min, tx) => (tx.date.slice(0, 7) < min ? tx.date.slice(0, 7) : min), thisMonth);
      cash = new Map(monthlyCashFlow(toCashRows(data.categoryLedger), first, thisMonth, thisMonth).map(m => [m.key, m]));
    }
    return cash.get(month);
  };

  let found: readonly ExpectedRepeat[] | null = null;
  // Until bills and transfers are here, a bill's own payments and money between accounts would read as repeats.
  const repeats = () => (found ??= !data.billsReady ? [] : expectedRepeats({
    today, payments: data.payments, ownMoney: data.ownMoney, cardPayments: data.cardPayments, accounts: data.accounts, bills: data.bills,
    paid: new Map(bills.map(bill => [bill.id, recurringPayments(data.ledger, bill, today)])),
  }));

  let cardPlan: { occurrences: CardStatementOccurrence[]; summaries: Map<string, CardStatementSummary> } | null = null;
  const cardStatements = () => {
    if (cardPlan) return cardPlan;
    const occurrences: CardStatementOccurrence[] = [];
    const summaries = new Map<string, CardStatementSummary>();
    if (!data.billsReady) return (cardPlan = { occurrences, summaries });
    const horizonEnd = clampedMonthDate(addMonths(thisMonth, 13), 31);
    const repeatDueDay = new Map(repeats().filter(r => r.cardId).map(r => [r.cardId!, r.bill.dueDate]));
    const billedCards = new Set(bills.map(b => b.paysAccountId).filter((id): id is string => Boolean(id)));
    for (const card of data.accounts) {
      if (card.type !== 'credit' || card.closedOn) continue;
      const repayments = data.payments.filter(tx => data.cardPayments.get(tx.id) === card.id);
      const hasBill = billedCards.has(card.id)
        || bills.some(b => recurringPayments(repayments.map(tx => ({ ...tx, category: '', providerCategory: undefined })), b, today).length > 0);
      const projected = projectCardStatements({
        card,
        today,
        from: today,
        to: horizonEnd,
        allPayments: data.payments,
        repayments,
        ownMoney: data.ownMoney,
        historicalDueDay: repeatDueDay.get(card.id) ?? null,
        isBehind: data.cardsBehind.has(card.id),
        bankHolidays: data.bankHolidays,
      });
      summaries.set(card.id, projected.summary);
      if (!hasBill) occurrences.push(...projected.occurrences);
    }
    return (cardPlan = { occurrences, summaries });
  };

  let calendar: MoneyCalendarInput | null = null;
  const days = (from: string, to: string): MoneyDay[] => {
    // Bills that have not loaded would all look late, and what is left would look like more.
    const known = data.billsReady ? bills : [];
    calendar ??= {
      today, evidence, bills: known, repeats: repeats(), cardStatements: cardStatements().occurrences, owed: new Map(data.accounts.filter(a => !data.cardsBehind.has(a.id)).map(a => [a.id, Math.max(0, -a.balance)])), ledger: data.ledger, payslips: data.payslips, received: data.received, paySchedule: data.pay.schedule, daysOff: data.daysOff, bankHolidays: data.bankHolidays,
      forecast: forecastBalance({ today, days: AHEAD_DAYS, accounts: data.billsReady ? data.accounts : [], bills: known, evidence, transactions: data.ledger, payday: data.pay }),
    };
    return moneyDays(from, to, calendar);
  };
  const daysSeen = new Map<string, MoneyDay | undefined>();
  const dayOn = (date: string): MoneyDay | undefined => {
    if (!daysSeen.has(date)) daysSeen.set(date, days(date, date)[0]);
    return daysSeen.get(date);
  };

  const billCategory = (bill: RecurringBill): string | undefined => {
    const item = bill.linkedBudgetItemId ? data.budgetCategories.flatMap(b => b.items).find(i => i.id === bill.linkedBudgetItemId) : undefined;
    return item?.name ?? bill.category;
  };
  const billSlug = (bill: RecurringBill): string => slugOf(bill.provider || bill.name);
  const billsAt = (slug: string) => bills.filter(b => billSlug(b) === slug || slugOf(b.name) === slug);
  /** Last week's payment says nothing about this week's, so a weekly bill goes by its next date. */
  const isPaid = (bill: RecurringBill): boolean => settled.has(bill.id) && bill.frequency !== 'weekly';
  const dueText = (bill: RecurringBill): string => {
    if (isPaid(bill)) return 'paid';
    const due = nextDue.get(bill.id);
    return !due ? bill.frequency : due < today ? `late, was due ${formatDayMonth(due)}` : due === today ? 'due today' : `due ${formatDayMonth(due)}`;
  };
  /** A loan and the bill that repays it share a name, or a provider. */
  const billForDebt = (debt: Debt) => {
    const names = [debt.name, debt.lender].map(words).filter(Boolean);
    return bills.find(b => [b.name, b.provider].map(words).some(n => n !== '' && names.includes(n)));
  };
  const isStudent = (debt: Debt) => debt.type === 'student' || debt.repaymentType === 'income_contingent';

  /** The newest month drawn: a month too old for the last twelve has others either side of it. */
  const around = (month: string) => (month < addMonths(thisMonth, -11) ? addMonths(month, 5) : thisMonth);
  const bars = (what: string, rows: readonly { date: string; amount: number }[], picked?: string, limitOf?: (month: string) => number | undefined) =>
    monthBarsData(what, rows, today, picked, limitOf);
  const inMonth = <T extends { date: string }>(rows: readonly T[], month: string) => rows.filter(row => row.date.startsWith(month));
  const ids = (rows: readonly (MockTransaction & { partOf?: string })[]) => [...new Set(rows.map(tx => tx.partOf ?? tx.id))];
  const countedIn = (rows: readonly (MockTransaction & { partOf?: string })[]) => {
    const sums = new Map<string, number>();
    for (const tx of rows) sums.set(tx.partOf ?? tx.id, (sums.get(tx.partOf ?? tx.id) ?? 0) + pence(tx.amount));
    return new Map([...sums].map(([id, sum]) => [id, sum / 100] as const));
  };
  const inMonthOf = (date: string) => { const { from, to } = monthRange(date.slice(0, 7)); return { from, to }; };
  const activity = (params: Record<string, string>) => `${pathForTab('transactions')}?${new URLSearchParams(params)}`;

  const brief = (key: string): Brief | null => {
    const at = splitKey(key);
    if (!at) return null;
    const { kind, id } = at;
    switch (kind) {
      case 'payment': {
        const tx = paymentById.get(id);
        return tx ? { name: canonicalMerchantName(shopNameOf(tx)), figure: `${tx.amount < 0 ? '+' : ''}${formatGBP(Math.abs(tx.amount))}` } : null;
      }
      case 'shop': {
        const rows = shops.get(id);
        if (!rows) return null;
        const now = inMonth(rows, thisMonth);
        return { name: shopLabelOf(shopNameOf(rows[0]!)), figure: now.length ? `${money(total(now))} this month` : `last ${formatDayMonth(rows[0]!.date, { withYear: rows[0]!.date.slice(0, 4) !== today.slice(0, 4) })}` };
      }
      case 'category': {
        const category = categoryOf(id);
        if (!category) return null;
        const place = data.budgetCategories.findIndex(b => b.id === (category.id ?? category.group?.id));
        return { name: category.name, emoji: category.emoji, ...(place >= 0 && { place }), figure: `${money(total(inMonth(rowsIn(category.names), thisMonth)))} this month` };
      }
      case 'account': {
        const account = accountById.get(id);
        return account ? { name: account.name, figure: money(account.balance) } : null;
      }
      case 'bill': {
        const bill = billById.get(id);
        if (!bill) return null;
        if (bill.status === 'inactive') return { name: billTitle(bill), figure: `${formatGBP(priceOn(bill, today))}, used to pay` };
        if (bill.status === 'dismissed') return { name: billTitle(bill), figure: 'not recurring' };
        return { name: billTitle(bill), figure: `${formatGBP(priceOn(bill, today))}, ${dueText(bill)}` };
      }
      case 'bills': return bills.length ? { name: 'All bills', figure: plural(bills.length, 'bill') } : null;
      case 'goal': {
        const goal = goalById.get(id);
        return goal ? { name: goal.name, emoji: goal.emoji, figure: `${percentOf(goal.currentAmount, goal.targetAmount) ?? 0}% there` } : null;
      }
      case 'debt': {
        const debt = debtById.get(id);
        return debt ? { name: debt.name, figure: `${money(debt.balance)} to go` } : null;
      }
      case 'payslip': {
        const slip = payslipById.get(id);
        return slip ? { name: `${monthName(slip.payDate.slice(0, 7), today)} pay`, figure: money(slip.net) } : null;
      }
      case 'month': {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(id)) return null;
        const month = cashMonth(id);
        return month ? { name: monthName(id, today), figure: `${money(Math.abs(month.net))} ${month.net < 0 ? 'overspent' : 'kept'}` } : null;
      }
      case 'day': {
        if (epochDay(id) === undefined) return null;
        const day = dayOn(id)!;
        const line = dayLine(day);
        return { name: dayLabel(id, today), figure: line ? `${line.figure} ${line.note}` : id <= today ? 'nothing spent' : 'nothing due' };
      }
      case 'safe': return { name: 'Safe to spend', figure: '' };
    }
  };

  /** Only what still exists, once each, and never the thing itself. */
  const links = (self: ThingKey, keys: readonly (ThingKey | undefined | false | '')[], limit = 6): ThingKey[] =>
    [...new Set(keys)].filter((key): key is ThingKey => Boolean(key) && key !== self && brief(key as string) !== null).slice(0, limit);

  const view = (key: string, picked?: string): ThingView | null => {
    const at = splitKey(key);
    const head = brief(key);
    if (!at || !head) return null;
    const { kind, id } = at;
    const self = keyOf(kind, id);
    const { name } = head;
    switch (kind) {
      case 'payment': {
        const tx = paymentById.get(id)!;
        const parts = data.categoryLedger.filter(row => row.partOf === id);
        const bill = bills.find(b => recurringPayments([tx], b, today).length > 0);
        const slip = payslipOfPayment.get(id);
        return {
          name, figure: head.figure,
          note: `${tx.amount < 0 ? 'in' : data.ownMoney.has(id) ? 'moved' : 'paid'} ${formatDayMonth(tx.date, { withYear: tx.date.slice(0, 4) !== today.slice(0, 4) })}`,
          links: links(self, [
            slip && keyOf('payslip', slip),
            keyOf('shop', slugOf(shopNameOf(tx))),
            ...(parts.length ? parts.map(p => categoryKey(p.category)) : [categoryKey(nameFor(tx))]),
            keyOf('account', accountOf(tx)),
            bill && keyOf('bill', bill.id),
            tx.goalId && keyOf('goal', tx.goalId),
            dayKey(tx.date),
            keyOf('month', tx.date.slice(0, 7)),
          ], 8),
          payments: [],
          page: { to: activity({ shop: slugOf(shopNameOf(tx)), ...inMonthOf(tx.date) }), label: 'See it in Spending' },
        };
      }
      case 'shop': {
        const rows = shops.get(id)!;
        const chart = bars('Spent here', rows, picked);
        const now = inMonth(rows, chart.on);
        return {
          name, figure: money(total(now)), note: `in ${monthName(chart.on, today)}, ${plural(now.length, 'payment')}`,
          more: rows.length > now.length ? `${money(total(rows))} since ${monthName(rows[rows.length - 1]!.date.slice(0, 7), today)}, ${formatGBP(total(rows) / rows.length)} a time` : undefined,
          bars: chart,
          links: links(self, [
            ...biggest(rows, tx => nameFor(tx), 3).filter(Boolean).slice(0, 2).map(categoryKey),
            ...billsAt(id).map(b => keyOf('bill', b.id)),
            ...biggest(rows, accountOf, 2).map(a => keyOf('account', a)),
            keyOf('month', chart.on),
          ]),
          payments: ids(now),
          counted: countedIn(now),
          page: { to: activity({ shop: id }), label: `All ${plural(rows.length, 'payment')}` },
        };
      }
      case 'category': {
        const category = categoryOf(id)!;
        const rows = rowsIn(category.names);
        const budgetIn = (month: string) => (category.id ? data.budgets.of(category.id, month) : { amount: 0, carried: 0, total: 0 });
        const chart = bars('Spent', rows, picked, month => (budgetIn(month).amount > 0 ? budgetIn(month).total : undefined));
        const now = inMonth(rows, chart.on);
        const spent = total(now);
        const budget = budgetIn(chart.on);
        const where = `in ${monthName(chart.on, today)}`;
        const recent = now.length ? now : rows;
        return {
          name: category.name, figure: money(spent), bad: budget.amount > 0 && pence(spent) > pence(budget.total),
          note: budget.amount > 0 ? `${where}, ${leftText(spent, budget)}` : where,
          more: carryText(budget) ?? undefined,
          bars: chart,
          links: links(self, [
            category.group && categoryKey(category.group.name),
            ...category.items.filter(i => filed.has(lower(i.name))).map(i => categoryKey(i.name)),
            ...bills.filter(b => category.names.some(n => lower(n) === lower(billCategory(b)))).map(b => keyOf('bill', b.id)).slice(0, 3),
            ...biggest(recent, tx => slugOf(shopNameOf(tx)), 4).map(s => keyOf('shop', s)),
            keyOf('month', chart.on),
          ], 8),
          payments: ids(now),
          counted: countedIn(now),
          page: { to: activity({ ...(category.id ? { group: category.id } : { category: category.name }), ...inMonthOf(chart.on) }), label: 'See it in Spending' },
        };
      }
      case 'account': {
        const account = accountById.get(id)!;
        const rows = spentFrom.get(id) ?? [];
        const all = data.payments.filter(tx => accountOf(tx) === id && tx.date.slice(0, 10) <= today).sort(newestFirst);
        const chart = rows.length ? bars('Spent from here', rows, picked) : undefined;
        const limit = account.type === 'credit' && account.creditLimit ? account.creditLimit : 0;
        const owed = Math.max(0, -account.balance);
        const paidIn = data.payslips.filter(p => accountOf(paymentById.get(data.payslipPayments.get(p.id) ?? '') ?? ({} as MockTransaction)) === id)
          .sort((a, b) => b.payDate.localeCompare(a.payDate))[0];
        const label = { checking: 'current account', savings: 'savings', credit: 'credit card', investment: 'investments' }[account.type];
        const cardSummary = account.type === 'credit' && !account.closedOn ? cardStatements().summaries.get(id) : undefined;
        const statementLine = (() => {
          const next = cardSummary?.next;
          if (!next) return undefined;
          const when = formatDayMonth(next.date, { withYear: next.date.slice(0, 4) !== today.slice(0, 4) });
          const head = next.basis === 'statement' && next.amount !== null
            ? `Statement ${formatGBP(next.amount)}, due ${when}`
            : next.amount !== null
              ? `Next payment est. ${formatGBP(next.amount)} on ${when}`
              : `Next payment expected ${when}`;
          const closedNext = next.basis === 'statement' || next.basis === 'reconstructed';
          const moreCycle = closedNext && cardSummary?.accruedSinceCutOff
            ? `, ${formatGBP(cardSummary.accruedSinceCutOff)} towards next${account.pendingBalance ? ` (${formatGBP(account.pendingBalance)} pending)` : ''}`
            : account.pendingBalance ? `, ${formatGBP(account.pendingBalance)} pending` : '';
          return `${head}${moreCycle}`;
        })();
        const payIn = data.paymentsReady === false ? null : accountPayInStatus(account, data.payments, today);
        const payInLine = payIn
          ? payIn.met
            ? `${formatGBP(payIn.paidIn)} paid in this month${payIn.monthlyFee ? ` · ${formatGBP(payIn.monthlyFee)} fee avoided` : ' · target met'}`
            : `${formatGBP(payIn.paidIn)} of ${formatGBP(payIn.target)} paid in this month${payIn.monthlyFee ? ` to avoid ${formatGBP(payIn.monthlyFee)} fee` : ''}`
          : undefined;
        return {
          name, figure: money(account.balance), bad: limit > 0 && owed > limit,
          note: account.closedOn ? `closed ${formatDayMonth(account.closedOn, { withYear: true })}`
            : limit ? `${percentOf(owed, limit)}% of a ${formatWholeGBP(limit)} limit`
            : account.interestRate ? `${label}, ${account.interestRate}% interest` : label,
          ...(statementLine ? { more: statementLine } : payInLine ? { more: payInLine } : {}),
          ...(limit ? { share: { value: owed, of: limit, over: owed > limit } } : {}),
          bars: chart,
          links: links(self, [
            ...bills.filter(b => b.paysAccountId === id).map(b => keyOf('bill', b.id)),
            paidIn && keyOf('payslip', paidIn.id),
            ...bills.filter(b => b.linkedAccountId === id).sort((a, b) => b.amount - a.amount).slice(0, 3).map(b => keyOf('bill', b.id)),
            ...data.goals.filter(g => g.contributions.some(c => c.bankAccountId === id)).map(g => keyOf('goal', g.id)),
            ...biggest(chart ? inMonth(rows, chart.on) : [], tx => nameFor(tx), 3).filter(Boolean).slice(0, 2).map(categoryKey),
            ...data.accounts.filter(a => a.id !== id && !a.closedOn).slice(0, 2).map(a => keyOf('account', a.id)),
          ], 8),
          payments: ids(chart && picked ? inMonth(rows, chart.on) : all),
          page: all.length ? { to: activity({ account: id, from: '', to: '' }), label: `All ${plural(all.length, 'payment')}` } : { to: pathForTab('accounts'), label: 'Open Accounts' },
        };
      }
      case 'bill': {
        const bill = billById.get(id)!;
        const active = isActiveRecurring(bill);
        const paid = data.billsReady ? recurringPayments(data.ledger, bill, today) : [];
        const chart = paid.length ? bars('Paid', paid, picked) : undefined;
        const category = billCategory(bill);
        const debt = active ? data.debts.find(d => billForDebt(d)?.id === id) : undefined;
        const every = { monthly: 'a month', annually: 'a year', quarterly: 'a quarter', weekly: 'a week' }[bill.frequency];
        const latestAccountId = paid[0] ? accountOf(paid[0]) : '';
        const dismissed = bill.status === 'dismissed';
        const stats = data.billsReady ? billStats(paid, bill.status, today) : undefined;
        return {
          name,
          figure: dismissed ? (paid.length ? money(total(paid)) : '—') : formatGBP(priceOn(bill, today)),
          bad: active && !isPaid(bill) && (nextDue.get(id) ?? today) < today,
          note: dismissed
            ? (paid.length ? 'not recurring, paid in all' : 'not recurring')
            : active ? `${every}, ${dueText(bill)}` : `${every}, used to pay`,
          ...(stats ? { stats } : data.billsReady ? { more: 'No bank payments matched yet' } : {}),
          bars: chart,
          links: links(self, [
            latestAccountId && keyOf('account', latestAccountId),
            bill.linkedAccountId && keyOf('account', bill.linkedAccountId),
            !dismissed && bill.paysAccountId && keyOf('account', bill.paysAccountId),
            debt && keyOf('debt', debt.id),
            keyOf('shop', billSlug(bill)),
            !dismissed && category ? categoryKey(category) : undefined,
            !dismissed && keyOf('bills', 'all'),
          ]),
          payments: ids(chart && picked ? inMonth(paid, chart.on) : paid),
          page: { to: pathForTab('recurrings'), label: 'Open Bills' },
        };
      }
      case 'bills': {
        const month = billsThisMonth(atThisMonthsPrice(bills, today), Number(thisMonth.slice(5)), settled, weeksThisMonth(bills, today, evidence));
        const order = [...bills].sort((a, b) => Number(settled.has(a.id)) - Number(settled.has(b.id))
          || (nextDue.get(a.id) ?? '9').localeCompare(nextDue.get(b.id) ?? '9') || a.name.localeCompare(b.name));
        return {
          name, figure: formatGBP(month.total), note: `in ${monthName(thisMonth, today)}, ${month.left > 0 ? `${formatGBP(month.left)} still to pay` : 'all paid'}`,
          share: { value: month.paid, of: month.total },
          links: links(self, order.map(b => keyOf('bill', b.id)), bills.length),
          payments: [],
          page: { to: pathForTab('recurrings'), label: 'Open Bills' },
        };
      }
      case 'goal': {
        const goal = goalById.get(id)!;
        const months = goal.currentAmount >= goal.targetAmount ? 0 : goalPlan.doneIn.get(id) ?? null;
        const put = goal.contributions.filter(c => c.amount > 0);
        const chart = put.length ? bars('Put in', put, picked) : undefined;
        return {
          name, figure: money(goal.currentAmount),
          note: `of ${money(goal.targetAmount)}, ${months === 0 ? 'done' : goal.status === 'archived' ? 'archived' : months !== null ? `there about ${monthName(addMonths(thisMonth, months), today)}` : (goal.monthlyContribution ?? 0) > 0 ? 'out of reach' : 'nothing going in'}`,
          share: { value: goal.currentAmount, of: goal.targetAmount },
          bars: chart,
          links: links(self, [
            ...goal.contributions.map(c => c.bankAccountId && keyOf('account', c.bankAccountId)),
            ...data.goals.filter(g => g.id !== id && g.status !== 'archived').slice(0, 2).map(g => keyOf('goal', g.id)),
          ]),
          payments: ids(data.payments.filter(tx => tx.goalId === id).sort(newestFirst)),
          page: { to: `${pathForTab('goals')}?goal=${encodeURIComponent(id)}`, label: 'Open Plan' },
        };
      }
      case 'debt': {
        const debt = debtById.get(id)!;
        const student = isStudent(debt);
        const bill = billForDebt(debt);
        const taken = student ? data.loanPayments(id).filter(p => p.amount > 0) : [];
        const newest = [...data.payslips].filter(p => taken.some(t => t.date === p.payDate)).sort((a, b) => b.payDate.localeCompare(a.payDate))[0];
        const paid = debt.originalAmount - debt.balance;
        const chart = student ? bars('Taken from pay', taken, picked) : undefined;
        return {
          name, figure: money(debt.balance),
          note: student ? 'to go, taken from your pay' : debt.minPayment > 0 ? `to go, ${formatGBP(debt.minPayment)} a month` : 'to go',
          // A loan that has grown past what was borrowed has no share paid off to draw.
          ...(debt.originalAmount > 0 && paid >= 0 ? { share: { value: paid, of: debt.originalAmount } } : {}),
          ...(chart?.months.some(m => m.value > 0) ? { bars: chart } : {}),
          links: links(self, [
            newest && keyOf('payslip', newest.id),
            bill && keyOf('bill', bill.id),
            bill?.linkedAccountId && keyOf('account', bill.linkedAccountId),
            ...data.debts.filter(d => d.id !== id).slice(0, 2).map(d => keyOf('debt', d.id)),
          ]),
          payments: bill ? ids(recurringPayments(data.ledger, bill, today)) : [],
          page: student ? { to: pathForTab('student-loan'), label: 'Open Student loan' } : { to: pathForTab('debts'), label: 'Open Debts' },
        };
      }
      case 'payslip': {
        const slip = payslipById.get(id)!;
        const tx = paymentById.get(data.payslipPayments.get(id) ?? '');
        const loan = data.debts.find(d => isStudent(d) && data.loanPayments(d.id).some(p => p.date === slip.payDate && p.amount > 0));
        const pension = data.accounts.find(a => a.type === 'investment' && !a.closedOn && /pension/i.test(a.name));
        const account = tx && accountOf(tx) ? keyOf('account', accountOf(tx)) : undefined;
        const to: Partial<Record<ShareRow['key'], ThingKey>> = { net: account, loan: loan ? keyOf('debt', loan.id) : undefined, pension: pension ? keyOf('account', pension.id) : undefined };
        const byDate = [...data.payslips].sort((a, b) => b.payDate.localeCompare(a.payDate));
        return {
          name, figure: money(slip.net), note: `of ${money(slip.gross)} earned`,
          parts: payShare(sumPayslips([slip])).filter(row => row.amount !== 0).map(row => ({ ...row, to: to[row.key] })),
          links: links(self, [
            tx && keyOf('payment', tx.id),
            account,
            keyOf('month', slip.payDate.slice(0, 7)),
            byDate.find(p => p.payDate < slip.payDate) && keyOf('payslip', byDate.find(p => p.payDate < slip.payDate)!.id),
          ]),
          payments: [],
          page: { to: `${pathForIncome('payslips')}?slip=${encodeURIComponent(id)}`, label: 'Open Payslips' },
        };
      }
      case 'month': {
        const month = cashMonth(id)!;
        const months = Array.from({ length: 12 }, (_, i) => addMonths(around(id), i - 11)).map(m => ({ month: m, value: cashMonth(m)?.net ?? 0 }));
        const kept = percentOf(Math.abs(month.net), month.income);
        // A line of a budget goes under it, as its card counts it.
        const under = (category: string) => { const found = categoryOf(category); return found?.group?.name ?? found?.name ?? category; };
        const putAside = (category: string) => data.budgets.isSavings(categoryOf(under(category))?.id ?? '');
        const review = monthReview(month, Array.from({ length: 12 }, (_, i) => cashMonth(addMonths(id, -i - 1)) ?? []).flat(), under);
        const away = total(month.categories.filter(c => putAside(c.name)));
        const spent = withoutSavings(inMonth(spending, id), data.budgetCategories);
        const usually = (now: number, usual: number | undefined) => {
          const by = usual === undefined ? 0 : Math.round(now - usual);
          return usual === undefined ? undefined : by === 0 ? 'as usual' : `${formatWholeGBP(Math.abs(by))} ${by > 0 ? 'over' : 'under'} usual`;
        };
        const shopRows = biggest(spent, tx => slugOf(shopNameOf(tx)), 3).map(slug => {
          const rows = spent.filter(tx => slugOf(shopNameOf(tx)) === slug);
          return { thing: keyOf('shop', slug), name: shopLabelOf(shopNameOf(rows[0]!)), amount: total(rows), note: plural(rows.length, 'payment') };
        });
        // Less left to sort is no change in spending, and neither is money put away.
        const shown = (category: string) => !isUncategorisedTransaction({ category }) && !putAside(category) && brief(categoryKey(category)) !== null;
        const changed = (review?.changed ?? []).filter(c => shown(c.name)).slice(0, 4).map(c => ({ thing: categoryKey(c.name), name: c.name, amount: c.spent, usual: c.usual, note: usually(c.spent, c.usual)! }));
        const sums = new Map<string, number>();
        for (const c of month.categories) if (shown(c.name)) sums.set(under(c.name), (sums.get(under(c.name)) ?? 0) + pence(c.amount));
        const went = [...sums].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, sum]) => ({ thing: categoryKey(name), name, amount: sum / 100, note: `${percentOf(sum / 100, month.spend) ?? 0}% of what went out` }));
        return {
          name, figure: money(Math.abs(month.net)), bad: month.net < 0,
          note: `${month.net < 0 ? 'more out than in' : `kept${kept === null ? '' : `, ${kept}% of money in`}`}${month.isCurrent ? ' so far' : ''}`,
          bars: { what: 'Kept', months, on: id },
          also: { to: `${pathForTab('cash-flow')}?${new URLSearchParams({ range: 'custom', from: id, to: id })}`, label: 'Cash flow' },
          stats: [
            { label: 'In', value: money(month.income), sub: usually(month.income, review?.usualIn) },
            { label: 'Out', value: money(month.spend), sub: usually(month.spend, review?.usualOut) },
          ],
          more: away > 0 ? `${money(away)} of what went out was put away` : undefined,
          lists: [changed.length > 0 || id === thisMonth ? { title: 'What changed', rows: changed } : { title: 'Where it went', rows: went }, { title: 'Most went to', rows: shopRows }].filter(list => list.rows.length > 0),
          links: links(self, [
            ...data.payslips.filter(p => p.payDate.startsWith(id)).map(p => keyOf('payslip', p.id)),
            id === thisMonth && keyOf('bills', 'all'),
            // Their figures are this month's, which says nothing of another.
            ...(id === thisMonth ? month.categories : []).filter(c => c.name !== 'Other').slice(0, 5).map(c => categoryKey(c.name)),
          ], 8),
          payments: ids(inMonth(spending, id).sort((a, b) => b.amount - a.amount)),
          counted: countedIn(inMonth(spending, id)),
          page: { to: activity({ from: `${id}-01`, to: lastDayOf(id) }), label: `${money(month.spend)} out, see every payment` },
        };
      }
      case 'day': {
        const day = dayOn(id)!;
        const [due, usual] = [dueOn(day), expectedOn(day)];
        const been = id <= today;
        const { pay } = day;
        const mine = day.payments.length;
        const kind = dayHeadline(day)?.kind;
        const line = dayLine(day);
        const spent = `spent${id === today ? ' so far' : ''}, ${plural(mine, 'payment')}`;
        const toPay = due > 0 || usual > 0;
        return {
          name, figure: line?.figure ?? (been ? 'Nothing spent' : 'Nothing due'), note: kind === 'spent' ? spent : line?.note ?? '',
          more: [
            day.bankHoliday,
            day.off?.label,
            kind !== 'spent' && day.out > 0 && `${money(day.out)} ${spent}`,
            kind !== 'late' && kind !== 'due' && kind !== 'expected' && toPay && `${money((Math.round(due * 100) + Math.round(usual * 100)) / 100)} ${dueWords(day)}`,
            pay && kind !== 'pay' && `${money(pay.amount)} pay${pay.landed ? '' : ' expected'}`,
            day.in > 0 && !pay && kind !== 'in' && `${money(day.in)} in`,
            day.left !== null && `${money(day.left)} left after it, before everyday spending`,
          ].filter(Boolean).join(' · ') || undefined,
          links: links(self, [
            pay?.payslipId && keyOf('payslip', pay.payslipId),
            // One the bank shows is a payment below, which leads to its bill.
            ...day.bills.filter(b => !b.paymentId).map(b => keyOf('bill', b.billId)),
            ...day.expected.map(repeatKey),
            keyOf('month', id.slice(0, 7)),
          ], Infinity),
          payments: day.payments,
          counted: countedIn(data.ledger.filter(tx => tx.date.startsWith(id))),
          page: been ? { to: activity({ from: id, to: id }), label: mine > 0 ? `See ${mine === 1 ? 'it' : `all ${mine}`} in Spending` : 'Open Spending' }
            : pay && due === 0 ? { to: pathForIncome(''), label: 'Open Income' } : { to: pathForTab('recurrings'), label: 'Open Bills' },
        };
      }
      case 'safe': return null;
    }
  };

  let everything: { key: ThingKey; name: string; rank: number }[] | null = null;
  const find = (query: string, limit = 6): ThingKey[] => {
    const text = lower(query);
    if (!text) return [];
    if (!everything) {
      const months: string[] = [];
      for (let m = thisMonth; cashMonth(m) && months.length < 36; m = addMonths(m, -1)) months.push(m);
      const categories = new Map([...data.budgetCategories.flatMap(b => [b.name, ...b.items.map(i => i.name)]), ...spelling.values()]
        .filter(name => name.trim()).map(name => [lower(name), name] as const));
      const keys: ThingKey[] = [
        ...[...categories.values()].map(categoryKey),
        ...bills.map(b => keyOf('bill', b.id)),
        ...data.accounts.map(a => keyOf('account', a.id)),
        ...data.goals.map(g => keyOf('goal', g.id)),
        ...data.debts.map(d => keyOf('debt', d.id)),
        ...[...shops].sort((a, b) => b[1].length - a[1].length).map(([slug]) => keyOf('shop', slug)),
        ...months.map(m => keyOf('month', m)),
        ...[...data.payslips].sort((a, b) => b.payDate.localeCompare(a.payDate)).map(p => keyOf('payslip', p.id)),
        keyOf('bills', 'all'),
      ];
      everything = keys.flatMap((key, rank) => {
        const found = brief(key);
        return found ? [{ key, name: plain(found.name), rank }] : [];
      });
    }
    const plainText = plain(query);
    // An amount finds the payments of that size.
    const amount = /^£?\d[\d,]*(\.\d{1,2})?$/.test(text) ? pence(Number(text.replace(/[£,]/g, ''))) : null;
    const sized = amount === null ? [] : [...data.payments].sort(newestFirst).filter(tx => pence(Math.abs(tx.amount)) === amount).map(tx => keyOf('payment', tx.id));
    const score = (name: string): number => (name === plainText ? 0 : name.startsWith(plainText) ? 1 : name.includes(` ${plainText}`) ? 2 : 3);
    const named = !plainText ? [] : everything.filter(item => item.name.includes(plainText)).sort((a, b) => score(a.name) - score(b.name) || a.rank - b.rank).map(item => item.key);
    return [...sized, ...named].slice(0, limit);
  };

  return {
    brief, view, find, days, repeats,
    payment: id => paymentById.get(id),
    due: id => nextDue.get(id),
    money: key => {
      const at = splitKey(key);
      const tx = at?.kind === 'payment' ? paymentById.get(at.id) : at?.kind === 'shop' ? shops.get(at.id)?.[0] : undefined;
      return tx ? { ownMoney: data.ownMoney.has(tx.id), bank: data.bankOf(tx) } : { ownMoney: false };
    },
    mark: key => {
      const at = splitKey(key);
      if (at?.kind === 'shop') { const tx = shops.get(at.id)?.[0]; return tx ? shopNameOf(tx) : null; }
      if (at?.kind === 'payment') { const tx = paymentById.get(at.id); return tx ? shopNameOf(tx) : null; }
      if (at?.kind === 'bill') { const bill = billById.get(at.id); return bill ? billMark(bill) : null; }
      if (at?.kind === 'account') { const account = accountById.get(at.id); return account ? account.issuer || account.name : null; }
      return null;
    },
  };
}

export const lastDayOf = (month: string): string =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
