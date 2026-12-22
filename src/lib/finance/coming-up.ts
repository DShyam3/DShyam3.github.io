/**
 * The next things to land in, or leave, the current accounts, each with what
 * the accounts hold once it has. Reads the 60-day forecast and adds nothing to
 * it, so the last row here agrees with the Forecast page.
 */
import type { BalanceForecast } from './balance-forecast';

export interface ComingUpRow {
  key: string;
  /** YYYY-MM-DD. For a late bill, the day it was due. */
  date: string;
  kind: 'pay' | 'bill';
  label: string;
  /** Always positive: pay adds it, a bill takes it away. */
  amount: number;
  billId?: string;
  late: boolean;
  /** Null when the row does not touch the forecast: a late bill, or one paid from a card or savings. */
  leftAfter: number | null;
}

const byDate = (a: ComingUpRow, b: ComingUpRow): number =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

/** `late` is every overdue bill; `next` is the first `limit` rows from today on, in date order. */
export const comingUp = (forecast: BalanceForecast, limit: number): { late: ComingUpRow[]; next: ComingUpRow[] } => {
  if (forecast.available !== true) return { late: [], next: [] };
  let pence = Math.round(forecast.startBalance * 100);
  const cash = forecast.events.map((event): ComingUpRow => {
    const amount = Math.round(event.amount * 100);
    pence += event.kind === 'pay' ? amount : -amount;
    return {
      key: `${event.kind}:${event.billId ?? ''}:${event.date}`,
      date: event.date,
      kind: event.kind,
      label: event.label,
      amount: event.amount,
      billId: event.billId,
      late: false,
      leftAfter: pence / 100 + 0,
    };
  });
  const untouched = (late: boolean) => (bill: { billId: string; name: string; amount: number; date: string }): ComingUpRow => ({
    key: `bill:${bill.billId}:${bill.date}`,
    date: bill.date,
    kind: 'bill',
    label: bill.name,
    amount: bill.amount,
    billId: bill.billId,
    late,
    leftAfter: null,
  });
  return {
    late: forecast.overdue.map(untouched(true)).sort(byDate),
    // Array sort is stable, so a day keeps the forecast's own order and card bills follow it.
    next: [...cash, ...forecast.excluded.map(untouched(false))].sort(byDate).slice(0, limit),
  };
};
