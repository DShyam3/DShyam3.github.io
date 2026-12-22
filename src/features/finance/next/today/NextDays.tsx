import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import type { ForecastDay } from '@/lib/finance/month-money';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { pathForTab } from '../../surfaces';
import { axisMoney } from '../income/overview-model';
import { pathForIncome } from '../income/paths';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { FOCUS, PRESS, ThingFace, ThingLink } from '../links/pieces';
import { keyOf, money } from '../links/things';
import { CARD, LINK } from '../ui';
import { dayLabel, signedGBP } from './today-model';

const short = (balance: number) => (Math.abs(balance) < 10_000 ? money(Math.round(balance)).replace(/\.00$/, '') : `${balance < 0 ? '−' : ''}${axisMoney(Math.abs(balance))}`);

/** Two weeks of bills and pay, with what the current accounts hold at the end of each day. A pressed day opens below. */
export function NextDays({ days, pay, unavailable }: { days: ForecastDay[]; pay: number; unavailable: string | null }) {
  const busy = (day: ForecastDay) => day.pay || day.billIds.length > 0;
  const [picked, setPicked] = useState<string | null>(null);
  const on = days.find(d => d.date === picked) ?? days.find(busy) ?? days[0];
  if (unavailable || !on) {
    return (
      <section aria-label="Next 14 days" className={cn(CARD, 'flex flex-col gap-1 p-5 sm:p-6')}>
        <h2 className="text-base font-bold">Next 14 days</h2>
        <p className="text-sm text-muted-foreground">{unavailable && !unavailable.startsWith('Add') ? unavailable : 'Add a current account to see what is coming.'}</p>
      </section>
    );
  }
  const balances = days.map(d => d.balance);
  const [low, high] = [Math.min(...balances), Math.max(1, ...balances)];
  const lowest = days.find(d => d.balance === low)!;

  return (
    <section aria-label="Next 14 days" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-3 sm:p-6 [container-type:inline-size]')}>
      <div className="flex items-center justify-between gap-3 px-2 sm:px-0">
        <h2 className="text-base font-bold">Next 14 days</h2>
        <Link to={pathForTab('forecast')} className={LINK}>60 days →</Link>
      </div>
      <div role="group" aria-label="Day" className="grid grid-cols-7 gap-y-2 [@container(min-width:48rem)]:grid-cols-[repeat(14,minmax(0,1fr))]">
        {days.map(day => {
          const chosen = day === on;
          const named = day === lowest || chosen || day.pay;
          const things = [...(day.pay ? ['pay'] : []), ...day.billIds];
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={chosen}
              aria-label={`${dayLabel(day.date)}: ${things.length ? `${day.pay ? 'pay' : ''}${day.pay && day.billIds.length ? ', ' : ''}${day.billIds.length ? `${day.billIds.length} ${day.billIds.length === 1 ? 'bill' : 'bills'}` : ''}, ` : ''}${signedGBP(day.balance)} left${day === lowest ? ', the lowest' : ''}`}
              onClick={() => setPicked(day.date)}
              className={cn('flex !min-w-0 flex-col items-center gap-2 rounded-xl py-2 text-xs transition-colors duration-150', FOCUS, chosen ? 'bg-well' : '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted')}
            >
              <span className={cn('flex flex-col items-center', chosen ? 'text-foreground' : 'text-muted-foreground')}>
                <span>{day === days[0] ? 'Today' : dayLabel(day.date).slice(0, 3)}</span>
                <b className="text-sm tabular-nums text-foreground">{Number(day.date.slice(8))}</b>
              </span>
              <span className="flex h-8 items-center">
                {day.pay && <PayFace />}
                {day.billIds.slice(0, day.pay ? 1 : 2).map((id, i) => (
                  <span key={id} className={cn(MARK_SHAPE, 'bg-card ring-2 ring-card', (i > 0 || day.pay) && '-ml-4')}><ThingFace thing={keyOf('bill', id)} className="size-7" /></span>
                ))}
              </span>
              <span className="relative block h-16 w-full" aria-hidden="true">
                <span
                  className={cn('absolute inset-x-1 bottom-0 rounded-md', day.balance < 0 ? 'bg-destructive' : day === lowest ? 'bg-chart-2' : 'bg-input')}
                  style={{ height: `${Math.max(6, (Math.max(0, day.balance) / high) * 72)}%` }}
                />
                {named && (
                  <b className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap tabular-nums" style={{ bottom: `calc(${Math.max(6, (Math.max(0, day.balance) / high) * 72)}% + 1px)` }}>{short(day.balance)}</b>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-col gap-3 px-2 sm:px-0">
        <p aria-live="polite" className="text-sm">
          <b>{dayLabel(on.date)}</b>
          <span className="text-muted-foreground"> · {signedGBP(on.balance)} left{on === lowest ? ', the lowest' : ''}{busy(on) ? '' : '. Nothing due'}</span>
        </p>
        {busy(on) && (
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,13rem),1fr))]">
            {on.pay && (
              <Link to={pathForIncome('')} className={cn('flex min-h-14 min-w-0 items-center gap-3 rounded-xl bg-well px-3 py-2', PRESS)}>
                <PayFace />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">Pay</span>
                  <span className="truncate text-xs tabular-nums text-muted-foreground">{signedGBP(pay, true)} expected {formatDayMonth(on.date)}</span>
                </span>
              </Link>
            )}
            {on.billIds.map(id => <ThingLink key={id} thing={keyOf('bill', id)} />)}
          </div>
        )}
      </div>
    </section>
  );
}

const PayFace = () => (
  <span aria-hidden="true" className={cn('grid size-8 shrink-0 place-items-center bg-chart-1/15 text-positive', MARK_SHAPE)}><Wallet className="size-4" /></span>
);
