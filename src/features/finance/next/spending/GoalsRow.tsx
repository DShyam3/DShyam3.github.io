import { ChevronRight } from '@/components/ui/icons';
import { Link } from 'react-router-dom';
import { isSaving } from '@/lib/finance/goal-plan';
import { cn } from '@/lib/utils';
import type { Goal } from '../../finance-types';
import { pathForTab } from '../../surfaces';
import { formatGBP } from '../../utils/calculations';
import { ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { LINK, OpenRow } from '../ui';
import { glance } from './budgets-model';

/** Its place among the open rows. */
export const GOALS = 'goals';

/** What the goals on Plan get a month, as one row of Put away. The amounts are the goals' own, so changing one changes it on both pages. */
export function GoalsRow({ goals, total, unknown, open, onToggle }: { goals: readonly Goal[]; total: number; unknown: boolean; open: boolean; onToggle: () => void }) {
  const face = (
    <span className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-chart-4 text-sm text-card">🎯</span>
      <span className="flex justify-between gap-3 text-sm font-bold">Goals<span className="shrink-0 whitespace-nowrap tabular-nums">{unknown ? 'Did not load' : `${glance(total)} a month`}</span></span>
    </span>
  );
  return (
    <OpenRow open={open} onToggle={onToggle} face={face}>
      <ul>
        {goals.filter(isSaving).map(goal => (
          <li key={goal.id}>
            <ThingName thing={keyOf('goal', goal.id)} className="flex min-h-11 w-full items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{goal.emoji} {goal.name}</span>
              <span className={cn('shrink-0 tabular-nums', goal.monthlyContribution ? 'font-bold' : 'text-muted-foreground')}>{goal.monthlyContribution ? formatGBP(goal.monthlyContribution) : 'Nothing yet'}</span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </ThingName>
          </li>
        ))}
      </ul>
      <Link to={pathForTab('goals')} className={cn(LINK, 'my-0')}>Dates and more on Plan</Link>
    </OpenRow>
  );
}
