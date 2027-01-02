import type { FormEvent, ReactNode } from 'react';
import { ChevronRight, Minus, Plus } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import type { MonthBudget } from '@/lib/finance/budget-carry';
import { addPounds, spareOfPay, stepBudget } from '@/lib/finance/budget-plan';
import { costEachTime } from '@/lib/finance/budget-year';
import { addMonths } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import type { BudgetCategory, BudgetItem } from '../../finance-types';
import { formatGBP, getCategoryDefaultEmoji, poundsOf } from '../../utils/calculations';
import { percentOf } from '../income/overview-model';
import { categoryInk, FOCUS, PRESS, ThingName } from '../links/pieces';
import { categoryKey, monthName } from '../links/things';
import { LINK, OpenRow } from '../ui';
import type { Plan } from './BudgetForms';
import { asTyped, everyText, glance, lineAmount, pounds, signed } from './budgets-model';

type Month = MonthBudget & { left: number };

/** One category this month, as saved and with the amount being tried. */
export interface CategoryMonth {
  category: BudgetCategory;
  budget: Month;
  /** As saved. */
  was: Month;
  spent: number;
  /** What usually goes in a month. Null with too little to go on, and for money put away. */
  usual: number | null;
}

/** Full at the budget. Past it, the bar is all that went, and the part over is red. */
export function BudgetBar({ spent, total, thick, ink = 'bg-chart-2' }: { spent: number; total: number; thick?: boolean; ink?: string }) {
  const over = spent > total;
  const share = over ? (Math.max(0, total) / spent) * 100 : total > 0 ? (spent / total) * 100 : 0;
  const height = thick ? 'h-3' : 'h-2';
  if (!over) return <span aria-hidden="true" className={cn('ticks block overflow-hidden bg-muted', height)}><span className={cn('block h-full', ink)} style={{ width: `${share}%` }} /></span>;
  return (
    <span aria-hidden="true" className={cn('flex gap-1', height)}>
      {share > 0 && <span className={cn('ticks min-w-2', ink)} style={{ flex: `${share} 0 0` }} />}
      <span className="ticks min-w-2 bg-destructive" style={{ flex: `${100 - share} 0 0` }} />
    </span>
  );
}

/** "£210 of £280 75%", and what came over. */
export function BudgetLine({ spent, total, carried, month }: { spent: number; total: number; carried: number; month: string }) {
  return (
    <span className="flex flex-wrap justify-between gap-x-2 text-xs tabular-nums text-muted-foreground">
      <span className="whitespace-nowrap">{total > 0 ? <>{glance(spent)} of {glance(total)} <span className="pl-1">{percentOf(spent, total)}%</span></> : `${glance(spent)} spent`}</span>
      {carried !== 0 && <span className="whitespace-nowrap">{signed(carried, glance)} from {nameOf(month, -1).slice(0, 3)}</span>}
    </span>
  );
}

/** A month's own name, without its year: these are only ever next to this one. */
const nameOf = (month: string, by = 0) => monthName(addMonths(month, by), addMonths(month, by));

export const rowOf = (id: string) => document.getElementById(`budget-${id}`)?.closest('button') ?? null;
/** Puts the focus on a category's row: what had it is gone, or the row is wanted on screen. */
export const focusRow = (id: string, show = false) => requestAnimationFrame(() => {
  rowOf(id)?.focus({ preventScroll: true });
  if (show) rowOf(id)?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

/** A category as one press: what is left, how much of it has gone, and what came over. */
export function BudgetRow({ row: { category, budget, spent, usual }, place, month, yearly, unknown, open, onToggle, children }: {
  row: CategoryMonth;
  /** In the owner's list, which its colour goes by. */
  place: number;
  month: string;
  /** The row holds a whole year, where what was spent says more than what is left. */
  yearly?: boolean;
  /** Payments did not load, so nothing is known but the budget. */
  unknown: boolean;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const away = category.group === 'savings';
  const none = budget.amount <= 0;
  const plain = unknown || (away && !none && spent <= 0);
  const figure = unknown ? (none ? 'No budget' : `${glance(budget.amount)} a month`)
    : none ? `${glance(spent)} ${away ? 'put away' : 'spent'}`
      // Money moved between own accounts is not in what was seen, so what is short of the plan is not said to be missing.
      : away ? (spent <= 0 ? `${glance(budget.amount)} a month` : budget.left > 0 ? `${glance(spent)} put away` : 'Done')
        : yearly && budget.left >= 0 ? `${glance(spent)} spent`
          : `${glance(budget.left)} ${budget.left < 0 ? 'over' : 'left'}`;
  const face = (
    <span id={`budget-${category.id}`} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-1">
      <span aria-hidden="true" className={cn('row-span-3 grid size-8 place-items-center rounded-lg text-sm text-card', categoryInk(place))}>{category.emoji || getCategoryDefaultEmoji(category.name)}</span>
      {/* The name keeps its longest word whole; the figure goes under it when both do not fit. */}
      <span className="flex flex-wrap justify-between gap-x-3 text-sm font-bold">
        <span className="w-min min-w-0 max-w-full grow break-words">{category.name}</span>
        <span className={cn('shrink-0 whitespace-nowrap tabular-nums', !plain && !none && (away ? budget.left <= 0 && 'text-positive' : budget.left < 0 && 'text-destructive'))}>{figure}</span>
      </span>
      {!plain && !none && <span className="py-1"><BudgetBar spent={away ? Math.min(spent, budget.total) : spent} total={budget.total} ink={categoryInk(place)} /></span>}
      {!plain && (none
        ? <span className="text-xs text-muted-foreground">No budget yet{usual !== null && <>, usually <span className="whitespace-nowrap">{glance(usual)}</span></>}</span>
        : yearly ? <span className="text-xs tabular-nums text-muted-foreground">{percentOf(spent, budget.total)}% of {glance(budget.total)}</span>
          : <BudgetLine spent={spent} total={budget.total} carried={budget.carried} month={month} />)}
    </span>
  );
  return <OpenRow open={open} onToggle={onToggle} face={face}><div className="flex min-w-0 flex-col gap-4">{children}</div></OpenRow>;
}

export const SMALL_LINK = cn('inline-flex min-h-11 items-center justify-end rounded text-xs text-muted-foreground underline decoration-border underline-offset-4 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground', FOCUS);
const Was = ({ now, was }: { now: number; was: number }) => (now === was ? null : <span className="whitespace-nowrap text-xs text-muted-foreground">was {pounds(was)}</span>);
// The last column holds "was £280.00" from the start, so the amounts do not shift when it shows.
const SUMS = 'grid grid-cols-[minmax(0,1fr)_auto_minmax(4.5rem,auto)] items-center gap-x-3 [@container(min-width:24rem)]:grid-cols-[minmax(0,1fr)_auto_minmax(5.5rem,auto)]';

/** One line of the sum: what it is, the amount, and what can be done about it. On the narrowest phones a result has its label on a line of its own. */
function Sum({ label, amount, bad, strong, children }: { label: string; amount: string; bad?: boolean; strong?: boolean; children?: ReactNode }) {
  return (
    <div className={strong ? 'col-span-3 flex flex-wrap items-center justify-end gap-x-3 [@container(min-width:24rem)]:contents' : 'contents'}>
      <dt className={cn('text-sm', strong ? 'w-full pt-1 [@container(min-width:24rem)]:w-auto [@container(min-width:24rem)]:py-1' : 'py-1')}>{label}</dt>
      <dd className={cn('text-right font-bold tabular-nums', strong ? 'text-base' : 'text-sm', bad && 'text-destructive')}>{amount}</dd>
      <dd className="flex min-h-9 min-w-[4.5rem] items-center justify-end text-right tabular-nums">{children}</dd>
    </div>
  );
}

/** What a pressed row opens into: the month as a sum whose first line can be changed, then its lines. */
export function BudgetPanel({ row: { category, budget, was, spent, usual }, month, unknown, plan, more, text, onType, saving, onSave, onUndo, onForget, lines, onLine, onName }: {
  row: CategoryMonth;
  month: string;
  unknown: boolean;
  /** Every budget as saved, and how much more the amounts being tried come to. */
  plan: Plan;
  more: number;
  /** The amount being tried, as typed. */
  text: string | undefined;
  onType: (text: string) => void;
  /** Said on the button. */
  saving: string | null;
  onSave: () => void;
  onUndo: () => void;
  onForget: () => void;
  lines: readonly BudgetItem[];
  onLine: (line: BudgetItem | null) => void;
  onName: () => void;
}) {
  const field = `budget-${category.id}-amount`;
  const away = category.group === 'savings';
  const shown = text ?? asTyped(budget.amount);
  const wrong = shown.trim() !== '' && poundsOf(shown) === null;
  const changed = budget.amount !== was.amount;
  const [spare, spareWas] = [spareOfPay(plan.pay, plan.budgeted + more), spareOfPay(plan.pay, plan.budgeted)];
  const together = addPounds(...lines.map(line => lineAmount(line, category.group)));
  const step = (way: 1 | -1) => onType(asTyped(stepBudget(budget.amount, way)));
  const payments = <ThingName thing={categoryKey(category.name)} className={SMALL_LINK}>Payments<span className="sr-only"> in {category.name}</span></ThingName>;
  return (
    <>
      {away ? !unknown && spent > 0 && (
        <dl className={SUMS}><Sum label={`Put away in ${nameOf(month)}`} amount={pounds(spent)}>{payments}</Sum></dl>
      ) : (
        <form noValidate aria-label={`${category.name} budget`} onSubmit={(e: FormEvent) => { e.preventDefault(); if (changed) onSave(); }} className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={field} className="text-sm">Budget<span className="block text-xs text-muted-foreground">a month</span></label>
            <span className="flex items-center rounded-full bg-card">
              <button type="button" aria-label="Less" aria-disabled={budget.amount <= 0} onClick={() => { if (budget.amount > 0) step(-1); }} className={cn('grid size-11 place-items-center rounded-full aria-disabled:opacity-40', PRESS)}><Minus aria-hidden="true" className="size-4" /></button>
              <span className="flex items-center text-lg font-bold">
                £
                {/* As wide as what is in it, so the pound sign stays beside the figure. */}
                <input
                  id={field}
                  inputMode="decimal"
                  autoComplete="off"
                  value={shown}
                  aria-invalid={wrong}
                  onFocus={e => e.target.select()}
                  onChange={e => onType(e.target.value)}
                  className={cn('min-h-11 min-w-11 rounded bg-transparent p-0 tabular-nums', FOCUS)}
                  style={{ width: `calc(${Math.min(9, Math.max(2, shown.length))}ch + 4px)` }}
                />
              </span>
              <button type="button" aria-label="More" onClick={() => step(1)} className={cn('grid size-11 place-items-center rounded-full', PRESS)}><Plus aria-hidden="true" className="size-4" /></button>
            </span>
          </div>
          {wrong && <p role="alert" className="text-right text-xs text-destructive">Type an amount such as 250 or 12.50</p>}
          {usual !== null && usual !== budget.amount && !unknown && (
            <button type="button" onClick={() => { onType(asTyped(usual)); focusRow(category.id); }} className={cn(SMALL_LINK, '-my-3 self-end')}>Use your usual {glance(usual)}</button>
          )}
          <dl aria-live="polite" className={SUMS}>
            {!unknown && (
              <>
                {budget.carried !== 0 && (
                  <Sum label={`From ${nameOf(month, -1).slice(0, 3)}`} amount={signed(budget.carried, formatGBP)}>
                    {was.carried !== 0 && <button type="button" onClick={onForget} aria-label="Forget earlier months" className={SMALL_LINK}>Forget</button>}
                  </Sum>
                )}
                <Sum label="Spent" amount={spent > 0 ? `−${formatGBP(spent)}` : formatGBP(0)}>{payments}</Sum>
                {(budget.amount > 0 || spare !== null) && <div aria-hidden="true" className="col-span-3 my-1 border-t border-border" />}
                {budget.amount > 0 && (
                  <Sum strong bad={budget.left < 0} label={budget.left < 0 ? `Over, comes off ${nameOf(month, 1)}` : `Left in ${nameOf(month)}`} amount={formatGBP(Math.abs(budget.left))}>
                    {was.amount > 0 && <Was now={budget.left} was={was.left} />}
                  </Sum>
                )}
              </>
            )}
            {spare !== null && spareWas !== null && <Sum strong label="Spare each month" amount={pounds(spare)} bad={spare < 0}><Was now={spare} was={spareWas} /></Sum>}
          </dl>
          {changed && (
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="h-11 border-transparent bg-card" onClick={onUndo}>Undo</Button>
              <Button type="submit" className="h-11 flex-1">{saving}</Button>
            </div>
          )}
        </form>
      )}

      <section aria-label={`Lines in ${category.name}`} className={cn((!away || spent > 0) && 'border-t border-border pt-4')}>
        <h3 className="flex justify-between gap-3 text-xs"><b>Lines</b>{lines.length > 0 && <span className="text-muted-foreground">{away ? 'put away a month' : 'usual cost a month'}</span>}</h3>
        <ul>
          {lines.map(line => (
            <li key={line.id}>
              <button type="button" onClick={() => onLine(line)} className={cn('flex min-h-11 w-full items-center gap-3 rounded-lg text-sm', PRESS)}>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{line.name}{line.provider && <span className="text-xs text-muted-foreground"> {line.provider}</span>}{!away && line.everyWeeks && line.spent > 0 && <span className="block text-xs text-muted-foreground">{formatGBP(costEachTime(line.spent, line.everyWeeks))} {everyText(line.everyWeeks)}</span>}</span>
                {lineAmount(line, category.group) > 0 && <span className="shrink-0 font-bold tabular-nums">{formatGBP(lineAmount(line, category.group))}</span>}
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
        {/* What comes round is easy to leave out of a month's budget. */}
        {!away && together > budget.amount && lines.some(line => line.everyWeeks) && (
          <button type="button" onClick={() => { onType(asTyped(together)); focusRow(category.id); }} className={cn(SMALL_LINK, 'justify-start text-left')}>Make the budget {formatGBP(together)}, what the lines come to</button>
        )}
        <div className="flex flex-wrap justify-between gap-x-4">
          <button type="button" onClick={() => onLine(null)} className={cn(LINK, 'my-0')}>Add a line</button>
          <button type="button" onClick={onName} className={cn(LINK, 'my-0')}>Name, kind or delete</button>
        </div>
      </section>
    </>
  );
}
