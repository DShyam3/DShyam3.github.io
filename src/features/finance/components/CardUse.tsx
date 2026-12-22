import { creditUse } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../FinanceDataContext';
import { ThingName } from '../next/links/pieces';
import { keyOf } from '../next/links/things';
import { CARD, FIGURE, Label } from '../next/ui';
import { formatGBP, formatWholeGBP } from '../utils/calculations';

/** How much of each card's limit is in use. Nothing at all without a known limit. */
export function CardUse() {
  const { bankAccounts } = useFinanceData();
  const use = creditUse(bankAccounts.filter(a => a.type === 'credit' && !a.closedOn).map(a => ({ id: a.id, name: a.name, balance: a.balance, creditLimit: a.creditLimit ?? null })));
  if (!use) return null;
  const several = use.cards.length > 1;
  return (
    <section aria-label="Card limits" className={cn(CARD, 'flex min-w-0 flex-col gap-3 p-5')}>
      <div className="flex flex-col gap-1">
        <Label>{several ? 'Card limits used' : `${use.cards[0].name} used`}</Label>
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className={cn(FIGURE, 'text-2xl')}>{use.percent}%</span>
          <span className="text-sm text-muted-foreground">{formatGBP(use.owed)} of {formatWholeGBP(use.limit)}</span>
        </span>
      </div>
      {several ? (
        <ul className="flex flex-col gap-3">
          {use.cards.map(card => (
            <li key={card.id} className="flex flex-col gap-2 text-sm">
              <span className="flex justify-between gap-3">
                <ThingName thing={keyOf('account', card.id)} className="min-w-0 truncate">{card.name}</ThingName>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatGBP(card.owed)} · {card.percent}%</span>
              </span>
              <Meter percent={card.percent} />
            </li>
          ))}
        </ul>
      ) : <Meter percent={use.percent} />}
    </section>
  );
}

const Meter = ({ percent }: { percent: number }) => (
  <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-muted">
    <span className={cn('block h-full rounded-full', percent > 100 ? 'bg-destructive' : 'bg-chart-2')} style={{ width: `${Math.min(100, percent)}%` }} />
  </span>
);
