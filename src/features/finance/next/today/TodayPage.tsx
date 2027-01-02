import { useMemo } from 'react';
import { atThisMonthsPrice } from '@/lib/finance/bill-plan';
import { evidenceOf, settledBillIdsForCurrentMonth, weeksThisMonth } from '@/lib/finance/bill-schedule';
import { monthlyCashFlow } from '@/lib/finance/cash-flow';
import { deriveFinanceChangeSummary } from '@/lib/finance/change-summary';
import { cardLimits } from '@/lib/finance/credit-health';
import { billPaymentsIn, billsGone, monthMoney } from '@/lib/finance/month-money';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import type { MockTransaction, TrueLayerConnection } from '../../finance-types';
import { billsThisMonth, isDueThisMonth } from '../../finance-defaults';
import { useFinanceTotals } from '../../useFinanceTotals';
import { useEverydayLedger, useSpendingLedger } from '../../useSpendingLedger';
import { MoneyCalendar } from '../calendar/MoneyCalendar';
import { STACK } from '../ui';
import { categoryKey, keyOf } from '../links/things';
import { toCashRows } from '../spending/cash-flow-model';
import type { ReviewLists } from '../spending/useReviewLists';
import { Dial } from './Dial';
import { Limits } from './Limits';
import { MonthFlow } from './MonthFlow';
import { NeedsYou } from './NeedsYou';
import { limitRows } from './today-model';
import { useNeedsYou } from './useNeedsYou';
import { useSafeToSpend } from './useSafeToSpend';

/** Today: what is safe to spend, one question at a time, where the month's money goes, and every day of it. */
export default function TodayPage({ review, connections }: { review: ReviewLists; connections: readonly TrueLayerConnection[] | undefined }) {
  const { bankAccounts, goals, recurrings, unloaded } = useFinanceData();
  const { categoryLedger, exclusionsUnreliable } = useSpendingLedger();
  const everydayLedger = useEverydayLedger();
  const { currentMonth, spendingBudget } = useFinanceTotals();
  // One forecast for the page: every card below shares its bank matches.
  const spend = useSafeToSpend();
  const { forecast, payments, today, notReady, safe, why } = spend;
  const noMonth = notReady ?? (unloaded.includes('goals') ? 'Goals did not load' : unloaded.includes('budget_categories') ? 'Your budget did not load' : null);
  const month = today.slice(0, 7);
  const { items, asks } = useNeedsYou(review, connections, spend);
  const [settled, weeks] = useMemo(() => {
    const seen = evidenceOf(payments);
    return [settledBillIdsForCurrentMonth(recurrings, today, seen), weeksThisMonth(recurrings, today, seen)] as const;
  }, [recurrings, today, payments]);
  const flow = useMemo(() => {
    // Repaying a card settles spending already counted when it was spent.
    const bills = atThisMonthsPrice(recurrings.filter(bill => !bill.paysAccountId), today);
    const soFar = (tx: MockTransaction) => tx.date.slice(0, 10) <= today;
    const [cash] = monthlyCashFlow(toCashRows(categoryLedger.filter(soFar)), month, month, month);
    const paid = billPaymentsIn(month, everydayLedger, bills, today);
    const [everyday] = monthlyCashFlow(toCashRows(everydayLedger.filter(tx => soFar(tx) && !paid.has(tx.id))), month, month, month);
    const spent = deriveFinanceChangeSummary(everydayLedger, today).current.spending;
    const dueNow = bills.filter(bill => isDueThisMonth(bill, currentMonth));
    return {
      money: monthMoney({
        today, forecast, goals,
        landed: cash?.income ?? 0,
        spent,
        billsSeen: [...paid.values()].reduce((sum, { amount }) => sum + amount, 0),
        bills: { gone: billsGone(paid, dueNow.filter(bill => settled.has(bill.id)), weeks), left: billsThisMonth(bills, currentMonth, settled, weeks).left },
        // Spending with no budget uses none of it up.
        budget: spendingBudget.amount > 0 ? spendingBudget.total + Math.max(0, spent - spendingBudget.spent) : 0,
      }),
      faces: {
        bills: dueNow
          .map(bill => ({ thing: keyOf('bill', bill.id), done: (weeks.get(bill.id)?.left ?? 0) === 0 && settled.has(bill.id) }))
          .sort((a, b) => Number(a.done) - Number(b.done)),
        spending: (everyday?.categories ?? []).filter(c => c.name !== 'Other').map(c => ({ thing: categoryKey(c.name) })),
        goals: goals.filter(goal => goal.status !== 'archived').map(goal => ({ thing: keyOf('goal', goal.id) })),
      },
    };
  }, [categoryLedger, everydayLedger, recurrings, currentMonth, settled, weeks, forecast, goals, spendingBudget, today, month]);

  return (
    <div className={cn(STACK, 'relative')}>
      {exclusionsUnreliable && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Transfers did not load, so there are no figures to trust yet.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 lg:gap-6 [@container(min-width:56rem)]:grid-cols-[20rem_minmax(0,1fr)]">
        {/* The dial is the tall one, so the other two stack beside it. */}
        <div className="flex min-w-0 flex-col [@container(min-width:56rem)]:row-span-2">
          <Dial safe={safe} why={why} today={today}>
            {/* Own money counted as spending would eat into the budget. An account list that did not load would hide a card. */}
            <Limits rows={limitRows(noMonth || exclusionsUnreliable ? null : spendingBudget, cardLimits(unloaded.includes('bank_accounts') ? [] : bankAccounts))} />
          </Dial>
        </div>
        <NeedsYou
          items={items}
          bills={asks}
          review={review}
          today={today}
          incomplete={unloaded.length > 0}
        />
        <MonthFlow money={flow.money} faces={flow.faces} today={today} unavailable={noMonth} />
      </div>
      <MoneyCalendar today={today} unavailable={notReady} />
    </div>
  );
}
