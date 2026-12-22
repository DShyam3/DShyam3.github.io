/**
 * The next 60 days of the Checking accounts, day by day.
 *
 * The arithmetic is `forecastBalance` in lib/finance: pure, deterministic and
 * tested. Nothing is computed here. This shows the balance it returns, the
 * paydays and bills it placed, and -- as plainly as the figures -- whatever it
 * left out, so a partial forecast is never read as a complete one.
 */

import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { InfoTip } from '@/components/ui/info-tip';
import { formatDayMonth } from '@/lib/format-date';
import { formatGBP } from '@/features/finance/utils/calculations';
import type { ForecastEvent, ForecastUnavailableReason } from '@/lib/finance/balance-forecast';
import { CARD, FIGURE, LINK } from '../next/ui';
import { useBalanceForecast } from '../useBalanceForecast';
import { useFinanceData } from '../FinanceDataContext';

/** Dates of events shown before "Show all". */
const PREVIEW_DATES = 10;

const UNAVAILABLE: Record<ForecastUnavailableReason, string> = {
  no_cash_account: 'Add a Checking account to see a forecast.',
  unknown_balance: 'A Checking account has no readable balance.',
  invalid_window: 'Forecast unavailable.',
};

const shortDate = (date: string) => formatDayMonth(date);
const longDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

const axisGBP = (value: number) => {
  const abs = Math.abs(value);
  const text = abs >= 1000 ? `${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(abs));
  return `${value < 0 ? '−' : ''}£${text}`;
};

const unique = (names: string[]) => [...new Set(names)];

export default function ForecastSurface() {
  const { forecast, ready, exclusionsUnreliable } = useBalanceForecast();
  const { unloaded } = useFinanceData();
  const [showAll, setShowAll] = useState(false);

  const days = useMemo(() => {
    const byDate = new Map<string, ForecastEvent[]>();
    for (const event of forecast.events) {
      byDate.set(event.date, [...(byDate.get(event.date) ?? []), event]);
    }
    return [...byDate.entries()];
  }, [forecast.events]);

  const header = (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Next 60 days</h2>
        <Badge variant="outline" className="text-xs border-border text-muted-foreground">Forecast</Badge>
        <InfoTip title="Next 60 days">
          <p>Built from Checking accounts, active bills and modelled take-home. Day-to-day spending is not included.</p>
        </InfoTip>
      </div>
    </div>
  );

  if (!ready) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Loading forecast">
        {header}
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (forecast.available === false) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <p className="text-sm text-muted-foreground">
          {forecast.reason === 'no_cash_account' && unloaded.includes('bank_accounts')
            ? 'Bank accounts did not load.'
            : UNAVAILABLE[forecast.reason]}
        </p>
      </div>
    );
  }

  const { lowest, firstBelowZero, endBalance, points, overdue, excluded, unplaced, payModelled } = forecast;
  const shown = showAll ? days : days.slice(0, PREVIEW_DATES);

  const stats = [
    { label: 'Lowest point', value: formatGBP(lowest.balance), negative: lowest.balance < 0, note: shortDate(lowest.date) },
    { label: 'First day below zero', value: firstBelowZero ? shortDate(firstBelowZero) : 'None in the next 60 days', negative: false, note: null },
    { label: 'In 60 days', value: formatGBP(endBalance), negative: endBalance < 0, note: null },
  ];

  return (
    <div className="flex flex-col gap-4">
      {header}

      <dl className="grid gap-4 sm:grid-cols-3">
        {stats.map(stat => (
          <div key={stat.label} className={cn(CARD, 'flex min-w-0 flex-col gap-1 p-4 sm:p-5')}>
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className={cn(FIGURE, 'text-2xl', stat.negative && 'text-destructive')}>
              {stat.value}
            </dd>
            {stat.note ? <dd className="text-xs text-muted-foreground">{stat.note}</dd> : null}
          </div>
        ))}
      </dl>

      <div className={cn(CARD, 'h-72 w-full p-4')}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <defs>
              <linearGradient id="forecast-balance" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.3} />
                <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={shortDate}
              interval="preserveStartEnd"
              minTickGap={32}
              tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tickFormatter={axisGBP}
              tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
              tickLine={false}
              axisLine={false}
              width={56}
            />
            <Tooltip
              contentStyle={{
                background: 'hsl(var(--popover))',
                border: '1px solid hsl(var(--border))',
                borderRadius: 'var(--radius)',
                fontSize: 12,
              }}
              labelFormatter={(date: string) => longDate(date)}
              formatter={(value: number) => [formatGBP(value), 'Balance']}
            />
            {lowest.balance < 0 ? (
              <ReferenceLine y={0} stroke="hsl(var(--destructive))" strokeDasharray="4 4" />
            ) : null}
            <Area type="monotone" dataKey="balance" name="Balance" stroke="hsl(var(--chart-1))" strokeWidth={2} fill="url(#forecast-balance)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <section aria-label="Pay and bills in the next 60 days" className={cn(CARD, 'flex flex-col gap-4 p-4 sm:p-5')}>
        <h3 className="text-base font-semibold">Pay and bills</h3>
        {days.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pay or bills fall in the next 60 days.</p>
        ) : (
          <>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-x-8 gap-y-4">
            {shown.map(([date, events]) => (
              <div key={date} className="space-y-1">
                <p className="text-xs text-muted-foreground">{longDate(date)}</p>
                <ul className="space-y-1">
                  {events.map(event => (
                    <li
                      key={`${event.kind}-${event.billId ?? 'pay'}-${event.label}`}
                      className={cn('flex min-w-0 items-baseline gap-3 text-sm', event.kind === 'pay' ? 'text-positive' : 'text-foreground')}
                    >
                      <span className="shrink-0 font-bold tabular-nums">
                        {event.kind === 'pay' ? '+' : '−'}{formatGBP(event.amount)}
                      </span>
                      <span className="min-w-0 truncate">{event.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            </div>
            {days.length > PREVIEW_DATES && (
              <button
                type="button"
                onClick={() => setShowAll(open => !open)}
                aria-expanded={showAll}
                className={cn(LINK, 'self-start')}
              >
                {showAll ? 'Show fewer' : `Show all ${days.length} dates`}
              </button>
            )}
          </>
        )}
      </section>

      <div className="space-y-2 text-xs text-muted-foreground">
        {overdue.length > 0 ? (
          <p>Not confirmed, so not counted: {overdue.map(bill => `${bill.name} (${shortDate(bill.date)})`).join(', ')}</p>
        ) : null}
        {excluded.length > 0 ? (
          <p>Paid from another account, so not counted: {unique(excluded.map(bill => bill.name)).join(', ')}</p>
        ) : null}
        {unplaced.length > 0 ? (
          <p>Bills that can’t be dated, so not counted: {unplaced.map(bill => bill.name).join(', ')}</p>
        ) : null}
        {payModelled ? null : (
          <p>Pay isn&apos;t included: set salary and payday in Tax &amp; Income.</p>
        )}
        {exclusionsUnreliable ? (
          <p className="text-chart-4">Transfers could not load, so bank payments and pay may be misread. Treat this forecast as rough until reload.</p>
        ) : null}
      </div>
    </div>
  );
}
