import { cn } from '@/lib/utils';
import { formatGBP } from '../../utils/calculations';
import { useFinanceData } from '../../FinanceDataContext';
import { signedGBP, untilLabel } from '../today/today-model';
import { useSafeToSpend } from '../today/useSafeToSpend';
import { ThingLink } from './pieces';
import { keyOf } from './things';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** How safe to spend is worked out: what is held, less what is spoken for, each a press from the thing itself. */
export function SafeCardBody() {
  const { bankAccounts } = useFinanceData();
  const { safe, why, today, forecast } = useSafeToSpend();
  if (!safe) return <p className="text-sm text-muted-foreground">{why}</p>;
  const until = untilLabel(safe.until, today);
  const open = bankAccounts.filter(a => !a.closedOn);
  const bills = forecast.available === true
    ? [...new Set(forecast.events.flatMap(e => (e.kind === 'bill' && e.billId && (safe.nextPayday ? e.date < safe.until : e.date <= safe.until) ? [e.billId] : [])))]
    : [];
  const leftOut = [
    safe.overdueCount > 0 && `${plural(safe.overdueCount, 'late bill')} (${formatGBP(safe.overdueTotal)})`,
    safe.unplacedCount > 0 && `${plural(safe.unplacedCount, 'bill')} with no date or amount`,
    safe.excludedCount > 0 && `${plural(safe.excludedCount, 'bill')} paid from other accounts`,
  ].filter(Boolean);
  const steps = [
    { label: 'In current accounts', amount: safe.startBalance, things: open.filter(a => a.type === 'checking').map(a => keyOf('account', a.id)) },
    { label: `Bills until ${until}`, amount: -safe.billsBeforePayday, things: bills.map(id => keyOf('bill', id)) },
    { label: 'Owed on cards', amount: -safe.cardDebtCounted, things: open.filter(a => a.type === 'credit' && a.balance < 0).map(a => keyOf('account', a.id)), note: safe.cardDebtInBills > 0 ? `${formatGBP(safe.cardDebtInBills)} more is in the bills` : undefined },
  ];
  return (
    <>
      {steps.map(({ label, amount, things, note }) => (
        <section key={label} aria-label={label} className="flex flex-col gap-2">
          <h3 className="flex justify-between gap-3 text-sm"><span>{label}</span><b className="tabular-nums">{signedGBP(amount)}</b></h3>
          {things.length > 0 && <div className="grid grid-cols-2 gap-2">{things.map(thing => <ThingLink key={thing} thing={thing} />)}</div>}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </section>
      ))}
      <p className="flex justify-between gap-3 border-t border-border pt-4 font-bold">
        <span>Safe to spend{safe.perDay !== null && <span className="block text-sm font-normal text-muted-foreground">{formatGBP(safe.perDay)} a day until {until}</span>}</span>
        <span className={cn('tabular-nums', safe.safeToSpend < 0 && 'text-destructive')}>{signedGBP(safe.safeToSpend)}</span>
      </p>
      {leftOut.length > 0 && <p className="text-xs text-muted-foreground">Not counted: {leftOut.join(', ')}.</p>}
    </>
  );
}
