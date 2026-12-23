/**
 * The inputs `forecastBalance` needs, gathered from the finance providers.
 *
 * The arithmetic is in lib/finance/balance-forecast.ts; this only reads state
 * and hands it over. Bank evidence comes from useRecurringEvidence, the same
 * source the Recurrings tab uses, so the two agree on which bills are seen.
 */

import { useMemo } from 'react';
import { toISODate } from '@/lib/finance/dates';
import { forecastBalance } from '@/lib/finance/balance-forecast';
import { evidenceOf } from '@/lib/finance/bill-schedule';
import { paydaysMet } from '@/lib/finance/pay-received';
import { useFinanceData } from './FinanceDataContext';
import { useFinanceTotals } from './useFinanceTotals';
import { useRecurringEvidence } from './useRecurringEvidence';
import { useSpendingLedger } from './useSpendingLedger';

const FORECAST_DAYS = 60;

/** Call once per page and pass the result down: each call re-matches every bill against the whole ledger. */
export function useBalanceForecast() {
  const { bankAccounts, allRecurrings, settings, bankHolidaysList, received, recurringDataReady } = useFinanceData();
  const { results } = useFinanceTotals();
  const { ledger, exclusionsUnreliable } = useSpendingLedger();

  const today = toISODate(new Date());
  const annualNetPay = results.netTakeHome;

  const payments = useRecurringEvidence(true);
  const evidence = useMemo(() => evidenceOf(payments), [payments]);

  const forecast = useMemo(() => {
    return forecastBalance({
      today,
      days: FORECAST_DAYS,
      accounts: bankAccounts,
      bills: allRecurrings,
      evidence,
      transactions: ledger,
      payday: {
        schedule: settings.paydaySchedule,
        opts: {
          payDayOfMonth: settings.payDayOfMonth,
          weekday: settings.paydayWeekday,
          biweeklyAnchor: settings.paydayBiweeklyAnchor,
        },
        bankHolidays: bankHolidaysList,
        annualNetPay,
        met: paydaysMet(received.pays),
      },
    });
  }, [
    today,
    bankAccounts,
    allRecurrings,
    evidence,
    ledger,
    annualNetPay,
    settings.paydaySchedule,
    settings.payDayOfMonth,
    settings.paydayWeekday,
    settings.paydayBiweeklyAnchor,
    bankHolidaysList,
    received,
  ]);

  return useMemo(
    () => ({ forecast, ready: recurringDataReady, exclusionsUnreliable, payments }),
    [forecast, recurringDataReady, exclusionsUnreliable, payments],
  );
}
