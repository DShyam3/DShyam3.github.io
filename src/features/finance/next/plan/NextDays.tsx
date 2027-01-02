import { useState, type ReactNode } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { useNavigate } from 'react-router-dom';
import { InfoTip } from '@/components/ui/info-tip';
import { Skeleton } from '@/components/ui/skeleton';
import { billTitle } from '@/lib/finance/bill-face';
import type { BalanceForecast, PlannedEvent, PlannedForecast } from '@/lib/finance/balance-forecast';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { pathForIncome } from '../income/paths';
import { useThings } from '../links/context';
import { ThingFace, ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { glance, pounds, signed } from '../spending/budgets-model';
import { formatGBP } from '../../utils/calculations';
import { CARD, OpenRow, ROW } from '../ui';
import { GoRow, goTo, Mark, SPARE, TEXT_LINK, When } from './bits';
import { keyRows } from './plan-model';

const UNAVAILABLE = {
  no_cash_account: 'Add a current account to see the next 60 days.',
  unknown_balance: 'A current account has no balance to work from.',
  invalid_window: 'The next 60 days could not be worked out.',
} satisfies Record<Extract<BalanceForecast, { available: false }>['reason'], string>;

const PLAIN: Record<Exclude<PlannedEvent['kind'], 'bill'>, { sign: string; to: string | null }> = {
  pay: { sign: 'pay', to: null }, put: { sign: 'put', to: 'put-away' }, spend: { sign: '?', to: 'what-if-go' },
};

function Figure({ label, children, note, bad, good }: { label: string; children: ReactNode; note?: string; bad?: boolean; good?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col last:text-right">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('font-bold tabular-nums [@container(max-width:22rem)]:text-sm', bad && 'text-destructive', good && 'text-positive')}>{children}</dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

/** Pay, bills and money put away for 60 days, and what the current accounts hold after each. */
export function NextDays({ forecast, planned, ready, accountsFailed, rough }: {
  forecast: BalanceForecast;
  planned: PlannedForecast | null;
  ready: boolean;
  accountsFailed: boolean;
  /** Transfers did not load. */
  rough: boolean;
}) {
  const [all, setAll] = useState(false);
  const [why, setWhy] = useState(false);
  const { openThing } = useThings();
  const navigate = useNavigate();
  const end = planned && forecast.available === true ? forecast.points[forecast.points.length - 1]!.date : null;
  const head = (
    <h2 className="flex flex-wrap items-center justify-between gap-x-3 text-base font-bold">
      <span className="flex items-center gap-1">
        Next 60 days
        <InfoTip title="Next 60 days">
          <p>An estimate from current accounts, bills and your usual pay. Everyday spending is not counted, so expect less than this.</p>
          <p>Money is put away the working day after you are paid.</p>
        </InfoTip>
      </span>
      {end && <span className="text-sm font-normal text-muted-foreground">estimate to {formatDayMonth(end)}</span>}
    </h2>
  );
  const card = cn(CARD, 'flex min-w-0 scroll-mt-4 flex-col gap-4 p-4 sm:p-6');
  if (!ready) {
    return <section id="plan-forecast" aria-label="Next 60 days" className={card}>{head}<div role="status" aria-label="Loading the next 60 days" className="flex flex-col gap-4"><Skeleton className="h-14 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div></section>;
  }
  if (forecast.available === false || !planned) {
    return <section id="plan-forecast" aria-label="Next 60 days" className={card}>{head}<p className="text-sm text-muted-foreground">{accountsFailed ? 'Your accounts did not load.' : UNAVAILABLE[forecast.available === false ? forecast.reason : 'invalid_window']}</p></section>;
  }

  const { events, lowest, firstBelowZero, endBalance } = planned;
  const { overdue, excluded, unplaced, payModelled } = forecast;
  const key = keyRows(planned);
  const more = events.length - key.size;
  const lowRow = events.map(event => event.date).lastIndexOf(lowest.date);
  // Each bill once, with the reason that would still hold after the others were put right.
  const left = new Map<string, { name: string; why: string }>();
  const leave = (id: string, name: string, why: string) => { if (!left.has(id)) left.set(id, { name, why }); };
  excluded.forEach(bill => leave(bill.billId, bill.name, 'paid from another account'));
  unplaced.forEach(bill => leave(bill.id, billTitle(bill), 'no date or amount'));
  overdue.forEach(bill => leave(bill.billId, bill.name, `${formatDayMonth(bill.date)}, not confirmed`));
  const open = (event: PlannedEvent) => {
    if (event.kind === 'bill') openThing(keyOf('bill', event.billId!));
    else if (PLAIN[event.kind].to) goTo(PLAIN[event.kind].to!);
    else navigate(pathForIncome(''));
  };
  return (
    <section id="plan-forecast" aria-label="Next 60 days" className={card}>
      {head}
      <dl className="grid grid-cols-[repeat(3,auto)] justify-between gap-3">
        <Figure label="Lowest" note={formatDayMonth(lowest.date)} bad={lowest.balance < 0}>{lowest.balance < 0 && '−'}{glance(lowest.balance)}</Figure>
        <Figure label="Below zero" note={firstBelowZero ? 'first day' : undefined} bad={firstBelowZero !== null} good={firstBelowZero === null}>{firstBelowZero ? formatDayMonth(firstBelowZero) : 'Never'}</Figure>
        <Figure label="Left at the end" note={formatDayMonth(end)} bad={endBalance < 0}>{endBalance < 0 && '−'}{glance(endBalance)}</Figure>
      </dl>
      {events.length === 0 && <p className="text-sm text-muted-foreground">No pay or bills to count in the next 60 days.</p>}
      {events.length + left.size > 0 && (
        <ul className="-mb-3">
          {events.map((event, i) => ((all || key.has(i)) && (
            <GoRow key={`${event.date} ${event.kind} ${event.billId ?? ''} ${i}`} onClick={() => open(event)}>
              <When top={Number(event.date.slice(8))} under={formatDayMonth(event.date).split(' ')[1]} />
              {event.kind === 'bill' ? <ThingFace thing={keyOf('bill', event.billId!)} className={SPARE} /> : <Mark sign={PLAIN[event.kind].sign} />}
              <span className="flex min-w-0 flex-1 flex-col text-sm">
                <span className="line-clamp-2 [overflow-wrap:anywhere]">{event.label}</span>
                {i === lowRow && <b className={cn('text-xs', lowest.balance < 0 ? 'text-destructive' : 'text-chart-4')}>Lowest point</b>}
              </span>
              <span className="flex shrink-0 flex-col text-right text-sm tabular-nums">
                <b className={cn(event.kind === 'pay' && 'text-positive')}>{signed(event.kind === 'pay' ? event.amount : -event.amount, formatGBP)}</b>
                <span className={cn('text-xs', event.after < 0 ? 'text-destructive' : 'text-muted-foreground')}>{pounds(event.after)} left</span>
              </span>
            </GoRow>
          )))}
          {more > 0 && (
            <li className="border-t border-border">
              <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cn(ROW, 'justify-between text-sm text-muted-foreground')}>
                {all ? 'Show fewer' : `${more} more ${more === 1 ? 'bill' : 'bills'}`}
                <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none', all && 'rotate-180')} />
              </button>
            </li>
          )}
          {left.size > 0 && (
            <OpenRow open={why} onToggle={() => setWhy(!why)} face={<span className="text-sm text-muted-foreground">{left.size} {left.size === 1 ? 'bill' : 'bills'} not counted</span>}>
              <ul className="-my-2 text-sm">
                {[...left].map(([id, bill]) => (
                  <li key={id} className="flex min-h-11 items-center justify-between gap-3 border-t border-border first:border-t-0">
                    <ThingName thing={keyOf('bill', id)} className={TEXT_LINK}>{bill.name}</ThingName>
                    <span className="text-right text-xs text-muted-foreground">{bill.why}</span>
                  </li>
                ))}
              </ul>
            </OpenRow>
          )}
        </ul>
      )}
      <div className="flex flex-col gap-1 pt-3 text-xs text-muted-foreground empty:hidden">
        {rough && <p role="alert" className="text-chart-4">Transfers did not load, so this is rough until you reload.</p>}
        {!payModelled && <p>Pay is not in this, nor money put away: <button type="button" onClick={() => navigate(pathForIncome(''))} className="rounded underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">set your pay</button>.</p>}
      </div>
    </section>
  );
}
