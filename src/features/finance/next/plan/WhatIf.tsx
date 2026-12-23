import { useMemo, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { PlannedForecast } from '@/lib/finance/balance-forecast';
import type { Verdict } from '@/lib/finance/scenario';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { poundsOf } from '../../utils/calculations';
import { glance, pounds } from '../spending/budgets-model';
import { CARD } from '../ui';
import { focusOn, Line, PILL, TONE } from './bits';
import { LATEST, monthAt, near, span, type SpendAnswer, type Tone } from './plan-model';

export interface Asked { text: string; month: number; on: boolean }

/** Tries one spend: whether it fits the month, what it does to the balance, the goals and later life. Nothing is saved. */
export function WhatIf({ asked, onAsk, today, answer, days, wait, less, missing }: {
  asked: Asked;
  onAsk: (asked: Asked) => void;
  today: string;
  answer: SpendAnswer | null;
  /** The next 60 days with the spend in them, when it falls inside them. */
  days: PlannedForecast | null;
  /** Months the goal that waits longest waits. Null when one is no longer reached. */
  wait: number | null;
  /** What it takes off later life, and the age it is measured at. Null when that is not known. */
  less: { amount: number; age: number } | null;
  /** What the answer had to do without. */
  missing: string | null;
}) {
  const months = useMemo(() => Array.from({ length: LATEST + 1 }, (_, ahead) => (ahead === 0 ? 'This month' : monthAt(today, ahead))), [today]);
  const amount = poundsOf(asked.text);
  const ready = amount !== null && amount > 0;
  const submit = (e: FormEvent) => { e.preventDefault(); if (asked.on || ready) onAsk({ ...asked, on: !asked.on }); };
  const month = asked.month === 0 ? 'this month' : monthAt(today, asked.month);
  const short = days !== null && days.lowest.balance < 0;
  const SAYS: Record<Verdict, [string, Tone]> = {
    comfortable: ['Yes, it fits', 'good'],
    tight: ['Yes, but it is tight', 'warn'],
    over_budget: [`More than is spare ${asked.month === 0 ? month : `by ${month}`}`, 'bad'],
    breaks_emergency_fund: ['It eats into your emergency fund', 'bad'],
    unaffordable: [`Not enough cash ${asked.month === 0 ? month : `by ${month}`}`, 'bad'],
  };
  // The cash can be there and still sit in savings.
  const [says, tone] = !answer ? ['', 'good' as const] : answer.fits && short ? ['Only if savings are moved in', 'warn' as const] : SAYS[answer.result.verdict];

  return (
    <section aria-label="What if I spend" className={cn(CARD, 'flex min-w-0 flex-col gap-3 p-5 sm:p-6')}>
      <h2 className="text-base font-bold">What if I spend…</h2>
      <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_max-content] gap-2 [@container(min-width:24rem)]:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_auto]">
        <span className="relative">
          <span aria-hidden="true" className="absolute inset-y-0 left-4 grid place-items-center text-sm text-muted-foreground">£</span>
          <Input id="what-if" aria-label="Amount in pounds" inputMode="decimal" autoComplete="off" placeholder="0" value={asked.text} aria-invalid={asked.text.trim() !== '' && amount === null} onChange={e => onAsk({ ...asked, text: e.target.value })} className="min-h-11 pl-8 tabular-nums aria-[invalid=true]:border-destructive" />
        </span>
        <Select value={String(asked.month)} onValueChange={value => onAsk({ ...asked, month: Number(value) })}>
          <SelectTrigger aria-label="Month" className="!min-h-11"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-72">{months.map((name, ahead) => <SelectItem key={name} value={String(ahead)}>{name}</SelectItem>)}</SelectContent>
        </Select>
        <Button id="what-if-go" type="submit" variant="secondary" aria-disabled={!asked.on && !ready} className="h-11 px-5 aria-disabled:opacity-50 [@container(max-width:23.99rem)]:col-span-2">{asked.on ? 'Clear' : 'Try it'}</Button>
      </form>
      <div className={answer ? 'flex flex-col gap-1 rounded-xl bg-well p-3 sm:p-4' : 'sr-only'}>
        <div role="status">
          {answer && (
            <>
              <b className={TONE[tone]}>{says}</b>
              <dl>
                <Line label={`Left ${asked.month === 0 ? 'this month' : 'by then'}`} className={cn('font-bold', answer.result.freeToSpendAfter < 0 && 'text-destructive')}>{pounds(answer.result.freeToSpendAfter)}</Line>
                {answer.result.emergencyShortfall > 0 && <Line label="Emergency fund short by" className="font-bold text-destructive">{glance(answer.result.emergencyShortfall)}</Line>}
                {days && <Line label={`Lowest, on ${formatDayMonth(days.lowest.date)}`} className={cn('font-bold', short && 'text-destructive')}>{pounds(days.lowest.balance)}</Line>}
                <Line label="Goals wait" className="font-bold">{wait === null ? 'Out of reach' : wait === 0 ? 'Not at all' : span(wait)}</Line>
                {less && less.amount >= 5 && <Line label={`Less at ${less.age}, about`} className="font-bold">{glance(near(less.amount))}</Line>}
              </dl>
              {missing && <p className="text-xs text-muted-foreground">{missing}</p>}
            </>
          )}
        </div>
        {answer && (answer.fitsIn !== null || answer.fitsNow !== null) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {answer.fitsIn !== null && <button type="button" className={PILL} onClick={() => { onAsk({ ...asked, month: answer.fitsIn! }); focusOn('what-if-go'); }}>Fits in {monthAt(today, answer.fitsIn)}</button>}
            {answer.fitsNow !== null && <button type="button" className={PILL} onClick={() => { onAsk({ ...asked, text: String(answer.fitsNow) }); focusOn('what-if-go'); }}>{glance(answer.fitsNow)} fits {asked.month === 0 ? 'now' : 'then'}</button>}
          </div>
        )}
      </div>
    </section>
  );
}
