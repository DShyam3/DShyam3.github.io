/**
 * One list of everything on Today that wants a decision, worst first: alerts,
 * payments to fix, budgets that no longer fit, and things spotted in the
 * ledger. This file only words them and says where each is dealt with; the
 * rules that find them live in lib/finance.
 */
import type { AlertSeverity, FinanceAlert } from '@/lib/finance';
import type { BalanceForecast } from '@/lib/finance/balance-forecast';
import type { BudgetRebalanceProposal } from '@/lib/finance/budget-drift';
import type { DateReminder } from '@/lib/finance/date-reminders';
import { addMonths, epochDay } from '@/lib/finance/dates';
import type { CashFlowMonth } from '@/lib/finance/cash-flow';
import type { FinanceInsight } from '@/lib/finance/insights';
import { canonicalMerchantName } from '@/lib/finance/merchant';
import type { PayInStatus } from '@/lib/finance/pay-in-waiver';
import type { TransactionFix } from '@/lib/finance/tx-fixes';
import { UK_TAX_YEARS, ukTaxYearLabel } from '@/lib/finance/uk-tax-years';
import { formatDayMonth } from '@/lib/format-date';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { CREDIT_PATH, pathForTab } from '../../surfaces';
import type { BankBehind } from '../accounts/accounts-model';
import { pathForIncome } from '../income/paths';
import { keyOf, lastDayOf, monthName, type ThingKey } from '../links/things';
import { monthReview } from '../spending/cash-flow-model';
import { isFixToFiled } from '../spending/review-model';

export interface NeedsYouItem {
  key: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  to: string;
  action: string;
  /** Set when the row can be hidden for good. The others go once their cause does. */
  dismiss?: string;
  /** What it is about, each with a card to open: a goal, a shop, or the payments themselves. */
  things?: ThingKey[];
  /** The card its button opens, over the page in `to`. */
  card?: ThingKey;
}

const BILLS = pathForTab('recurrings');
const SPENDING = pathForTab('transactions');
const REVIEW = pathForTab('review');

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "A", "A and B", "A, B and C". */
const listOf = (names: readonly string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

const lateBy = (goal: { monthsNeeded: number; monthsAvailable: number }) =>
  `Needs about ${plural(goal.monthsNeeded, 'month', 'months')}, has ${goal.monthsAvailable}`;

const fromAlert = (alert: FinanceAlert): Omit<NeedsYouItem, 'key' | 'severity'> | null => {
  switch (alert.code) {
    // The next 14 days show these, on the same page.
    case 'bills_due_soon':
      return null;
    case 'bills_overdue':
      return { title: `${plural(alert.count, 'bill looks', 'bills look')} late`, detail: `${formatGBP(alert.total)} in all`, to: BILLS, action: 'Bills' };
    case 'emergency_fund_short':
      return {
        title: 'Emergency fund is short',
        detail: `${formatGBP(alert.shortfall)} under its ${formatGBP(alert.target)} target${alert.late ? `. ${lateBy(alert.late)}` : ''}`,
        to: pathForTab('goals'),
        action: 'Goals',
        ...(alert.goalId && { things: [keyOf('goal', alert.goalId)] }),
      };
    case 'over_budget':
      return { title: 'Spending is over budget', detail: `${formatGBP(alert.overBy)} past this month's budget`, to: SPENDING, action: 'Spending' };
    case 'no_budget':
      return { title: 'No spending budget set', detail: 'Nothing to measure this month against', to: pathForTab('budget'), action: 'Set one' };
    case 'goal_off_track':
      return { title: `${alert.goalName} will miss its date`, detail: lateBy(alert), to: `${pathForTab('goals')}?goal=${encodeURIComponent(alert.goalId)}`, action: 'Open goal', things: [keyOf('goal', alert.goalId)] };
    case 'costly_debt_beside_cash':
      return {
        title: `${alert.highestAprDebtName} costs more than cash earns`,
        detail: alert.cashRatePercent === null
          ? `${alert.highestAprPercent}% on the debt. About ${formatGBP(alert.annualInterestCovered)} a year in interest on the ${formatGBP(alert.coverable)} your spare cash covers`
          : `${alert.highestAprPercent}% against ${alert.cashRatePercent}%. About ${formatGBP(alert.annualInterestCovered)} a year on the ${formatGBP(alert.coverable)} your spare cash covers`,
        to: pathForTab('debts'),
        action: 'Debts',
      };
    case 'credit_utilisation_high':
      return { title: `Cards are ${alert.utilisationPercent}% used`, detail: `${formatGBP(alert.totalOwed)} of ${formatGBP(alert.totalLimit)}. Highest is ${alert.highestCardName}, ${alert.highestCardPercent}%`, to: CREDIT_PATH, action: 'Cards' };
    case 'unreviewed_transactions':
      return { title: `${plural(alert.count, 'payment', 'payments')} with no category`, detail: 'File them by shop, or accept a guess', to: `${REVIEW}?show=category`, action: 'Sort' };
    case 'credit_scores_due':
      return { title: 'No credit score this month', detail: listOf(alert.bureauNames), to: `${pathForTab('accounts')}?log=scores`, action: 'Log it' };
    case 'people_paid_back':
      return { title: `${plural(alert.count, 'payment', 'payments')} from people to match`, detail: `${formatGBP(alert.total)} that looks like paying you back`, to: pathForIncome('people'), action: 'Match' };
    case 'people_share_open':
      return { title: 'Shared costs still owed to you', detail: `${formatGBP(alert.total)} across ${plural(alert.count, 'payment', 'payments')}`, to: pathForIncome('people'), action: 'People' };
    case 'payslips_to_match':
      return { title: `${plural(alert.count, 'payslip', 'payslips')} to match`, detail: `${formatGBP(alert.total)} found in the bank`, to: pathForIncome('payslips'), action: 'Match' };
    case 'tax_rates_missing':
      return { title: `No ${ukTaxYearLabel(alert.taxYear)} tax rates yet`, detail: `The app uses ${ukTaxYearLabel(UK_TAX_YEARS[UK_TAX_YEARS.length - 1]!)}'s until they are added`, to: pathForIncome('tax-years'), action: 'Rates' };
    case 'tax_code_check': {
      const drift = alert.monthlyDiff === null ? null
        : `${formatGBP(Math.abs(alert.monthlyDiff))} ${alert.monthlyDiff > 0 ? 'more' : 'less'} tax than expected on your latest payslip`;
      return alert.isEmergencyCode
        ? { title: `Tax code ${alert.taxCode} looks like an emergency code`, detail: drift ?? 'Check it with payroll or HMRC', to: pathForIncome('payslips'), action: 'Payslips' }
        : { title: 'Check your tax code', detail: drift ?? `${alert.taxCode || 'None'} set`, to: pathForIncome('payslips'), action: 'Payslips' };
    }
  }
};

const fromInsight = (insight: FinanceInsight): Omit<NeedsYouItem, 'key' | 'severity' | 'dismiss'> => {
  switch (insight.code) {
    case 'duplicate_charge':
      return { title: `${insight.merchantName} charged ${insight.count} times`, detail: `${formatGBP(insight.amount)} each on ${formatDayMonth(insight.date)}`, to: SPENDING, action: 'Check', things: insight.transactionIds.map(id => keyOf('payment', id)) };
    case 'subscription_price_hike':
      return { title: `${insight.merchantName} went up`, detail: `${formatGBP(insight.from)} to ${formatGBP(insight.to)}, +${insight.deltaPercent}%`, to: BILLS, action: 'Bills', things: [keyOf('shop', insight.slug)] };
    case 'annual_renewal_soon':
      return { title: `${insight.merchantName} renews soon`, detail: `${formatGBP(insight.amount)} on ${formatDayMonth(insight.nextExpectedDate)}`, to: BILLS, action: 'Bills', things: [keyOf('shop', insight.slug)] };
    case 'fee_leak':
      return { title: `${formatGBP(insight.total12m)} in bank charges`, detail: `${plural(insight.count, 'currency, interest or bank fee', 'currency, interest and bank fees')} in 12 months`, to: SPENDING, action: 'Check', things: insight.transactionIds.map(id => keyOf('payment', id)) };
  }
};

const fromBanks = (behind: readonly BankBehind[]): NeedsYouItem[] => {
  const [first] = behind;
  if (!first) return [];
  const on = formatDayMonth(first.since);
  return [{
    key: 'banks_behind',
    // Before the bills: one the bank has already taken would be asked about as late.
    severity: 'critical',
    ...(behind.length > 1 ? { title: `${behind.length} banks are out of date`, detail: `${listOf(behind.map(bank => bank.name))}. New payments are missing` }
      : first.why === 'stopped' ? { title: `${first.name} stopped sharing`, detail: `On ${on}. Reconnect it to see new payments` }
      : { title: `${first.name} has not synced`, detail: `Last on ${on}. New payments are missing` }),
    to: pathForTab('accounts'),
    action: 'Accounts',
  }];
};

const fromDate = (date: DateReminder): NeedsYouItem => {
  const when = date.days === 0 ? 'today' : date.days === 1 ? 'tomorrow' : `in ${date.days} days`;
  const on = formatDayMonth(date.on);
  const words = date.kind === 'rate'
    ? { title: `Your ${date.rate}% on ${date.name} ends ${when}`, detail: `${formatGBP(date.owed)} owed, then ${date.then}%`, to: pathForTab('debts'), action: 'Debts', things: [keyOf('debt', date.id)] }
    : date.kind === 'card_fee'
      ? { title: `${date.name}'s yearly fee is due ${when}`, detail: `${formatGBP(date.fee)} on ${on}, a year on from opening`, to: pathForTab('accounts'), action: 'Accounts', things: [keyOf('account', date.id)] }
      : { title: `${date.name} ${date.fee > 0 ? 'renews' : 'runs out'} ${when}`, detail: date.fee > 0 ? `${formatGBP(date.fee)} on ${on}` : `On ${on}`, to: `${pathForTab('accounts')}#memberships`, action: 'Memberships' };
  return { key: date.key, severity: date.kind === 'rate' ? 'warning' : 'info', dismiss: date.key, ...words };
};

/** Card payments take a day or two to reach the bank, and by mid-month last month is old news. */
const READY = { from: 3, until: 14 };

/** Last month, once its payments are in. `cash` ends with it, and `short` is each bank whose payments stop before it does. */
export const monthReady = (cash: readonly CashFlowMonth[], short: readonly { name: string; on: string }[], today: string): NeedsYouItem | null => {
  const day = Number(today.slice(8, 10));
  const month = cash[cash.length - 1];
  if (day < READY.from || day > READY.until || !month || month.key !== addMonths(today.slice(0, 7), -1) || (month.income <= 0 && month.spend <= 0)) return null;
  const review = monthReview(month, cash.slice(0, -1));
  const over = review && Math.round(month.spend - review.usualOut);
  const card = keyOf('month', month.key);
  const name = monthName(month.key, month.key);
  // Put off while a bank is missing, it is still told once it is all in.
  const key = short.length > 0 ? `${card}:nearly` : card;
  return {
    key,
    // Not a warning, but below them all it would be found after it had gone.
    severity: 'warning',
    dismiss: key,
    title: `${name} is ${short.length > 0 ? 'nearly ' : ''}ready`,
    detail: short.length === 1 ? `Nothing from ${short[0]!.name} since ${formatDayMonth(short[0]!.on)}`
      : short.length > 1 ? `${listOf(short.map(bank => bank.name))} stop before it ends`
      : over === null ? 'What came in, and where it went'
      : over === 0 ? 'As much went out as usual'
      : `${formatWholeGBP(Math.abs(over))} ${over > 0 ? 'more' : 'less'} went out than usual`,
    to: `${SPENDING}?${new URLSearchParams({ from: `${month.key}-01`, to: lastDayOf(month.key) })}`,
    action: 'See it',
    things: [card],
    card,
  };
};

const sameName = (name: string) => canonicalMerchantName(name).toLowerCase();

/** Below zero this soon comes before everything but pay. */
const SOON_DAYS = 14;

const fromForecast = (forecast: BalanceForecast | null, today: string): NeedsYouItem[] => {
  // With no pay in it, every forecast ends below zero.
  if (forecast?.available !== true || !forecast.payModelled || !forecast.firstBelowZero) return [];
  const { firstBelowZero: first, lowest } = forecast;
  return [{
    key: 'below_zero',
    severity: epochDay(first)! - epochDay(today)! <= SOON_DAYS ? 'critical' : 'warning',
    title: forecast.startBalance < 0 ? 'Current accounts are below zero' : `Current accounts go below zero ${first === today ? 'today' : `on ${formatDayMonth(first)}`}`,
    detail: `As low as ${formatGBP(lowest.balance)} on ${formatDayMonth(lowest.date)}, before everyday spending`,
    to: pathForTab('forecast'),
    action: 'See why',
  }];
};

const fromPayIn = (status: PayInStatus): NeedsYouItem => {
  const when = status.daysLeft === 0 ? 'last day of the month' : `${plural(status.daysLeft, 'day', 'days')} left`;
  const title = status.paidIn > 0
    ? `Pay ${formatGBP(status.remaining)} more into ${status.accountName}`
    : `Pay ${formatGBP(status.target)} into ${status.accountName}`;
  const detail = status.monthlyFee
    ? `To avoid the ${formatGBP(status.monthlyFee)} monthly fee${status.paidIn > 0 ? ` (${formatGBP(status.paidIn)} paid in so far)` : ''} · ${when}`
    : `${status.paidIn > 0 ? `${formatGBP(status.paidIn)} of ${formatGBP(status.target)} paid in this month` : 'Monthly pay-in target'} · ${when}`;
  return {
    key: `payin:${status.accountId}:${status.month}`,
    severity: status.daysLeft < 5 ? 'critical' : 'warning',
    title,
    detail,
    to: pathForTab('accounts'),
    action: 'Account',
    things: [keyOf('account', status.accountId)],
  };
};

const ORDER: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 };

export const needsYou = ({ alerts, fixes: suggested, rebalance, insights, asksBills, behind, forecast, today, month = null, dates = [], payIns = [], dismissed }: {
  alerts: readonly FinanceAlert[];
  fixes: readonly TransactionFix[];
  rebalance: BudgetRebalanceProposal | null;
  insights: readonly FinanceInsight[];
  /** Late bills are asked about one by one, so they need no line here. */
  asksBills: boolean;
  behind: readonly BankBehind[];
  /** Null while there is no figure to trust. */
  forecast: BalanceForecast | null;
  today: string;
  /** From `monthReady`. */
  month?: NeedsYouItem | null;
  /** From `dateReminders`, those already put off included. */
  dates?: readonly DateReminder[];
  /** Open current accounts that still need monthly pay-in to waive a fee. */
  payIns?: readonly PayInStatus[];
  dismissed?: ReadonlySet<string>;
}): NeedsYouItem[] => {
  const items: NeedsYouItem[] = [...fromForecast(forecast, today), ...fromBanks(behind), ...(month && !dismissed?.has(month.key) ? [month] : []), ...payIns.map(fromPayIn), ...dates.filter(date => !dismissed?.has(date.key)).map(fromDate)];
  // A renewal with its date typed is not also guessed at from payments, put off or not.
  const dated = new Set(dates.filter(date => date.kind !== 'rate').map(date => sameName(date.name)));
  // A payment nobody filed is already counted by its alert.
  const fixes = suggested.filter(isFixToFiled);
  for (const alert of alerts) {
    if (alert.code === 'bills_overdue' && asksBills) continue;
    const words = fromAlert(alert);
    // One alert of each kind exists at a time, bar goals.
    if (words) items.push({ key: alert.code === 'goal_off_track' ? `goal:${alert.goalId}` : alert.code, severity: alert.severity, ...words });
  }
  if (fixes.length > 0) {
    const refunds = fixes.filter(fix => fix.kind === 'refund_match').length;
    const categories = fixes.length - refunds;
    items.push({
      key: 'fixes',
      severity: 'warning',
      title: `${plural(fixes.length, 'payment', 'payments')} to fix`,
      detail: listOf([
        ...(refunds ? [plural(refunds, 'refund to match', 'refunds to match')] : []),
        ...(categories ? [plural(categories, 'category to change', 'categories to change')] : []),
      ]),
      to: `${REVIEW}?show=fixes`,
      action: 'Review',
    });
  }
  if (rebalance && rebalance.suggestions.length > 0) {
    const [first] = rebalance.suggestions;
    items.push({
      key: rebalance.fingerprint,
      severity: 'info',
      title: rebalance.suggestions.length === 1
        ? `${first.categoryName} budget looks ${first.direction === 'up' ? 'low' : 'high'}`
        : `${rebalance.suggestions.length} budgets no longer fit`,
      detail: rebalance.suggestions.length === 1
        ? `${formatGBP(first.threeMonthAvg)} a month lately, ${formatGBP(first.currentBudget)} set`
        : listOf(rebalance.suggestions.map(s => s.categoryName)),
      to: pathForTab('budget'),
      action: 'Budget',
    });
  }
  for (const insight of insights) {
    if (insight.code === 'annual_renewal_soon' && dated.has(sameName(insight.merchantName))) continue;
    items.push({ key: insight.fingerprint, severity: insight.severity, dismiss: insight.fingerprint, ...fromInsight(insight) });
  }
  // Array sort is stable, so each severity keeps the order above.
  return items.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
};
