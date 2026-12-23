import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet } from '@/components/ui/sheet';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useToast } from '@/hooks/use-toast';
import { categoryName } from '@/lib/finance/budget-carry';
import { usualSpend } from '@/lib/finance/budget-drift';
import { addPounds, spareOfPay, triedBudget } from '@/lib/finance/budget-plan';
import { toISODate } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { BudgetRebalanceCard } from '../../components/BudgetRebalanceCard';
import type { BudgetCategory, BudgetItem } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { formatGBP, poundsOf } from '../../utils/calculations';
import { PRESS } from '../links/pieces';
import { monthName } from '../links/things';
import { PageHead } from '../PageHead';
import { CARD, FIGURE } from '../ui';
import { CategoryForm, GROUPS, LineForm, type Plan } from './BudgetForms';
import { BudgetBar, BudgetLine, BudgetPanel, BudgetRow, focusRow, rowOf, type CategoryMonth } from './BudgetRow';
import { asTyped, effectOf, glance, inOrder, pounds, signed, withCategory, withLine, withLines, type CategoryEdit, type LineEdit } from './budgets-model';

type Editing =
  | { kind: 'category'; category: BudgetCategory | null }
  | { kind: 'line'; category: BudgetCategory; line: BudgetItem | null };

const total = (rows: readonly CategoryMonth[], of: (row: CategoryMonth) => number) => addPounds(...rows.map(of));

/** Budgets: what is left in each category this month. A row opens in place, where its amount, its lines and its name are changed. */
export default function BudgetsPage() {
  const data = useFinanceData();
  const { budgetCategories, budgets, datedBudget, setBudgetCategories, saveDataToSupabase, unloaded, transferExclusionsFailed } = data;
  const { monthlyIncome, totalBudget, daysRemainingInMonth, isItemActive, getCategoryBudget } = useFinanceTotals();
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  /** The rows that are open. */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  // The card keeps its contents while it closes.
  const [cardOpen, setCardOpen] = useState(false);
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
  const plan: Plan = { pay: monthlyIncome, budgeted: totalBudget };
  const tried: Plan = { ...plan, budgeted: totalBudget + more };
  const saving = changes.length === 0 ? null : changes.length === 1 ? `Save £${asTyped(changes[0]!.budget.amount)}` : `Save ${changes.length} changes`;

  const show = (id: string, on: boolean) => setOpen(now => { const next = new Set(now); if (on) next.add(id); else next.delete(id); return next; });
  /** Null lets go of it. The saved amount typed back is not a change, and must not come back as one later. */
  const type = (id: string, text: string | null) => setTyped(({ [id]: _, ...rest }) => (text === null ? rest : { ...rest, [id]: text }));
  const edit = (next: Editing) => { setEditing(next); setCardOpen(true); };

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
  const saveLine = (category: BudgetCategory, was: BudgetItem | null, next: LineEdit, amount: number) => {
    setCardOpen(false);
    void save(withLine(budgetCategories, category, was, next, amount), `${next.name} saved`);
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
  const spending = rows.filter(row => row.category.group !== 'savings');
  const set = spending.filter(row => row.budget.amount > 0);
  const now = { left: total(set, r => r.budget.left), total: total(set, r => r.budget.total), carried: total(set, r => r.budget.carried), spent: total(set, r => r.spent), amount: total(set, r => r.budget.amount) };
  const over = unknown ? undefined : [...set].sort((a, b) => a.budget.left - b.budget.left).find(row => row.budget.left < 0);
  const away = rows.filter(row => row.category.group === 'savings');
  const spare = spareOfPay(plan.pay, plan.budgeted + more);
  const daysToGo = daysRemainingInMonth - 1;
  const groupNote = (key: string, group: readonly CategoryMonth[]) => {
    if (unknown || key === 'savings') return `${glance(total(group, r => r.budget.amount))} a month`;
    const left = total(group, r => (r.budget.amount > 0 ? r.budget.left : 0));
    return `${glance(left)} ${left < 0 ? 'over' : 'left'}`;
  };

  const cards = new Map(GROUPS.map(([key, label]) => {
    // One with no group counts as spending, so it is listed with the first of them.
    const group = inOrder(rows.filter(row => (row.category.group ?? 'needs') === key));
    return [key, group.length > 0 && (
      <section aria-label={label} className={cn(CARD, 'min-w-0 p-5 sm:p-6')}>
        <h2 className="flex items-baseline justify-between gap-3 text-base font-bold">{label}<span className="text-sm font-normal tabular-nums text-muted-foreground">{groupNote(key, group)}</span></h2>
        <ul className="-mb-3 mt-1">
          {group.map(row => {
            const { category } = row;
            return (
              <BudgetRow key={category.id} row={row} month={month} unknown={unknown} open={open.has(category.id)} onToggle={() => show(category.id, !open.has(category.id))}>
                <BudgetPanel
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
                />
              </BudgetRow>
            );
          })}
        </ul>
      </section>
    )] as const;
  }));

  return (
    <div className="flex min-w-0 flex-col gap-4 [container-type:inline-size] lg:gap-6">
      <PageHead subtitle={null}>
        <Button type="button" variant="outline" className="h-11 whitespace-nowrap border-transparent bg-card shadow-card" onClick={() => edit({ kind: 'category', category: null })}><Plus aria-hidden="true" />Category</Button>
      </PageHead>
      {unknown
        ? <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">Payments did not load, so what is left is not known.</p>
        : transferExclusionsFailed && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">Transfers did not load, so own money moved counts as spending.</p>}

      <div className="grid min-w-0 items-start gap-4 lg:gap-6 [@container(min-width:46rem)]:grid-cols-2">
        <div className="grid min-w-0 gap-4 lg:gap-6">
          <section aria-label={monthName(month, month)} className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-5 sm:p-6')}>
            <h2 className="flex items-baseline justify-between gap-3 text-base font-bold">
              {monthName(month, month)}
              <span className="text-xs font-normal text-muted-foreground">{daysToGo === 0 ? 'Last day' : `${daysToGo} ${daysToGo === 1 ? 'day' : 'days'} to go`}</span>
            </h2>
            {set.length === 0 ? (
              <p className="text-sm text-muted-foreground">{spending.length === 0 ? 'No categories yet. Add one to start.' : 'No budget set yet. Press a category to give it one.'}</p>
            ) : !unknown && (
              <>
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className={cn(FIGURE, 'text-3xl', now.left < 0 && 'text-destructive')}>{glance(now.left)}</span>
                  <span className="text-sm text-muted-foreground">{now.left < 0 ? 'over' : 'left to spend'}</span>
                </p>
                <BudgetBar thick spent={now.spent} total={now.total} />
                <BudgetLine spent={now.spent} total={now.total} carried={now.carried} month={month} />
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
            <dl className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-2 border-t border-border pt-3 [&_dd]:font-bold [&_dd]:tabular-nums [&_dt]:text-xs [&_dt]:text-muted-foreground">
              <div><dt>Budgets</dt><dd>{glance(now.amount)}</dd></div>
              <div><dt>Put away</dt><dd>{glance(total(away, r => r.budget.amount))}</dd></div>
              {spare !== null && <div><dt>Spare of pay</dt><dd className={cn(spare < 0 && 'text-destructive')}>{spare < 0 && '−'}{glance(spare)}</dd></div>}
            </dl>
          </section>
          {suggest && <BudgetRebalanceCard onGone={() => { if (rows[0]) focusRow(rows[0].category.id); }} />}
          {cards.get('needs')}
        </div>
        <div className="grid min-w-0 gap-4 lg:gap-6">{cards.get('wants')}{cards.get('savings')}</div>
      </div>

      {/* A change in a row that has been closed is saved from here. */}
      {saving && !changes.some(row => open.has(row.category.id)) && (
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
          {editing?.kind === 'line' && <LineForm key={editing.line?.id ?? `new-${editing.category.id}`} category={editing.category} line={editing.line} plan={tried} onSave={saveLine} onDelete={removeLine} />}
        </PillCardContent>
      </Sheet>
      {deleteDialog}
    </div>
  );
}
