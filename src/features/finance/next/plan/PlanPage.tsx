import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from '@/components/ui/icons';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet } from '@/components/ui/sheet';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useToast } from '@/hooks/use-toast';
import { withMoves } from '@/lib/finance/balance-forecast';
import { accountWorth } from '@/lib/finance/bank-groups';
import { addPounds } from '@/lib/finance/budget-plan';
import { addMonths, getDaysInMonth, toISODate } from '@/lib/finance/dates';
import { monthlyNeedsCost } from '@/lib/finance/emergency-fund';
import { isSaving, neededFor, partsTotal, planGoals, plannedMoves, savedParts, shareOut, type PlannedSpend } from '@/lib/finance/goal-plan';
import { isPensionAccount } from '@/lib/finance/net-worth';
import { paydaysMet } from '@/lib/finance/pay-received';
import { annualPensionContribution, qualifyingNiYearsFromPayslips } from '@/lib/finance/retirement';
import { stateInMonth } from '@/lib/finance/scenario';
import { cn } from '@/lib/utils';
import type { BankAccount, Goal } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';
import { useBalanceForecast } from '../../useBalanceForecast';
import { useFinanceTotals } from '../../useFinanceTotals';
import { useScenarioState } from '../../useScenarioState';
import { poundsOf } from '../../utils/calculations';
import { useAskedToAdd } from '../add/useAskedToAdd';
import { followedAccounts } from '../accounts/accounts-model';
import { PageHead } from '../PageHead';
import { glance, pounds } from '../spending/budgets-model';
import { CARD, STACK } from '../ui';
import { GoalForm, GoalPayments, goesIn, MoneyForm, type GoalEdit, type MoneyIn } from './GoalForms';
import { focusOn, pressAt } from './bits';
import { Goals, rowId, type GoalActs } from './Goals';
import { Later } from './Later';
import { NextDays } from './NextDays';
import { HORIZON, laterLife, longestWait, monthAt, spendAnswer } from './plan-model';
import { PlanSettings, type LaterSettings } from './PlanSettings';
import { PutAway } from './PutAway';
import { WhatIf, type Asked } from './WhatIf';

type Card = { kind: 'goal'; id: string | null } | { kind: 'money' | 'payments'; id: string } | { kind: 'settings' };
/** The amounts being tried: what single goals were given, then a total shared out in those proportions. */
interface Trial { parts: Readonly<Record<string, number>>; total: number | null }
const NOTHING: Trial = { parts: {}, total: null };
/** Without any one of these, a month's needs spend would be wrong. */
const NEEDS_LISTS = ['bank_accounts', 'budget_categories', 'transactions', 'transfer_dismissals', 'transfer_links', 'transfer_single_legs', 'transaction_netting', 'transaction_splits'];
/** The address of each part. `/finance/plan` alone opens the page at its top. */
const PARTS: Record<string, string> = { goals: 'plan-goals', forecast: 'plan-forecast', scenarios: 'plan-scenarios', retirement: 'plan-retirement' };

const monthOf = (today: string, ahead: number) => {
  const [year, month] = addMonths(today.slice(0, 7), ahead).split('-').map(Number) as [number, number];
  return { year, month, days: getDaysInMonth(year, month - 1) };
};

/** Plan: one amount put away each month, and what it does to the next 60 days, every goal and later life. */
export default function PlanPage() {
  const {
    bankAccounts, bankHolidaysList, budgetCategories, budgets, currentLoadGenerations, goals, hasLoaded, investmentHoldings, mockTransactions, payslips, profileId, profiles, received,
    saveDataToSupabase, setBankAccounts, setGoals, settings, unloaded, updateProfile,
  } = useFinanceData();
  const { goalsBudget, monthlyIncome, spendingBudget, totalBudget } = useFinanceTotals();
  // One forecast for the page: What if reads the same bank matches.
  const { forecast, ready, exclusionsUnreliable, payments } = useBalanceForecast();
  const position = useScenarioState(payments);
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { pathname } = useLocation();
  const wanted = useSearchParams()[0].get('goal');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [card, setCard] = useState<Card>({ kind: 'settings' });
  // The card keeps its contents while it closes.
  const [cardOpen, setCardOpen] = useState(false);
  const [trial, setTrial] = useState<Trial>(NOTHING);
  const [asked, setAsked] = useState<Asked>({ text: '', month: 0, on: false });
  const [niTyped, setNiTyped] = useState<number | null>(null);
  const today = toISODate(new Date());
  const needs = useMemo(
    () => (!hasLoaded || NEEDS_LISTS.some(list => unloaded.includes(list)) ? null : monthlyNeedsCost(budgetCategories, budgets.spent, mockTransactions, today)),
    [hasLoaded, unloaded, budgetCategories, budgets, mockTransactions, today],
  );

  const show = (next: Card) => { setCard(next); setCardOpen(true); };
  useAskedToAdd(() => show({ kind: 'goal', id: null }));
  // An old address, or a link from another page, lands on its own part.
  useEffect(() => {
    const goal = goals.find(g => g.id === wanted);
    const row = goal?.status === 'archived' ? 'archived' : goal?.id;
    if (row) setOpen(now => new Set(now).add(row));
    document.getElementById(row ? rowId(row) : PARTS[pathname.split('/')[3] ?? ''] ?? '')?.scrollIntoView({ block: 'start' });
    // The address is what asks. The goals change with every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, pathname]);

  /* ---- What is put away, and what is being tried ---- */
  const saved = useMemo(() => savedParts(goals), [goals]);
  const parts = useMemo(() => {
    const given = new Map([...saved].map(([id, amount]) => [id, trial.parts[id] ?? amount]));
    return trial.total === null ? given : shareOut(given, trial.total);
  }, [saved, trial]);
  const total = partsTotal(parts);
  const changed = [...saved].some(([id, amount]) => parts.get(id) !== amount);
  /** Of a month's pay, once everything else in Budgets is paid for. */
  const free = monthlyIncome > 0 && spendingBudget.amount > 0 ? addPounds(monthlyIncome, goalsBudget, -totalBudget) : null;
  const givePart = (id: string, amount: number) => setTrial({ parts: { ...Object.fromEntries(parts), [id]: amount }, total: null });

  const amount = poundsOf(asked.text) ?? 0;
  const spend = useMemo<PlannedSpend | null>(() => (asked.on && amount > 0 ? { amount, month: asked.month } : null), [asked.on, asked.month, amount]);

  /* ---- What it comes to ---- */
  const savedPlan = useMemo(() => planGoals(goals, saved, HORIZON), [goals, saved]);
  const before = useMemo(() => planGoals(goals, parts, HORIZON), [goals, parts]);
  const plan = useMemo(() => (spend ? planGoals(goals, parts, HORIZON, spend) : before), [goals, parts, spend, before]);
  const planned = useMemo(() => (forecast.available === true ? withMoves(forecast, plannedMoves({
    today, total, spend, bankHolidays: bankHolidaysList,
    paidIn: goals.flatMap(goal => (goal.status === 'archived' ? [] : goal.contributions)),
    paydays: [
      ...paydaysMet(received.pays).filter(day => day >= `${addMonths(today.slice(0, 7), -1)}-01` && day <= today).sort(),
      ...forecast.events.filter(event => event.kind === 'pay').map(event => event.date),
    ],
  })) : null), [forecast, today, total, goals, received, spend, bankHolidaysList]);

  const setAside = addPounds(totalBudget, -goalsBudget, -spendingBudget.amount);
  const stateIn = (ahead: number) => stateInMonth(position, { ahead, days: monthOf(today, ahead).days }, { afterBudgets: free === null ? null : addPounds(free, setAside), putAway: total, setAside });
  const found = spend && spendAnswer(spend.amount, spend.month, stateIn);
  // Without pay or a budget, later months are measured by the cash alone: a month it "fits" in says nothing about this one.
  const answer = found && free === null ? { ...found, fitsIn: null } : found;
  const inDays = spend !== null && planned?.events.some(event => event.kind === 'spend') ? planned : null;

  /* ---- Later in life ---- */
  const profile = profiles.find(p => p.id === profileId) ?? null;
  const fromPayslips = useMemo(() => qualifyingNiYearsFromPayslips(payslips), [payslips]);
  const now: LaterSettings = {
    birthYear: profile?.birthYear ?? null,
    retirementAge: profile?.retirementAge || 68,
    pensionGrowthPercent: profile?.pensionGrowthPercent ?? 0,
    niYears: niTyped ?? fromPayslips,
  };
  const pot = addPounds(...bankAccounts.filter(a => !a.closedOn && isPensionAccount(a)).map(a => accountWorth(a, investmentHoldings).held));
  const yearly = annualPensionContribution(settings.grossSalary ?? 0, settings.personalPensionPercent ?? 0, settings.employerPensionPercent ?? 0);
  const laterWith = (over: readonly number[]) => (now.birthYear === null ? null : laterLife({
    birthYear: now.birthYear, stopAt: now.retirementAge, growth: now.pensionGrowthPercent, niYears: now.niYears, pot, yearly, over, thisYear: Number(today.slice(0, 4)),
  }));
  const later = laterWith(plan.over);
  const laterBefore = spend ? laterWith(before.over) : later;
  const last = plan.allDoneIn === null ? undefined : goals.find(goal => plan.doneIn.get(goal.id) === plan.allDoneIn);

  /* ---- Saving ---- */
  /** The goals as the database has them, while saves are on their way: what one that fails goes back to. */
  const stored = useRef({ goals, waiting: 0 });
  /** `builtAt` is the load the list came from, taken when a card asks first and saves later. */
  const save = async (next: Goal[], done: string, builtAt = currentLoadGenerations()) => {
    // Amounts moved and moved back are not a change, and must not come back as one once the goals are different.
    if (!changed) setTrial(NOTHING);
    const was = stored.current;
    if (was.waiting === 0) was.goals = goals;
    was.waiting += 1;
    setGoals(next);
    // One that fails says so itself. What was saved goes back, so it can be tried again.
    const ok = await saveDataToSupabase('goals', next, builtAt);
    was.waiting -= 1;
    if (ok) { was.goals = next; toast({ title: done }); } else setGoals(current => (current === next ? was.goals : current));
    return ok;
  };
  const change = (id: string, next: Partial<Goal>, done: string, builtAt = currentLoadGenerations()) => save(goals.map(goal => (goal.id === id ? { ...goal, ...next } : goal)), done, builtAt);
  const saveParts = async () => {
    const ok = await save(goals.map(goal => (parts.has(goal.id) ? { ...goal, monthlyContribution: parts.get(goal.id) } : goal)), `${glance(total)} a month saved`);
    // Anything tried since stays.
    if (ok) setTrial(current => (current === trial ? NOTHING : current));
  };
  // The balances now, not when the money was noted: a bank sync, or more money, may have come since.
  const accountsNow = useRef(bankAccounts);
  useEffect(() => { accountsNow.current = bankAccounts; }, [bankAccounts]);
  /** The bank payment itself moves these, so money noted against one must not. */
  const followed = useMemo(() => followedAccounts(bankAccounts, mockTransactions), [bankAccounts, mockTransactions]);
  /** Moves an account's balance with money noted against it. */
  const moveBalance = async (account: BankAccount, by: number) => {
    if (followed.has(account.id)) return;
    const moved = (list: BankAccount[], amount: number, typed: (balance: number) => Partial<BankAccount>) => list.map(a => {
      if (a.id !== account.id) return a;
      const balance = addPounds(a.balance, amount);
      return { ...a, balance, ...typed(balance) };
    });
    // A typed balance moves too, or the first payment to follow would start from the old one.
    const retyped = (balance: number) => (account.balanceTypedOn ? { balanceTyped: balance, balanceTypedOn: today } : {});
    setBankAccounts(current => moved(current, by, retyped));
    accountsNow.current = moved(accountsNow.current, by, retyped);
    if (!await saveDataToSupabase('accounts', { bankAccounts: accountsNow.current })) {
      setBankAccounts(current => moved(current, -by, () => ({ balanceTyped: account.balanceTyped, balanceTypedOn: account.balanceTypedOn })));
    }
  };
  const saveGoal = (id: string | null, edit: GoalEdit) => {
    setCardOpen(false);
    // The database allows one emergency fund.
    const others = edit.isEmergencyFund ? goals.map(goal => (goal.id === id ? goal : { ...goal, isEmergencyFund: false })) : goals;
    const key = id ?? `g_${Date.now()}`;
    // Its amount is what was just typed; the others keep what is being tried.
    if (changed) setTrial({ parts: Object.fromEntries([...parts].filter(([other]) => other !== key)), total: null });
    setOpen(current => new Set(current).add(key));
    void save(id ? others.map(goal => (goal.id === id ? { ...goal, ...edit } : goal)) : [...others, { ...edit, id: key, status: 'active', contributions: [] }], id ? `${edit.name} saved` : `${edit.name} added`);
  };
  const addMoney = async (goal: Goal, { amount: paid, date, note, accountId }: MoneyIn) => {
    setCardOpen(false);
    const ok = await change(goal.id, { currentAmount: addPounds(goal.currentAmount, paid), contributions: [{ id: `c_${Date.now()}`, amount: paid, date, note, bankAccountId: accountId }, ...goal.contributions] }, `${pounds(paid)} added to ${goal.name}`);
    const account = bankAccounts.find(a => a.id === accountId);
    if (ok && account) await moveBalance(account, goesIn(account) ? paid : -paid);
  };
  const removePayment = (goal: Goal, id: string) => {
    const paid = goal.contributions.find(c => c.id === id);
    if (!paid) return;
    const account = bankAccounts.find(a => a.id === paid.bankAccountId);
    const builtAt = currentLoadGenerations();
    askDelete({
      title: 'Delete this payment in?',
      description: `Takes ${pounds(paid.amount)} off ${goal.name}${!account || followed.has(account.id) ? '' : goesIn(account) ? ` and off ${account.name}` : ` and puts it back in ${account.name}`}. This can’t be undone.`,
      returnFocusTo: () => pressAt('goal-paid-in'),
      onConfirm: async () => {
        const ok = await change(goal.id, { currentAmount: Math.max(0, addPounds(goal.currentAmount, -paid.amount)), contributions: goal.contributions.filter(c => c.id !== id) }, 'Payment in deleted', builtAt);
        if (ok && account) await moveBalance(account, goesIn(account) ? -paid.amount : paid.amount);
      },
    });
  };
  const removeGoal = (goal: Goal) => {
    const builtAt = currentLoadGenerations();
    const left = goals.filter(g => g.id !== goal.id);
    const next = rowId(left.find(g => g.status !== 'archived')?.id ?? 'add');
    askDelete({
      name: goal.name,
      description: 'Deletes the goal and its list of payments in. This can’t be undone.',
      returnFocusTo: () => pressAt(next),
      onConfirm: () => { setCardOpen(false); void save(left, `${goal.name} deleted`, builtAt); focusOn(next); },
    });
  };
  const saveSettings = ({ niYears, ...next }: LaterSettings) => {
    setCardOpen(false);
    setNiTyped(niYears === fromPayslips ? null : niYears);
    if (profile && (next.birthYear !== now.birthYear || next.retirementAge !== now.retirementAge || next.pensionGrowthPercent !== now.pensionGrowthPercent)) void updateProfile(profile.id, next);
  };
  const acts: GoalActs = {
    onAdd: () => show({ kind: 'goal', id: null }),
    onMoney: goal => show({ kind: 'money', id: goal.id }),
    onEdit: goal => show({ kind: 'goal', id: goal.id }),
    onPayments: goal => show({ kind: 'payments', id: goal.id }),
    onArchive: (goal, archived) => void change(goal.id, { status: archived ? 'archived' : 'active' }, archived ? `${goal.name} archived` : `${goal.name} is back`),
    onMove: (goal, months) => {
      const { year, month, days } = monthOf(today, months);
      void change(goal.id, { targetDate: `${year}-${String(month).padStart(2, '0')}-${days}` }, `${goal.name} is now wanted by ${monthAt(today, months)}`);
    },
  };

  const noGoals = unloaded.includes('goals');
  const subject = card.kind === 'settings' || card.id === null ? null : goals.find(goal => goal.id === card.id) ?? null;
  const spare = free === null ? null : addPounds(free, -total);
  return (
    <div className={STACK}>
      <PageHead subtitle={null}>
        <Button type="button" variant="outline" className="h-11 border-transparent bg-card px-4 shadow-card" onClick={() => show({ kind: 'settings' })}>Settings</Button>
        <Button type="button" className="h-11 whitespace-nowrap px-4" onClick={acts.onAdd}><Plus aria-hidden="true" />Goal</Button>
      </PageHead>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 lg:gap-6 [@container(min-width:46rem)]:grid-cols-2 [@container(min-width:90rem)]:grid-cols-3">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6 [@container(min-width:90rem)]:contents">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6">
            {goals.some(isSaving) && <PutAway total={total} top={Math.ceil(Math.max(free ?? 0, partsTotal(saved) * 2, 500) / 100) * 100} spare={spare} onTotal={next => setTrial(current => ({ ...current, total: next }))} />}
            <div id="plan-scenarios" className="scroll-mt-4">
              <WhatIf
                asked={asked} onAsk={setAsked} today={today} answer={answer} days={inDays}
                wait={longestWait(before, plan)}
                less={later && laterBefore ? { amount: laterBefore.all.finalPot - later.all.finalPot, age: later.stopAt } : null}
              missing={free !== null ? null : monthlyIncome > 0 ? 'No budget set: this month goes by pay, later ones by cash.' : 'No pay set: later months go by cash.'}
              />
            </div>
          </div>
          <NextDays forecast={forecast} planned={planned} ready={ready} accountsFailed={unloaded.includes('bank_accounts')} rough={exclusionsUnreliable} />
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6">
          {noGoals ? <p id="plan-goals" className={cn(CARD, 'p-4 sm:p-6 text-sm text-muted-foreground')}>Your goals did not load.</p> : (
            <Goals
              goals={goals} accounts={bankAccounts} today={today} needs={needs} plan={plan} saved={savedPlan} before={before} parts={parts} trying={changed || spend !== null} spend={spend}
              needed={(goal, by) => neededFor(goal.id, goals, parts, by, spend)}
              open={open}
              onToggle={id => setOpen(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; })}
              onPart={givePart}
              acts={acts}
            />
          )}
          <Later later={later} pot={pot} yearly={yearly} niYears={now.niYears} freed={last && total > 0 ? { months: plan.allDoneIn!, goal: last.name, amount: total } : null} today={today} onSettings={() => show({ kind: 'settings' })} />
        </div>
      </div>

      {changed && (
        // Beside the Add button on a phone.
        <div role="group" aria-label="Not saved yet" className="pointer-events-none sticky bottom-5 z-20 flex max-lg:pr-16 lg:justify-center">
          <div className="pointer-events-auto flex min-w-0 items-center gap-3 rounded-full bg-popover py-2 pl-5 pr-2 text-xs shadow-raised">
            <span role="status" className="min-w-0 tabular-nums"><b className="whitespace-nowrap">{glance(total)} a month</b><span className="block whitespace-nowrap text-muted-foreground">was {glance(partsTotal(saved))}</span></span>
            <Button type="button" variant="outline" className="h-11 bg-card" onClick={() => { setTrial(NOTHING); focusOn('put-away'); }}>Undo</Button>
            <Button type="button" className="h-11" onClick={() => { void saveParts(); focusOn('put-away'); }}>Save</Button>
          </div>
        </div>
      )}

      <Sheet open={cardOpen} onOpenChange={setCardOpen}>
        <PillCardContent aria-describedby={undefined} className="sm:max-w-sm">
          {card.kind === 'settings' && <PlanSettings now={now} later={later} pot={pot} yearly={yearly} payEach={forecast.available === true ? forecast.payPerPayday : 0} onSave={saveSettings} />}
          {card.kind === 'goal' && (subject || card.id === null) && <GoalForm key={card.id ?? 'new'} goal={subject} fund={goals.find(goal => goal.isEmergencyFund && goal.id !== card.id)?.name} cost={needs?.amount ?? null} onSave={edit => saveGoal(card.id, edit)} onDelete={() => { if (subject) removeGoal(subject); }} onPayments={() => { if (subject) setCard({ kind: 'payments', id: subject.id }); }} />}
          {card.kind === 'money' && subject && <MoneyForm key={subject.id} goal={subject} accounts={bankAccounts} followed={followed} onSave={money => void addMoney(subject, money)} />}
          {card.kind === 'payments' && subject && <GoalPayments goal={subject} accounts={bankAccounts} onDelete={id => removePayment(subject, id)} />}
        </PillCardContent>
      </Sheet>
      {deleteDialog}
    </div>
  );
}
