import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RecurringBill } from '@/features/finance/finance-types';
import { scheduleBills, type BillOccurrence, type BillOccurrenceStatus } from '@/lib/finance/bill-schedule';
import { getStartDayOfWeek } from '@/lib/finance/dates';
import { formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { CARD } from '../ui';
import { monthRange } from './bills-model';

/** The shown month runs from the current month to this many months ahead. */
const MAX_AHEAD = 11;
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const STATUS: Record<BillOccurrenceStatus, string> = { paid: 'Paid', seen: 'Seen in bank', overdue: 'Late', due: 'Due' };
const unsettled = (o: BillOccurrence) => o.status === 'due' || o.status === 'overdue';

export function BillsCalendarCard({ recurrings, evidence, today, formatGBP }: {
  recurrings: RecurringBill[];
  /** Bill id to the date of its latest matching bank payment. */
  evidence: ReadonlyMap<string, string>;
  today: string;
  formatGBP: (n: number) => string;
}) {
  const [ahead, setAhead] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const { from, to, year, month } = monthRange(today, ahead);

  const { byDate, unplaced } = useMemo(() => {
    const schedule = scheduleBills(recurrings, from, to, today, evidence);
    const grouped = new Map<string, BillOccurrence[]>();
    for (const o of schedule.occurrences) grouped.set(o.date, [...(grouped.get(o.date) ?? []), o]);
    return { byDate: grouped, unplaced: schedule.unplaced };
  }, [recurrings, evidence, from, to, today]);

  const listed = picked ? byDate.get(picked) : undefined;
  const change = (step: number) => {
    setAhead(a => Math.min(MAX_AHEAD, Math.max(0, a + step)));
    setPicked(null);
  };

  return (
    <section aria-label="Calendar" className={cn(CARD, 'flex min-w-0 flex-col gap-3 p-3 sm:p-6')}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold">Calendar</h2>
          <p className="text-xs text-muted-foreground" aria-live="polite">{formatMonthYear(from)}</p>
        </div>
        <div className="flex gap-1">
          <Button type="button" variant="outline" className="size-11 px-0" aria-label="Previous month" disabled={ahead === 0} onClick={() => change(-1)}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" className="size-11 px-0" aria-label="Next month" disabled={ahead === MAX_AHEAD} onClick={() => change(1)}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {DAYS.map(d => <span key={d} aria-hidden="true" className="text-muted-foreground">{d}</span>)}
        {Array.from({ length: getStartDayOfWeek(year, month - 1) }, (_, i) => <span key={`gap-${i}`} />)}
        {Array.from({ length: Number(to.slice(8)) }, (_, i) => {
          const date = `${from.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
          const bills = byDate.get(date);
          const due = bills?.some(unsettled);
          const className = cn(
            'grid min-h-11 min-w-0 place-items-center rounded-lg border border-border tabular-nums',
            bills && (due ? 'bg-destructive/10 font-bold' : 'bg-positive/10 font-bold'),
            date === today && 'border-2 border-primary',
          );
          const current = date === today ? 'date' : undefined;
          return bills ? (
            <button
              key={date}
              type="button"
              aria-current={current}
              aria-pressed={picked === date}
              aria-label={`${formatDayMonth(date)}, ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}, ${due ? 'still due' : 'paid'}`}
              onClick={() => setPicked(picked === date ? null : date)}
              className={cn(className, 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', picked === date && 'ring-2 ring-foreground')}
            >
              {i + 1}
            </button>
          ) : (
            <span key={date} aria-current={current} className={className}>{i + 1}</span>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-sm bg-positive" />Paid</span>
        <span className="flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-sm bg-destructive" />Still due</span>
      </div>

      <div aria-live="polite">
        {listed ? (
          <ul className="text-sm">
            {listed.map(o => (
              <li key={o.billId} className="flex items-start justify-between gap-3 border-t border-border py-2">
                <span className="flex min-w-0 flex-col">
                  <ThingName thing={keyOf('bill', o.billId)} className="font-bold [overflow-wrap:anywhere]">{o.name}</ThingName>
                  <span className="text-xs text-muted-foreground">{formatDayMonth(o.date)}, {STATUS[o.status]}</span>
                </span>
                <span className="shrink-0 tabular-nums">{formatGBP(o.amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Pick a day to see its bills.</p>
        )}
      </div>

      {unplaced.length > 0 && (
        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          Not on the calendar: {unplaced.map(b => b.name).join(', ')}. Check the amount and due date. A weekly bill also needs one payment marked paid.
        </p>
      )}
    </section>
  );
}
