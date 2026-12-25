import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { CREDIT_PATH, pathForTab } from '../../surfaces';
import { PRESS } from '../links/pieces';
import { BudgetBar } from '../spending/BudgetRow';
import type { limitRows } from './today-model';

const HALF = {
  budget: { label: 'Budget', to: pathForTab('budget') },
  cards: { label: 'Card limit', to: CREDIT_PATH },
};

/** What is left of the month's budget and of the cards' limits. Each half opens the page behind it. */
export function Limits({ rows }: { rows: ReturnType<typeof limitRows> }) {
  if (rows.length === 0) return null;
  return (
    <div className="border-t border-border pt-2">
      <ul aria-label="What is left" className={cn('-mx-2 -mb-2 grid gap-x-2', rows.length > 1 && 'grid-cols-2')}>
        {rows.map(({ key, used, of, over, left, detail, note }) => (
          <li key={key} className="min-w-0">
            <Link to={HALF[key].to} className={cn('flex min-h-11 min-w-0 flex-col gap-1 rounded-xl p-2', PRESS)}>
              <span className="text-sm">{HALF[key].label}</span>
              <span className={cn('font-bold tabular-nums', over && 'text-destructive')}>{left}</span>
              <BudgetBar spent={used} total={of} />
              <span className="text-xs tabular-nums text-muted-foreground"><span className="whitespace-nowrap">{detail}</span> <span className="whitespace-nowrap">{note}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
