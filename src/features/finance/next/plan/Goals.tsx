import type { ReactNode } from 'react';
import { stepBudget } from '@/lib/finance/budget-plan';
import { monthsCovered, targetMonths, type NeedsCost } from '@/lib/finance/emergency-fund';
import { isSaving, monthsUntil, type GoalPlan } from '@/lib/finance/goal-plan';
import { formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import type { BankAccount, Goal } from '../../finance-types';
import { BankLogo } from '../../components/BankLogo';
import { ShareBar, ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { glance, pounds } from '../spending/budgets-model';
import { CARD, OpenRow } from '../ui';
import { focusOn, GoRow, goTo, Line, Mark, PILL, Stepper, TEXT_LINK, TONE, When } from './bits';
import { goalStatus, inOrder, monthAt, monthsNamed, span } from './plan-model';

export const rowId = (goalId: string) => `goal-${goalId}`;

export interface GoalActs {
  onAdd: () => void;
  onMoney: (goal: Goal) => void;
  onEdit: (goal: Goal) => void;
  onPayments: (goal: Goal) => void;
  onArchive: (goal: Goal, archived: boolean) => void;
  /** Wanted by the month it is reached. */
  onMove: (goal: Goal, months: number) => void;
}

const newest = (goal: Goal) => goal.contributions.reduce<Goal['contributions'][number] | null>((last, c) => (!last || c.date > last.date ? c : last), null);
const amounts = (goal: Goal) => `${glance(goal.currentAmount)} of ${glance(goal.targetAmount)}`;

/** Every goal by the month it is reached. A row opens to change what it gets a month, and for what can be done with it. */
export function Goals({ goals, accounts, today, needs, plan, saved, before, parts, trying, spend, needed, open, onToggle, onPart, acts }: {
  goals: readonly Goal[];
  accounts: readonly BankAccount[];
  today: string;
  /** What a month of needs has cost. Null when it is not known. */
  needs: NeedsCost | null;
  /** With what is being tried, as saved, and as tried but with no spend. */
  plan: GoalPlan;
  saved: GoalPlan;
  before: GoalPlan;
  parts: ReadonlyMap<string, number>;
  /** An amount or a spend is being tried, so dates are not what is saved. */
  trying: boolean;
  spend: { amount: number; month: number } | null;
  /** The least a goal needs a month to be reached in time. */
  needed: (goal: Goal, by: number) => number | null;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onPart: (goalId: string, amount: number) => void;
  acts: GoalActs;
}) {
  const rows = inOrder(goals, saved);
  const archived = goals.filter(goal => goal.status === 'archived');
  const saving = rows.filter(isSaving);
  const toGo = saving.reduce((sum, goal) => sum + goal.targetAmount - goal.currentAmount, 0);
  const funded = saving.filter(goal => (parts.get(goal.id) ?? 0) > 0);

  const face = (goal: Goal) => {
    const [part, done] = [parts.get(goal.id) ?? 0, plan.doneIn.get(goal.id) ?? null];
    const status = goalStatus(goal, part, done, today);
    const full = !isSaving(goal);
    const wait = done === null ? 0 : done - (before.doneIn.get(goal.id) ?? done);
    const [month, year] = done === null ? ['–'] : monthAt(today, done).split(' ');
    const percent = goal.targetAmount > 0 ? Math.round((goal.currentAmount / goal.targetAmount) * 100) : 0;
    return (
      <span id={rowId(goal.id)} className="flex scroll-mt-4 items-center gap-3">
        {full ? <When top="Now" /> : <When top={month} under={year} />}
        <Mark sign={goal.emoji || '🎯'} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap justify-between gap-x-3 text-sm font-bold">
            <span className="min-w-0 [overflow-wrap:anywhere]">{goal.name}</span>
            {status && <span className={cn('whitespace-nowrap', TONE[status.tone])}>{status.text}</span>}
          </span>
          <ShareBar value={goal.currentAmount} of={goal.targetAmount} thin />
          <span className="flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-muted-foreground">
            <span>{amounts(goal)} <span className="ml-1">{percent}%</span></span>
            {!full && (wait > 0 ? <b className="ml-auto whitespace-nowrap text-chart-4">+{span(wait)}</b> : <span className="ml-auto whitespace-nowrap">{glance(part)}/mo</span>)}
          </span>
        </span>
      </span>
    );
  };

  const box = (goal: Goal) => {
    const [part, done, by] = [parts.get(goal.id) ?? 0, plan.doneIn.get(goal.id) ?? null, monthsUntil(today, goal.targetDate)];
    const full = !isSaving(goal);
    const late = !full && by !== null && (done === null || done > by);
    const least = late ? needed(goal, by) : null;
    const wanted = by === null ? '' : formatMonthYear(goal.targetDate);
    const last = newest(goal);
    const account = accounts.find(a => a.id === last?.bankAccountId);
    const fund = goal.isEmergencyFund ? needs : null;
    const covers = fund ? monthsCovered(goal.currentAmount, fund.amount) : 0;
    const aim = fund && !full ? targetMonths(goal.targetAmount, fund.amount) : null;
    return (
      <div className="flex min-w-0 flex-col gap-1">
        {!full && <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm"><label htmlFor={`${rowId(goal.id)}-part`}>Put away a month</label><Stepper id={`${rowId(goal.id)}-part`} label={`Put away a month for ${goal.name}`} amount={part} step={way => stepBudget(part, way)} onSet={amount => onPart(goal.id, amount)} /></div>}
        {late && (
          <div className="flex flex-col gap-2 py-2 text-sm">
            <b>{least !== null ? `${glance(least)} a month makes ${wanted}.` : by < 1 ? `${wanted} has ${by < 0 ? 'gone by' : 'come'}.` : `${wanted} is out of reach.`}</b>
            <span className="flex flex-wrap gap-2 empty:hidden">
              {least !== null && <button type="button" className={PILL} onClick={() => { onPart(goal.id, least); focusOn(rowId(goal.id)); }}>Put away {glance(least)}</button>}
              {/* Only to a date that what is saved really makes. */}
              {done !== null && !trying && <button type="button" className={PILL} onClick={() => { acts.onMove(goal, done); focusOn(rowId(goal.id)); }}>Move to {monthAt(today, done)}</button>}
            </span>
          </div>
        )}
        <dl>
          {!full && <Line label="Still to save" className="font-bold">{pounds(goal.targetAmount - goal.currentAmount)}</Line>}
          {fund && (
            <>
              <Line label="Covers">{covers}{aim !== null && ` of ${aim}`} {(aim ?? covers) === 1 ? 'month' : 'months'}</Line>
              <Line label="Needs cost">{glance(fund.amount)} a month<span className="block text-xs text-muted-foreground">{monthsNamed(fund.months)}</span></Line>
            </>
          )}
          {goal.startDate && <Line label="Started">{formatMonthYear(goal.startDate)}</Line>}
          {wanted && <Line label="Wanted by">{wanted}</Line>}
          {goal.isEmergencyFund && <Line label="Kept for">Emergencies</Line>}
          {account && <Line label="Kept in"><ThingName thing={keyOf('account', account.id)} className={TEXT_LINK}><BankLogo name={account.issuer} className="size-6" />{account.name}</ThingName></Line>}
          <Line label="Last paid in">{last ? <button type="button" className={TEXT_LINK} onClick={() => acts.onPayments(goal)}>{glance(last.amount)} on {formatDayMonth(last.date, { withYear: last.date.slice(0, 4) !== today.slice(0, 4) })}</button> : 'Nothing yet'}</Line>
        </dl>
        <div className="flex flex-wrap gap-2 pt-1 [&>button]:flex-auto">
          <button type="button" className={PILL} onClick={() => acts.onMoney(goal)}>Add money</button>
          <button type="button" className={PILL} onClick={() => acts.onEdit(goal)}>Edit</button>
          <button type="button" className={PILL} onClick={() => { acts.onArchive(goal, true); focusOn(rowId('archived')); }}>Archive</button>
        </div>
      </div>
    );
  };

  const list: [number, ReactNode][] = rows.map(goal => [
    isSaving(goal) ? saved.doneIn.get(goal.id) ?? Infinity : 0,
    <OpenRow key={goal.id} open={open.has(goal.id)} onToggle={() => onToggle(goal.id)} face={face(goal)}>{box(goal)}</OpenRow>,
  ]);
  if (spend) {
    const [month, year] = monthAt(today, spend.month).split(' ');
    const at = list.findIndex(([when]) => when >= Math.max(1, spend.month));
    list.splice(at < 0 ? list.length : at, 0, [spend.month, (
      <GoRow key="what-if" onClick={() => goTo('what-if-go')}>
        <When top={month} under={year} /><Mark sign="?" /><span className="min-w-0 flex-1 text-sm">What if</span><b className="shrink-0 text-sm tabular-nums">−{glance(spend.amount)}</b>
      </GoRow>
    )]);
  }

  return (
    <section id="plan-goals" aria-label="Goals" className={cn(CARD, 'min-w-0 scroll-mt-4 p-4 sm:p-6')}>
      <h2 className="flex items-baseline justify-between gap-3 text-base font-bold">Goals{toGo > 0 && <span className="text-sm font-normal tabular-nums text-muted-foreground">{glance(toGo)} to go</span>}</h2>
      {rows.length === 0 && <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 text-sm text-muted-foreground">No goals yet. Add one to start.<button id={rowId('add')} type="button" className={cn(PILL, 'bg-muted text-foreground')} onClick={acts.onAdd}>Add a goal</button></p>}
      <ul className="-mb-3">
        {list.map(([, row]) => row)}
        {archived.length > 0 && (
          <OpenRow open={open.has('archived')} onToggle={() => onToggle('archived')} face={<span id={rowId('archived')} className="scroll-mt-4 text-sm text-muted-foreground">{archived.length} archived {archived.length === 1 ? 'goal' : 'goals'}</span>}>
            <ul className="-my-2">
              {archived.map(goal => (
                <li key={goal.id} className="flex min-h-14 items-center gap-3 border-t border-border text-sm first:border-t-0">
                  <button type="button" onClick={() => acts.onEdit(goal)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span aria-hidden="true" className="text-lg leading-none">{goal.emoji || '🎯'}</span>
                    <span className="flex min-w-0 flex-col"><span className="[overflow-wrap:anywhere]">{goal.name}</span><span className="text-xs tabular-nums text-muted-foreground">{amounts(goal)}</span></span>
                  </button>
                  <button type="button" className={cn(PILL, 'shrink-0')} onClick={() => { acts.onArchive(goal, false); focusOn(rowId(goal.id)); }}>Bring back<span className="sr-only"> {goal.name}</span></button>
                </li>
              ))}
            </ul>
          </OpenRow>
        )}
      </ul>
      {funded.length > 1 && <p className="pt-3 text-xs text-muted-foreground">Dates assume a finished goal’s money moves on to the rest.</p>}
    </section>
  );
}
