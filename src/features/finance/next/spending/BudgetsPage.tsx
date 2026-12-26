import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet } from '@/components/ui/sheet';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useToast } from '@/hooks/use-toast';
import { categoryName } from '@/lib/finance/budget-carry';
import { usualSpend } from '@/lib/finance/budget-drift';
import { addPounds, spareOfPay, triedBudget } from '@/lib/finance/budget-plan';
import { budgetYear, type YearOfBudget } from '@/lib/finance/budget-year';
import { toISODate } from '@/lib/finance/dates';
import { heldByGoals, isSaving } from '@/lib/finance/goal-plan';
import { cn } from '@/lib/utils';
import { BudgetRebalanceCard } from '../../components/BudgetRebalanceCard';
import type { BudgetCategory, BudgetItem } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { useFinanceTotals } from '../../useFinanceTotals';
import { formatGBP, poundsOf } from '../../utils/calculations';
import { percentOf } from '../income/overview-model';
import { useThings } from '../links/context';
import { PRESS } from '../links/pieces';
import { keyOf, monthName } from '../links/things';
import { PageHead } from '../PageHead';
import { CARD, FIGURE, Seg, STACK, TitleLink } from '../ui';
import { SEG_BOX } from '@/components/shared/segments';
import { monthRange, yearRange, type PaymentWords } from './activity-model';
import { CategoryForm, GROUPS, LineForm, type ComesRound, type Plan } from './BudgetForms';
import { BudgetBar, BudgetLine, BudgetPanel, BudgetRow, focusRow, rowOf, type CategoryMonth } from './BudgetRow';
import { ComesRoundCard, YearPanel } from './BudgetYear';
import { GOALS, GoalsRow } from './GoalsRow';
import { groupPick } from './spending-model';
import { asTyped, effectOf, glance, inOrder, pounds, signed, withCategory, withLine, withLines, type CategoryEdit, type LineEdit } from './budgets-model';

type Editing =
  | { kind: 'category'; category: BudgetCategory | null }
  | { kind: 'line'; category: BudgetCategory; line: BudgetItem | null; round?: ComesRound; pick?: boolean };

/** Sent here from a payment that comes round, to give it a line. */
export interface FromPayment {
  payment: string;
  categoryId: string;
  name: string;
  amount: number;
  /** Other payments at the same shop, filed under the same name. */
  others: string[];
}

const total = (rows: readonly CategoryMonth[], of: (row: CategoryMonth) => number) => addPounds(...rows.map(of));

/** Budgets: what is left in each category this month. A row opens in place, where its amount, its lines and its name are changed. */
export default function BudgetsPage() {
  const data = useFinanceData();
  const { profileId, budgetCategories, budgets, categoryLedger, datedBudget, goals, setBudgetCategories, saveDataToSupabase, unloaded, transferExclusionsFailed } = data;
  const { goalsBudget, monthlyIncome, totalBudget, daysRemainingInMonth, isItemActive, getCategoryBudget } = useFinanceTotals();
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  /** The rows that are open. */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const { updateTransactions, openThing } = useThings();
  const { pathname, state, key: visit } = useLocation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Editing | null>(null);
  // The card keeps its contents while it closes.
  const [cardOpen, setCard] = useState(false);
  const [yearly, setYearly] = useState(false);
  const from = (state as { line?: FromPayment } | null)?.line;
  const [answered, setAnswered] = useState<string | null>(null);
  // The payment can have been opened from this page, which then stays as it is, so each visit is looked at and not only the first.
  if (from && answered !== visit) {
    setAnswered(visit);
    const category = budgetCategories.find(c => c.id === from.categoryId);
    if (category) {
      const line = category.items.find(i => categoryName(i.name) === categoryName(from.name)) ?? null;
      setEditing({ kind: 'line', category, line, round: { name: from.name, amount: from.amount, others: from.others.length } });
      setCard(true);
      setYearly(true);
    }
  }
  const setCardOpen = (on: boolean) => {
    setCard(on);
    // Going back or reloading must not ask again.
    if (!on && from) navigate(pathname, { replace: true, state: null });
  };
  /** Amounts being tried, by category, as typed. Several can be tried before any is saved. */
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const today = toISODate(new Date());
  const month = today.slice(0, 7);

  if (unloaded.includes('budget_categories')) return <p className="text-sm text-muted-foreground">Your budgets did not load. Reload to try again.</p>;
  const unknown = unloaded.includes('transactions');

  /* ---- The month, with what is being tried ---- */
  // With transfers not loaded, own money moved would be part of what is usual.
  const suggest = !unknown && !transferExclusionsFailed;
  const rows = budgetCategories.map((category): CategoryMonth => {
    const spentIn = (m: string) => budgets.spent(category.id, m);
    const [amount, spent] = [getCategoryBudget(category), spentIn(month)];
    if (category.group === 'savings') {
      const budget = { ...budgets.of(category.id, month), left: addPounds(amount, -spent) };
      return { category, budget, was: budget, spent, usual: null };
    }
    const at = (tried: number) => triedBudget(category.history ?? [], month, tried, spentIn);
    return { category, budget: at(poundsOf(typed[category.id] ?? '') ?? amount), was: at(amount), spent, usual: suggest ? usualSpend(spentIn, today) : null };
  });
  const changes = rows.filter(row => row.budget.amount !== row.was.amount);
  const more = total(changes, row => row.budget.amount - row.was.amount);
  // Without the goals, what is spare would be too much.
  const noGoals = unloaded.includes('goals');
  const plan: Plan = { pay: noGoals ? 0 : monthlyIncome, budgeted: totalBudget };
  const tried: Plan = { ...plan, budgeted: totalBudget + more };
  const saving = changes.length === 0 ? null : changes.length === 1 ? `Save £${asTyped(changes[0]!.budget.amount)}` : `Save ${changes.length} changes`;

  const show = (id: string, on: boolean) => setOpen(now => { const next = new Set(now); if (on) next.add(id); else next.delete(id); return next; });
  /** Null lets go of it. The saved amount typed back is not a change, and must not come back as one later. */
  const type = (id: string, text: string | null) => setTyped(({ [id]: _, ...rest }) => (text === null ? rest : { ...rest, [id]: text }));
  const edit = (next: Editing) => { setEditing(next); setCard(true); };

  /* ---- Saving ---- */
  const save = async (changed: BudgetCategory[], done: string) => {
    const next = datedBudget(changed);
    setBudgetCategories(next);
    // One that fails says so itself. What was saved goes back, so it can be tried again.
    const saved = await saveDataToSupabase('budget', next);
    if (saved) toast({ title: done }); else setBudgetCategories(now => (now === next ? budgetCategories : now));
    return saved;
  };
  /** `focus` is the row to go back to: the button that was pressed goes. */
  const saveAmounts = async (focus: string) => {
    // A first budget moves its row up the list, and taking one away moves it down.
    focusRow(focus, changes.some(row => row.category.id === focus && (row.was.amount > 0) !== (row.budget.amount > 0)));
    const amounts = new Map(changes.map(row => [row.category.id, row.budget.amount]));
    const [only] = changes;
    const saved = await save(
      budgetCategories.map(c => (amounts.has(c.id) ? { ...c, budgeted: amounts.get(c.id)! } : c)),
      changes.length === 1 ? `${only!.category.name} is now ${formatGBP(only!.budget.amount)} a month` : `${changes.length} budgets saved`,
    );
    // Kept when it did not save, and so is anything typed since.
    if (saved) setTyped(now => Object.fromEntries(Object.entries(now).filter(([id, text]) => !amounts.has(id) || text !== typed[id])));
  };
  const saveCategory = (was: BudgetCategory | null, next: CategoryEdit) => {
    if (budgetCategories.some(c => c.id !== was?.id && categoryName(c.name) === categoryName(next.name))) {
      toast({ title: `You already have ${next.name}`, variant: 'destructive' });
      return;
    }
    setCardOpen(false);
    void save(withCategory(budgetCategories, was, next), `${next.name} saved`);
    // It moves to another card, and what was pressed goes with the old one.
    if (was && was.group !== next.group) focusRow(was.id);
  };
  const saveLine = (category: BudgetCategory, was: BudgetItem | null, next: LineEdit, amount: number, others: boolean) => {
    // The goal's amount is the one that counts, so the line would not show.
    const goal = category.group === 'savings' && [next.name, category.name].find(name => heldByGoals(goals).has(categoryName(name)));
    if (goal) {
      toast({ title: `${goal} is a goal already`, description: 'Change its amount under Goals.', variant: 'destructive' });
      return;
    }
    // Payments are filed by name, so they would all count in the other category.
    const other = categoryName(was?.name) !== categoryName(next.name) && budgetCategories.find(c => c.id !== category.id && c.id === budgets.ownerOf(next.name));
    if (other) {
      toast({ title: `${next.name} is already in ${other.name}`, description: 'Give this one another name.', variant: 'destructive' });
      return;
    }
    // Read before the card shuts, which forgets the payment.
    const paid = new Set(from && editing?.kind === 'line' && editing.round?.amount !== undefined ? [from.payment, ...(others ? from.others : [])] : []);
    setCardOpen(false);
    void save(withLine(budgetCategories, category, was, next, amount), `${next.name} saved`).then(saved => {
      // Filed under the line, so the year counts it. The owner chose it, so no rule files it again.
      if (saved && paid.size > 0) {
        updateTransactions(now => (!now.some(tx => paid.has(tx.id) && tx.category !== next.name) ? now
          : now.map(tx => (paid.has(tx.id) && tx.category !== next.name ? { ...tx, category: next.name, userModified: true, isReviewed: true, storedCategory: undefined } : tx))));
      }
    });
  };
  const remove = (name: string, what: string, next: BudgetCategory[], focus: string | undefined) => askDelete({
    name,
    description: [`Deletes ${what}, not its payments.`, effectOf(data, next, month), 'This can’t be undone.'].filter(Boolean).join(' '),
    returnFocusTo: () => (focus ? rowOf(focus) : null),
    onConfirm: () => { setCardOpen(false); void save(next, `${name} deleted`); if (focus) focusRow(focus); },
  });
  const removeCategory = (category: BudgetCategory) => {
    const left = budgetCategories.filter(c => c.id !== category.id);
    remove(category.name, 'the category and every line in it', left, (left.find(c => c.group === category.group) ?? left[0])?.id);
  };
  const removeLine = (category: BudgetCategory, line: BudgetItem) =>
    remove(line.name, 'the line', withLines(budgetCategories, category.id, items => items.filter(i => i.id !== line.id)), category.id);
  const forget = ({ category, was }: CategoryMonth) => askDelete({
    title: 'Forget earlier months?',
    description: `Drops ${signed(was.carried, formatGBP)} from ${category.name}. ${monthName(month, month)} is then measured against ${formatGBP(was.amount)} alone. This can’t be undone.`,
    confirmLabel: 'Forget',
    returnFocusTo: () => rowOf(category.id),
    onConfirm: () => { void save(budgetCategories.map(c => (c.id === category.id ? { ...c, history: [{ from: month, amount: c.budgeted }] } : c)), 'Earlier months forgotten'); },
  });

  /* ---- What it comes to ---- */
  // Nothing is known of a year without its payments.
  const inYear = yearly && !unknown;
  const year = month.slice(0, 4);
  const years = new Map<string, YearOfBudget>(inYear ? rows.map(row => [row.category.id, budgetYear(budgets, row.category.id, year)]) : []);
  const shown = !inYear ? rows : rows.filter(row => row.category.group !== 'savings').map((row): CategoryMonth => {
    const { amount, spent, left } = years.get(row.category.id)!;
    const budget = { amount, carried: 0, total: amount, left };
    return { ...row, budget, was: budget, spent, usual: null };
  });
  const rounds = budgetCategories.filter(c => c.group !== 'savings').flatMap(category => category.items.filter(line => line.everyWeeks).map(line => ({ category, line })));
  const spending = shown.filter(row => row.category.group !== 'savings');
  const set = spending.filter(row => row.budget.amount > 0);
  const now = { left: total(set, r => r.budget.left), total: total(set, r => r.budget.total), carried: total(set, r => r.budget.carried), spent: total(set, r => r.spent), amount: total(set, r => r.budget.amount) };
  const over = unknown ? undefined : [...set].sort((a, b) => a.budget.left - b.budget.left).find(row => row.budget.left < 0);
  const away = rows.filter(row => row.category.group === 'savings');
  const spare = spareOfPay(plan.pay, plan.budgeted + more);
  const daysToGo = daysRemainingInMonth - 1;
  const putAway = addPounds(goalsBudget, total(away, r => r.budget.amount));
  const groupNote = (key: string, group: readonly CategoryMonth[]) => {
    if (key === 'savings') return `${glance(putAway)} a month`;
    if (unknown) return `${glance(total(group, r => r.budget.amount))} a month`;
    if (inYear) return `${glance(total(group, r => r.spent))} spent`;
    const left = total(group, r => (r.budget.amount > 0 ? r.budget.left : 0));
    return `${glance(left)} ${left < 0 ? 'over' : 'left'}`;
  };

  const cards = new Map(GROUPS.map(([key, label]) => {
    // One with no group counts as spending, so it is listed with the first of them.
    const group = inOrder(shown.filter(row => (row.category.group ?? 'needs') === key));
    const withGoals = !inYear && key === 'savings' && (noGoals || goals.some(isSaving));
    return [key, (group.length > 0 || withGoals) && (
      <section aria-label={label} className={cn(CARD, 'min-w-0 p-4 sm:p-6')}>
        <h2 className="flex items-baseline justify-between gap-3 text-base font-bold"><TitleLink
          opens={key === 'savings' ? 'Goals' : 'its payments'}
          {...(key === 'savings' ? { to: pathForTab('goals') } : group.length > 0 && {
            to: `${pathForTab('transactions')}?${new URLSearchParams({ ...(inYear ? yearRange(year) : monthRange(month)) })}`,
            state: { words: { query: '', category: groupPick(label, group.map(row => ({ label: row.category.name, names: budgets.namesOf(row.category.id) }))), shop: null, profile: profileId } satisfies PaymentWords },
          })}
        >{label}</TitleLink><span className="text-sm font-normal tabular-nums text-muted-foreground">{groupNote(key, group)}</span></h2>
        <ul className="-mb-3 mt-1">
          {withGoals && <GoalsRow goals={goals} total={goalsBudget} unknown={noGoals} open={open.has(GOALS)} onToggle={() => show(GOALS, !open.has(GOALS))} />}
          {group.map(row => {
            const { category } = row;
            return (
              <BudgetRow key={category.id} row={row} month={month} yearly={inYear} unknown={unknown} open={open.has(category.id)} onToggle={() => show(category.id, !open.has(category.id))}>
                {inYear ? <YearPanel category={category} year={years.get(category.id)!} today={today} onLine={line => edit({ kind: 'line', category, line })} /> : <BudgetPanel
                  row={row} month={month} unknown={unknown} plan={plan} more={more}
                  text={typed[category.id]}
                  onType={text => type(category.id, text === asTyped(row.was.amount) ? null : text)}
                  saving={saving}
                  onSave={() => void saveAmounts(category.id)}
                  onUndo={() => { type(category.id, null); focusRow(category.id); }}
                  onForget={() => forget(row)}
                  lines={category.items.filter(line => isItemActive(line, category))}
                  onLine={line => edit({ kind: 'line', category, line })}
                  onName={() => edit({ kind: 'category', category })}
                />}
              </BudgetRow>
            );
          })}
        </ul>
      </section>
    )] as const;
  }));

  return (
    <div className={STACK}>
      <PageHead subtitle={null}>
        <Button type="button" variant="outline" className="h-11 whitespace-nowrap border-transparent bg-card shadow-card" onClick={() => edit({ kind: 'category', category: null })}><Plus aria-hidden="true" />Category</Button>
      </PageHead>
      {unknown
        ? <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">Payments did not load, so what is left is not known.</p>
        : transferExclusionsFailed && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">Transfers did not load, so own money moved counts as spending.</p>}

      <div className="grid grid-cols-1 min-w-0 items-start gap-4 lg:gap-6 [@container(min-width:46rem)]:grid-cols-2">
        <div className="grid min-w-0 gap-4 lg:gap-6">
          <section aria-label={inYear ? year : monthName(month, month)} className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h2 className="text-base font-bold">{inYear
                ? <TitleLink to={`${pathForTab('cash-flow')}?range=${year}`} opens="the year in review">{year}</TitleLink>
                : <TitleLink onOpen={() => openThing(keyOf('month', month))}>{monthName(month, month)}</TitleLink>}</h2>
              {!unknown && (
                <div role="group" aria-label="Show" className={SEG_BOX}>
                  <Seg on={!yearly} onClick={() => setYearly(false)}>Month</Seg>
                  <Seg on={yearly} onClick={() => setYearly(true)}>Year</Seg>
                </div>
              )}
            </div>
            {set.length === 0 ? (
              <p className="text-sm text-muted-foreground">{spending.length === 0 ? 'No categories yet. Add one to start.' : 'No budget set yet. Press a category to give it one.'}</p>
            ) : !unknown && (
              <>
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className={cn(FIGURE, 'text-3xl', now.left < 0 && 'text-destructive')}>{glance(inYear && now.left >= 0 ? now.spent : now.left)}</span>
                  <span className="text-sm text-muted-foreground">{now.left < 0 ? 'over' : inYear ? 'spent' : 'left to spend'}{!inYear && (daysToGo === 0 ? ', last day' : `, ${daysToGo} ${daysToGo === 1 ? 'day' : 'days'} to go`)}</span>
                </p>
                <BudgetBar thick spent={now.spent} total={now.total} />
                {inYear ? <p className="text-xs tabular-nums text-muted-foreground">{percentOf(now.spent, now.total)}% of the {glance(now.total)} budgeted for the year</p>
                  : <BudgetLine spent={now.spent} total={now.total} carried={now.carried} month={month} />}
              </>
            )}
            {over && (
              <button
                type="button"
                onClick={() => { show(over.category.id, true); focusRow(over.category.id, true); }}
                className={cn('-mx-2 mt-1 flex min-h-11 items-center justify-between gap-3 rounded-xl px-2 text-sm', PRESS)}
              >
                <span className="min-w-0 truncate">{over.category.name}</span>
                <span className="shrink-0 font-bold tabular-nums text-destructive">{glance(over.budget.left)} over</span>
              </button>
            )}
            {!inYear && <dl className="flex flex-wrap justify-between gap-x-4 gap-y-2 border-t border-border pt-4 [&_dd]:font-bold [&_dd]:tabular-nums [&_dt]:text-xs [&_dt]:text-muted-foreground">
              <div><dt>Budgets</dt><dd>{glance(now.amount)}</dd></div>
              <div><dt>Put away</dt><dd>{glance(putAway)}</dd></div>
              {spare !== null && <div><dt>Spare of pay</dt><dd className={cn(spare < 0 && 'text-destructive')}>{spare < 0 && '−'}{glance(spare)}</dd></div>}
            </dl>}
          </section>
          {inYear && <ComesRoundCard rounds={rounds} today={today} onLine={({ category, line }) => edit({ kind: 'line', category, line })} onAdd={spending[0] && (() => edit({ kind: 'line', category: (spending.find(row => row.category.group === 'wants') ?? spending[0]!).category, line: null, round: {}, pick: true }))} />}
          {suggest && !inYear && <BudgetRebalanceCard onGone={() => { if (rows[0]) focusRow(rows[0].category.id); }} />}
          {cards.get('needs')}
        </div>
        <div className="grid min-w-0 gap-4 lg:gap-6">{cards.get('wants')}{cards.get('savings')}</div>
      </div>

      {/* A change in a row that has been closed is saved from here. */}
      {saving && (inYear || !changes.some(row => open.has(row.category.id))) && (
        // Beside the Add button on a phone.
        <div role="group" aria-label="Changes not saved" className="pointer-events-none sticky bottom-5 z-20 flex max-lg:pr-16 lg:justify-center">
          <div className="pointer-events-auto flex min-w-0 items-center gap-3 rounded-full bg-popover py-2 pl-5 pr-2 text-xs shadow-raised">
            <span role="status" className="min-w-0 tabular-nums">{changes.length} {changes.length === 1 ? 'change' : 'changes'}{spare !== null && <span className="block whitespace-nowrap text-muted-foreground">Spare {pounds(spare)}</span>}</span>
            <Button type="button" variant="outline" className="h-11 bg-card" onClick={() => { setTyped({}); focusRow(changes[0]!.category.id); }}>Undo</Button>
            <Button type="button" className="h-11" onClick={() => void saveAmounts(changes[0]!.category.id)}>Save</Button>
          </div>
        </div>
      )}

      <Sheet open={cardOpen} onOpenChange={setCardOpen}>
        <PillCardContent aria-describedby={undefined} className="sm:max-w-sm">
          {editing?.kind === 'category' && <CategoryForm key={editing.category?.id ?? 'new'} category={editing.category} plan={tried} onSave={saveCategory} onDelete={removeCategory} />}
          {editing?.kind === 'line' && <LineForm key={editing.line?.id ?? (editing.pick ? 'new' : `new-${editing.category.id}-${editing.round?.name ?? ''}`)} category={editing.category} line={editing.line} comesRound={editing.round} onCategory={editing.pick ? id => edit({ ...editing, category: budgetCategories.find(c => c.id === id)! }) : undefined} plan={tried} onSave={saveLine} onDelete={removeLine} />}
        </PillCardContent>
      </Sheet>
      {deleteDialog}
    </div>
  );
}
