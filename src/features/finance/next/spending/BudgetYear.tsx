import { useState } from 'react';
import { ChevronRight } from '@/components/ui/icons';
import { addPounds } from '@/lib/finance/budget-plan';
import { costAYear, costEachTime, lineSoFar, type SoFar, type YearOfBudget } from '@/lib/finance/budget-year';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import type { BudgetCategory, BudgetItem } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';
import { formatGBP, getCategoryDefaultEmoji } from '../../utils/calculations';
import { MonthBars, PRESS, ThingName } from '../links/pieces';
import { categoryKey } from '../links/things';
import { CARD, LINK } from '../ui';
import { SMALL_LINK } from './BudgetRow';
import { everyText, glance } from './budgets-model';

export interface Round { category: BudgetCategory; line: BudgetItem }

/** What was paid towards a line this year, and when it is next due. */
const paidText = ({ times, spent, next }: SoFar, today: string): string[] => [
  times > 0 && `${times} paid, ${formatGBP(spent)}`,
  next && `${next < today ? 'was ' : ''}due about ${formatDayMonth(next)}`,
].filter(text => typeof text === 'string');

/** One line over a year. Pressing it opens it to be changed. */
function LineOfYear({ line, emoji, today, onPress }: { line: BudgetItem; emoji?: string; today: string; onPress: () => void }) {
  const { categoryLedger } = useFinanceData();
  const paid = paidText(lineSoFar(line.name, line.everyWeeks, categoryLedger, today), today);
  const small = 'block text-xs tabular-nums text-muted-foreground';
  return (
    <li>
      <button type="button" onClick={onPress} className={cn('flex min-h-11 w-full items-center gap-3 rounded-lg py-2 text-sm', PRESS)}>
        {emoji && <span aria-hidden="true" className="w-6 shrink-0 text-center text-lg leading-5">{emoji}</span>}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {line.name}
          {line.spent > 0 && <span className={small}>{formatGBP(costEachTime(line.spent, line.everyWeeks))} {everyText(line.everyWeeks)}</span>}
          {paid.length > 0 && <span className="flex flex-wrap gap-x-3">{paid.map(text => <span key={text} className={cn(small, 'whitespace-nowrap')}>{text}</span>)}</span>}
        </span>
        {line.spent > 0 && <span className="shrink-0 font-bold tabular-nums">{formatGBP(costAYear(line.spent))}</span>}
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

/** What a category opens into over a year: its months against the budget, then what each line comes to. */
export function YearPanel({ category, year, today, onLine }: { category: BudgetCategory; year: YearOfBudget; today: string; onLine: (line: BudgetItem | null) => void }) {
  const [on, setOn] = useState(today.slice(0, 7));
  const months = year.months.map(({ month, limit, spent }) => ({ month, value: spent, ...(limit > 0 && { limit }) }));
  return (
    <>
      <MonthBars ink="bg-chart-4" bars={{ what: 'Spent', months, on }} today={today} onPick={setOn} />
      <ThingName thing={categoryKey(category.name)} className={cn(SMALL_LINK, '-my-2 self-end')}>Payments<span className="sr-only"> in {category.name}</span></ThingName>
      <section aria-label={`Lines in ${category.name}`} className="border-t border-border pt-4">
        <h3 className="flex justify-between gap-3 text-xs"><b>Lines</b>{category.items.length > 0 && <span className="text-muted-foreground">usual cost a year</span>}</h3>
        <ul>{category.items.map(line => <LineOfYear key={line.id} line={line} today={today} onPress={() => onLine(line)} />)}</ul>
        <button type="button" onClick={() => onLine(null)} className={cn(LINK, 'my-0')}>Add a line</button>
      </section>
    </>
  );
}

/** Everything that comes round every few weeks or once a year, dearest first, so a month without it does not look like a saving. */
export function ComesRoundCard({ rounds, today, onLine, onAdd }: { rounds: readonly Round[]; today: string; onLine: (round: Round) => void; onAdd?: () => void }) {
  const total = addPounds(...rounds.map(({ line }) => costAYear(line.spent)));
  return (
    <section aria-label="Comes round" className={cn(CARD, 'min-w-0 p-4 sm:p-6')}>
      <h2 className="flex items-baseline justify-between gap-3 text-base font-bold">Comes round{total > 0 && <span className="text-sm font-normal tabular-nums text-muted-foreground">{glance(total)} a year</span>}</h2>
      {rounds.length === 0
        ? <p className="mt-2 text-sm text-muted-foreground">Haircuts, the dentist, a car service: say what it costs and how often, and it is spread over the year.</p>
        : (
          <ul className="mt-2 divide-y divide-border">
            {[...rounds].sort((a, b) => b.line.spent - a.line.spent).map(round => (
              <LineOfYear key={round.line.id} line={round.line} emoji={round.line.emoji || round.category.emoji || getCategoryDefaultEmoji(round.category.name)} today={today} onPress={() => onLine(round)} />
            ))}
          </ul>
        )}
      {onAdd && <button type="button" onClick={onAdd} className={cn(LINK, '-mb-2 mt-0')}>{rounds.length === 0 ? 'Add the first' : 'Add another'}</button>}
    </section>
  );
}
