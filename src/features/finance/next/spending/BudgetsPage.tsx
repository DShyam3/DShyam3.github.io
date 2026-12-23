import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useToast } from '@/hooks/use-toast';
import { categoryName, paymentMoves } from '@/lib/finance/budget-carry';
import { toISODate } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { initialPresetSelection, presetGroupFor, resolveItemName } from '../../budget-preset-groups';
import { BudgetPresetField } from '../../components/BudgetPresetField';
import { BudgetRebalanceCard } from '../../components/BudgetRebalanceCard';
import { DEFAULT_CATEGORY_TEMPLATES, savingsAmount } from '../../finance-defaults';
import type { BudgetCategory, BudgetItem } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { formatGBP, getCategoryDefaultEmoji, poundsOf } from '../../utils/calculations';
import { PRESS, ThingName } from '../links/pieces';
import { categoryKey } from '../links/things';
import { PageHead } from '../PageHead';
import { CARD } from '../ui';

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short' });

const GROUPS = [['needs', 'Needs'], ['wants', 'Wants'], ['savings', 'Put away']] as const;
type Group = (typeof GROUPS)[number][0];
type Editing =
  | { kind: 'category'; category: BudgetCategory | null }
  | { kind: 'line'; category: BudgetCategory; line: BudgetItem | null };

/** A savings line's amount is its share of the budget. Any other line's is what it usually costs, which What if reads. */
const lineAmount = (line: BudgetItem, group: BudgetCategory['group']) => (group === 'savings' ? savingsAmount(line) : line.spent);
/** Blank is nought. The field itself refuses anything else that is not an amount. */
const poundsIn = (text: string): number => poundsOf(text) ?? 0;
const AMOUNT = '\\s*£?\\s*(\\d[\\d,]*(\\.\\d{0,2})?|\\.\\d{1,2})?\\s*';

type CategoryEdit = Pick<BudgetCategory, 'name' | 'budgeted' | 'group' | 'emoji'>;
type LineEdit = Pick<BudgetItem, 'name' | 'emoji' | 'provider'>;
const withCategory = (all: BudgetCategory[], was: BudgetCategory | null, next: CategoryEdit): BudgetCategory[] =>
  (was ? all.map(c => (c.id === was.id ? { ...c, ...next } : c)) : [...all, { id: `cat_${Date.now()}`, items: [], ...next }]);
const withLines = (all: BudgetCategory[], id: string, change: (items: BudgetItem[]) => BudgetItem[]): BudgetCategory[] =>
  all.map(c => (c.id === id ? { ...c, items: change(c.items) } : c));
const withLine = (all: BudgetCategory[], category: BudgetCategory, was: BudgetItem | null, next: LineEdit, amount: number): BudgetCategory[] => {
  const amounts = category.group === 'savings' ? { budgeted: amount, spent: amount } : { budgeted: was?.budgeted ?? 0, spent: amount };
  const line = { ...(was ?? { id: `item_${Date.now()}` }), ...next, ...amounts };
  return withLines(all, category.id, items => (was ? items.map(i => (i.id === was.id ? line : i)) : [...items, line]));
};

/** What a change does to payments already filed and to what earlier months left, worked out from the change itself. Empty when nothing. */
const effectOf = (
  { budgetCategories, budgets, categoryLedger, datedBudget }: Pick<ReturnType<typeof useFinanceData>, 'budgetCategories' | 'budgets' | 'categoryLedger' | 'datedBudget'>,
  next: BudgetCategory[],
): string => {
  const nameOf = (id: string) => [...next, ...budgetCategories].find(c => c.id === id)?.name.trim();
  const month = toISODate(new Date()).slice(0, 7);
  const lost = datedBudget(next).filter(c => c.history?.[0]?.from === month && budgets.of(c.id, month).carried !== 0);
  return [
    ...paymentMoves(budgetCategories, next, categoryLedger).map(({ from, to, payments }) => {
      const many = `${payments.toLocaleString('en-GB')} ${payments === 1 ? 'payment' : 'payments'} will`;
      return from === undefined ? `${many} count in ${nameOf(to!)}.` : to === undefined ? `${many} stop counting in ${nameOf(from)}.` : `${many} move from ${nameOf(from)} to ${nameOf(to)}.`;
    }),
    lost.length > 0 && `What earlier months left or overspent in ${lost.map(c => c.name.trim()).join(' and ')} will no longer count.`,
  ].filter(Boolean).join(' ');
};

/** The budgets themselves: what each category gets a month, and the lines inside it. What went is on Spending. */
export default function BudgetsPage() {
  const data = useFinanceData();
  const { budgetCategories, budgets, datedBudget, setBudgetCategories, saveDataToSupabase, unloaded } = data;
  const { spendingBudget, isItemActive, getCategoryBudget } = useFinanceTotals();
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const [editing, setEditing] = useState<Editing | null>(null);
  // The card keeps its contents while it closes.
  const [open, setOpen] = useState(false);
  const month = toISODate(new Date()).slice(0, 7);

  if (unloaded.includes('budget_categories')) return <p className="text-sm text-muted-foreground">Your budgets did not load. Reload to try again.</p>;

  const edit = (next: Editing) => { setEditing(next); setOpen(true); };
  const save = (changed: BudgetCategory[], done: string) => {
    const next = datedBudget(changed);
    setBudgetCategories(next);
    void saveDataToSupabase('budget', next);
    setOpen(false);
    toast({ title: done });
  };
  const saveCategory = (was: BudgetCategory | null, next: CategoryEdit) => {
    if (budgetCategories.some(c => c.id !== was?.id && categoryName(c.name) === categoryName(next.name))) {
      toast({ title: `You already have ${next.name}`, variant: 'destructive' });
      return;
    }
    save(withCategory(budgetCategories, was, next), `${next.name} saved`);
  };
  const saveLine = (category: BudgetCategory, was: BudgetItem | null, next: LineEdit, amount: number) =>
    save(withLine(budgetCategories, category, was, next, amount), `${next.name} saved`);
  const remove = (name: string, what: string, next: BudgetCategory[]) => askDelete({
    name,
    description: [`Deletes ${what}, not its payments.`, effectOf(data, next), 'This can’t be undone.'].filter(Boolean).join(' '),
    onConfirm: () => save(next, `${name} deleted`),
  });
  const removeCategory = (category: BudgetCategory) =>
    remove(category.name, 'the category and every line in it', budgetCategories.filter(c => c.id !== category.id));
  const removeLine = (category: BudgetCategory, line: BudgetItem) =>
    remove(line.name, 'the line', withLines(budgetCategories, category.id, items => items.filter(i => i.id !== line.id)));

  return (
    <div className="grid min-w-0 gap-4 lg:gap-6">
      <PageHead subtitle={spendingBudget.amount > 0 ? `${formatGBP(spendingBudget.amount)} a month to spend` : 'No budget set yet'}>
        <Button type="button" className="h-11" onClick={() => edit({ kind: 'category', category: null })}><Plus aria-hidden="true" />Add category</Button>
      </PageHead>
      <BudgetRebalanceCard />
      {GROUPS.map(([key, label]) => {
        // One with no group counts as spending, so it is listed with the first of them.
        const rows = budgetCategories.filter(c => (c.group ?? 'needs') === key);
        if (rows.length === 0) return null;
        return (
          <section key={key} aria-label={label} className={cn(CARD, 'min-w-0 p-4 sm:p-6')}>
            <h2 className="flex items-baseline justify-between gap-3 text-base font-bold">
              {label}
              <span className="tabular-nums">{formatGBP(rows.reduce((sum, c) => sum + getCategoryBudget(c), 0))}</span>
            </h2>
            <ul className="divide-y divide-border">
              {rows.map(category => {
                const now = budgets.of(category.id, month);
                return (
                  <li key={category.id} className="flex flex-col gap-2 py-3 last:pb-0">
                    <div className="flex min-h-11 items-center gap-3 text-sm">
                      <span aria-hidden="true" className="w-6 shrink-0 text-center text-base">{category.emoji}</span>
                      <span className="min-w-0 flex-1"><ThingName thing={categoryKey(category.name)} className="block max-w-full truncate font-bold">{category.name}</ThingName></span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block font-bold">{formatGBP(getCategoryBudget(category))}</span>
                        {now.carried !== 0 && <span className="block text-xs text-muted-foreground">{monthFormat.format(new Date())} {formatGBP(now.total)}</span>}
                      </span>
                      <Button type="button" variant="ghost" size="icon" className="-mr-2 size-11 shrink-0 text-muted-foreground" aria-label={`Edit ${category.name}`} onClick={() => edit({ kind: 'category', category })}><Pencil aria-hidden="true" /></Button>
                    </div>
                    <div className="flex flex-wrap gap-2 pl-9">
                      {category.items.filter(line => isItemActive(line, category)).map(line => (
                        <button key={line.id} type="button" onClick={() => edit({ kind: 'line', category, line })} className={cn('inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-well px-4 text-sm', PRESS)}>
                          <span className="truncate">{line.name}{line.provider && ` · ${line.provider}`}</span>
                          {lineAmount(line, category.group) > 0 && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatGBP(lineAmount(line, category.group))}</span>}
                        </button>
                      ))}
                      <Button type="button" variant="ghost" className="h-11 px-3 text-muted-foreground" aria-label={`Add a line to ${category.name}`} onClick={() => edit({ kind: 'line', category, line: null })}><Plus aria-hidden="true" />Line</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <Sheet open={open} onOpenChange={setOpen}>
        <PillCardContent aria-describedby={undefined} className="sm:max-w-sm">
          {editing?.kind === 'category' && <CategoryForm key={editing.category?.id ?? 'new'} category={editing.category} onSave={saveCategory} onDelete={removeCategory} />}
          {editing?.kind === 'line' && <LineForm key={editing.line?.id ?? `new-${editing.category.id}`} category={editing.category} line={editing.line} onSave={saveLine} onDelete={removeLine} />}
        </PillCardContent>
      </Sheet>
      {deleteDialog}
    </div>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">{label}{children}</label>;
const FIELD = 'min-h-11 text-sm text-foreground';
const Money = ({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) => (
  <Field label={label}><Input inputMode="decimal" placeholder="0.00" pattern={AMOUNT} title="An amount such as 250 or 12.50" value={value} onChange={e => onChange(e.target.value)} className={cn(FIELD, 'tabular-nums')} /></Field>
);
const typed = (amount: number | undefined) => (amount ? amount.toFixed(2) : '');

const Buttons = ({ onDelete }: { onDelete?: () => void }) => (
  <div className="flex gap-2 pt-2">
    {onDelete && <Button type="button" variant="outline" className="h-11 text-destructive hover:text-destructive" onClick={onDelete}>Delete</Button>}
    <Button type="submit" className="h-11 flex-1">Save</Button>
  </div>
);

/** Payments count under the name they are filed by, so a new name can move them. Said before it is saved. */
function Effect({ next }: { next: BudgetCategory[] | null }) {
  const data = useFinanceData();
  const text = useMemo(() => (next ? effectOf(data, next) : ''), [data, next]);
  return text && <p role="status" className="text-xs text-chart-4">{text}</p>;
}

function CategoryForm({ category, onSave, onDelete }: {
  category: BudgetCategory | null;
  onSave: (was: BudgetCategory | null, next: CategoryEdit) => void;
  onDelete: (category: BudgetCategory) => void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [budget, setBudget] = useState(typed(category?.budgeted));
  const [group, setGroup] = useState<Group>(category?.group ?? 'needs');
  const [emoji, setEmoji] = useState(category?.emoji ?? '');
  const { budgetCategories } = useFinanceData();
  const next = useMemo(
    () => (name.trim() ? withCategory(budgetCategories, category, { name, group, budgeted: category?.budgeted ?? 0 }) : null),
    [budgetCategories, category, name, group],
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(category, { name: name.trim(), budgeted: poundsIn(budget), group, emoji: emoji.trim() || getCategoryDefaultEmoji(name) });
  };
  return (
    <>
      <SheetTitle>{category ? category.name : 'Add a category'}</SheetTitle>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {!category && (
          <Select
            onValueChange={id => {
              const preset = DEFAULT_CATEGORY_TEMPLATES.find(p => p.id === id);
              if (preset) { setName(preset.name); setEmoji(preset.emoji ?? ''); setGroup(preset.group ?? 'needs'); }
            }}
          >
            <SelectTrigger aria-label="Start from a common one" className={FIELD}><SelectValue placeholder="Start from a common one" /></SelectTrigger>
            <SelectContent className="max-h-72">{DEFAULT_CATEGORY_TEMPLATES.map(p => <SelectItem key={p.id} value={p.id}>{p.emoji} {p.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_4rem] gap-3">
          <Field label="Name"><Input value={name} maxLength={60} required onChange={e => setName(e.target.value)} className={FIELD} /></Field>
          <Field label="Emoji"><Input value={emoji} maxLength={8} onChange={e => setEmoji(e.target.value)} className={cn(FIELD, 'text-center')} /></Field>
        </div>
        <Select value={group} onValueChange={value => setGroup(value as Group)}>
          <SelectTrigger aria-label="Kind" className={FIELD}><SelectValue /></SelectTrigger>
          <SelectContent>{GROUPS.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Effect next={next} />
        {/* Money put away is budgeted line by line. */}
        {group !== 'savings' && <Money label="Budget each month (£)" value={budget} onChange={setBudget} />}
        <Buttons onDelete={category ? () => onDelete(category) : undefined} />
      </form>
    </>
  );
}

function LineForm({ category, line, onSave, onDelete }: {
  category: BudgetCategory;
  line: BudgetItem | null;
  onSave: (category: BudgetCategory, was: BudgetItem | null, next: LineEdit, amount: number) => void;
  onDelete: (category: BudgetCategory, line: BudgetItem) => void;
}) {
  const { settings, budgetCategories } = useFinanceData();
  const presets = line ? null : presetGroupFor(category);
  const [start] = useState(() => (line ? null : initialPresetSelection(category, settings)));
  const [preset, setPreset] = useState(start?.selected ?? 'custom');
  const [name, setName] = useState(line?.name ?? start?.name ?? '');
  const [emoji, setEmoji] = useState(line?.emoji ?? start?.emoji ?? '');
  const [provider, setProvider] = useState(line?.provider ?? '');
  const [amount, setAmount] = useState(line ? typed(lineAmount(line, category.group)) : '');
  // Subscriptions and loans fold the provider into the name, which payments are filed by. One provider box, never two.
  const inName = Boolean(presets?.provider) && preset !== 'custom';
  const final = (presets ? resolveItemName(presets, preset, provider, name) : name).trim();
  const next = useMemo(
    () => (final ? withLine(budgetCategories, category, line, { name: final }, 0) : null),
    [budgetCategories, category, line, final],
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (final) onSave(category, line, { name: final, emoji: emoji.trim() || undefined, provider: (!inName && provider.trim()) || undefined }, poundsIn(amount));
  };
  return (
    <>
      <SheetTitle>{line ? line.name : `Add to ${category.name}`}</SheetTitle>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {presets ? (
          <BudgetPresetField
            group={presets}
            options={presets.options(settings)}
            selected={preset}
            onSelect={next => {
              setPreset(next);
              setName(next === 'custom' ? '' : next);
              setEmoji(presets.options(settings).find(p => p.name === next)?.emoji || presets.fallbackEmoji);
            }}
            provider={provider}
            onProviderChange={setProvider}
            name={name}
            onNameChange={setName}
          />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)_4rem] gap-3">
            <Field label="Name"><Input value={name} maxLength={80} required onChange={e => setName(e.target.value)} className={FIELD} /></Field>
            <Field label="Emoji"><Input value={emoji} maxLength={8} onChange={e => setEmoji(e.target.value)} className={cn(FIELD, 'text-center')} /></Field>
          </div>
        )}
        <Effect next={next} />
        {!inName && <Field label="Provider"><Input value={provider} maxLength={60} onChange={e => setProvider(e.target.value)} className={FIELD} /></Field>}
        <Money label={category.group === 'savings' ? 'Put away each month (£)' : 'Usual cost a month (£)'} value={amount} onChange={setAmount} />
        <Buttons onDelete={line ? () => onDelete(category, line) : undefined} />
      </form>
    </>
  );
}
