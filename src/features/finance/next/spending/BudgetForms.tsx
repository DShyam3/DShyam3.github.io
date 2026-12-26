import { useMemo, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SheetTitle } from '@/components/ui/sheet';
import { spareOfPay } from '@/lib/finance/budget-plan';
import { costAMonth, costAYear, costEachTime } from '@/lib/finance/budget-year';
import { toISODate } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { initialPresetSelection, presetGroupFor, resolveItemName } from '../../budget-preset-groups';
import { DEFAULT_CATEGORY_TEMPLATES } from '../../finance-defaults';
import type { BudgetCategory, BudgetItem } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';
import { formatGBP, getCategoryDefaultEmoji } from '../../utils/calculations';
import { BOX, Field, More } from '../form';
import { Seg } from '../ui';
import { SEG_BOX } from '@/components/shared/segments';
import { amountIn, asTyped, effectOf, EVERY_WEEKS, everyText, lineAmount, pounds, withCategory, withLine, type CategoryEdit, type LineEdit } from './budgets-model';

export const GROUPS = [['needs', 'Needs'], ['wants', 'Wants'], ['savings', 'Put away']] as const;
type Group = (typeof GROUPS)[number][0];

/** A month's pay and every budget set against it. */
export interface Plan { pay: number; budgeted: number }

const AMOUNT = '\\s*£?\\s*(\\d[\\d,]*(\\.\\d{0,2})?|\\.\\d{1,2})?\\s*';
const Money = ({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) => (
  <Field label={label}><Input inputMode="decimal" placeholder="0.00" pattern={AMOUNT} title="An amount such as 250 or 12.50" value={value} onChange={e => onChange(e.target.value)} className={cn(BOX, 'tabular-nums')} /></Field>
);

const Buttons = ({ onDelete }: { onDelete?: () => void }) => (
  <div className="flex gap-2 pt-2">
    {onDelete && <Button type="button" variant="outline" className="h-11 text-destructive hover:text-destructive" onClick={onDelete}>Delete</Button>}
    <Button type="submit" className="h-11 flex-1">Save</Button>
  </div>
);

/** Payments count under the name they are filed by, so a new name can move them. Said before it is saved. */
function Effect({ next }: { next: BudgetCategory[] | null }) {
  const data = useFinanceData();
  const text = useMemo(() => (next ? effectOf(data, next, toISODate(new Date()).slice(0, 7)) : ''), [data, next]);
  return text && <p role="status" className="text-xs text-chart-4">{text}</p>;
}

/** What the amount being typed does to every month from here. */
function SpareChange({ plan, more }: { plan: Plan; more: number }) {
  const [now, was] = [spareOfPay(plan.pay, plan.budgeted + more), spareOfPay(plan.pay, plan.budgeted)];
  if (now === null || was === null || now === was) return null;
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
      Spare each month
      <span className="tabular-nums"><b className={cn(now < 0 && 'text-destructive')}>{pounds(now)}</b> <span className="whitespace-nowrap text-xs text-muted-foreground">was {pounds(was)}</span></span>
    </p>
  );
}

/** A new category, or the name, kind and emoji of one there is. Its amount is changed on its row. */
export function CategoryForm({ category, plan, onSave, onDelete }: {
  category: BudgetCategory | null;
  plan: Plan;
  onSave: (was: BudgetCategory | null, next: CategoryEdit) => void;
  onDelete: (category: BudgetCategory) => void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [budget, setBudget] = useState('');
  const [group, setGroup] = useState<Group>(category?.group ?? 'needs');
  const [emoji, setEmoji] = useState(category?.emoji ?? '');
  const { budgetCategories } = useFinanceData();
  const next = useMemo(
    () => (name.trim() ? withCategory(budgetCategories, category, { name, group }) : null),
    [budgetCategories, category, name, group],
  );
  // Money put away is budgeted line by line.
  const amount = group === 'savings' ? 0 : amountIn(budget) ?? 0;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSave(category, { name: name.trim(), group, emoji: emoji.trim() || getCategoryDefaultEmoji(name), ...(!category && { budgeted: amount }) });
  };
  return (
    <>
      <SheetTitle>{category ? category.name : 'Add a category'}</SheetTitle>
      <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
        {!category && (
          <Select
            onValueChange={id => {
              const preset = DEFAULT_CATEGORY_TEMPLATES.find(p => p.id === id);
              if (preset) { setName(preset.name); setEmoji(preset.emoji ?? ''); setGroup(preset.group ?? 'needs'); }
            }}
          >
            <SelectTrigger aria-label="Start from a common one" className={BOX}><SelectValue placeholder="Start from a common one" /></SelectTrigger>
            <SelectContent className="max-h-72">{DEFAULT_CATEGORY_TEMPLATES.map(p => <SelectItem key={p.id} value={p.id}>{p.emoji} {p.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_4rem] gap-3">
          <Field label="Name"><Input value={name} maxLength={60} required onChange={e => setName(e.target.value)} className={BOX} /></Field>
          <Field label="Emoji"><Input value={emoji} maxLength={8} onChange={e => setEmoji(e.target.value)} className={cn(BOX, 'px-1 text-center')} /></Field>
        </div>
        <div role="group" aria-label="Kind" className={cn(SEG_BOX, '[&>button]:min-w-0 [&>button]:flex-1 [&>button]:whitespace-nowrap [&>button]:px-1')}>
          {GROUPS.map(([value, label]) => <Seg key={value} on={group === value} onClick={() => setGroup(value)}>{label}</Seg>)}
        </div>
        <Effect next={next} />
        {!category && group !== 'savings' && <Money label="Budget each month (£)" value={budget} onChange={setBudget} />}
        {!category && <SpareChange plan={plan} more={amount} />}
        <Buttons onDelete={category ? () => onDelete(category) : undefined} />
      </form>
    </>
  );
}

/** A line to start from: one that comes round every few weeks, and the payment it was seen in. */
export interface ComesRound {
  name?: string;
  amount?: number;
  /** Other payments at the same shop, filed where this one was. */
  others?: number;
}

const everyOption = (weeks: number) => { const text = everyText(weeks); return text[0]!.toUpperCase() + text.slice(1); };

export function LineForm({ category, line, comesRound, onCategory, plan, onSave, onDelete }: {
  category: BudgetCategory;
  line: BudgetItem | null;
  comesRound?: ComesRound;
  /** Given where the category is still to be picked. */
  onCategory?: (id: string) => void;
  plan: Plan;
  onSave: (category: BudgetCategory, was: BudgetItem | null, next: LineEdit, amount: number, others: boolean) => void;
  onDelete: (category: BudgetCategory, line: BudgetItem) => void;
}) {
  const { budgetCategories } = useFinanceData();
  // Asked for by what it costs and how often, so the usual lines are left out.
  const presets = line || comesRound ? null : presetGroupFor(category);
  const [start] = useState(() => (presets ? initialPresetSelection(category) : null));
  const [preset, setPreset] = useState(start?.selected ?? 'custom');
  const [name, setName] = useState(line?.name ?? comesRound?.name ?? start?.name ?? '');
  const [emoji, setEmoji] = useState(line?.emoji ?? start?.emoji ?? '');
  const [provider, setProvider] = useState(line?.provider ?? '');
  const was = line ? lineAmount(line, category.group) : 0;
  const away = category.group === 'savings';
  const [others, setOthers] = useState(true);
  const [weeks, setWeeks] = useState(away ? undefined : line?.everyWeeks ?? (comesRound ? 4 : undefined));
  const each = comesRound?.amount ?? costEachTime(was, away ? undefined : line?.everyWeeks);
  const [text, setText] = useState(each ? asTyped(each) : '');
  // Kept by the month, which is how every other page reads it.
  const amount = costAMonth(amountIn(text) ?? 0, weeks);
  const custom = !presets || preset === 'custom';
  // Subscriptions and loans fold the provider into the name, which payments are filed by.
  const inName = custom ? undefined : presets.provider;
  const providerBox = (label: string, placeholder?: string) => (
    <Field label={label}><Input value={provider} maxLength={60} placeholder={placeholder} onChange={e => setProvider(e.target.value)} className={BOX} /></Field>
  );
  const final = resolveItemName(presets, preset, provider, name).trim();
  const next = useMemo(
    () => (final ? withLine(budgetCategories, category, line, { name: final }, 0) : null),
    [budgetCategories, category, line, final],
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (final) onSave(category, line, { name: final, emoji: emoji.trim() || undefined, provider: (!inName && provider.trim()) || undefined, everyWeeks: weeks }, amount, others);
  };
  return (
    <>
      <SheetTitle>{line ? line.name : onCategory ? 'Add what comes round' : `Add to ${category.name}`}</SheetTitle>
      <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
        {onCategory && (
          <Field label="Category">
            <Select value={category.id} onValueChange={onCategory}>
              <SelectTrigger aria-label="Category" className={BOX}><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72">
                {budgetCategories.filter(c => c.group !== 'savings').map(c => <SelectItem key={c.id} value={c.id}>{c.emoji} {c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        )}
        {presets && (
          <Select
            value={preset}
            onValueChange={to => {
              setPreset(to);
              setName(to === 'custom' ? '' : to);
              setEmoji(presets.options.find(p => p.name === to)?.emoji || presets.fallbackEmoji);
            }}
          >
            <SelectTrigger aria-label="What it is" className={BOX}><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              {presets.options.map(p => <SelectItem key={p.name} value={p.name}>{p.emoji} {p.name}</SelectItem>)}
              <SelectItem value="custom">{presets.customLabel}</SelectItem>
            </SelectContent>
          </Select>
        )}
        {custom && <Field label="Name"><Input value={name} maxLength={80} required placeholder={presets?.customPlaceholder ?? (comesRound && 'Haircut')} onChange={e => setName(e.target.value)} className={BOX} /></Field>}
        {inName && providerBox(inName.label, inName.placeholder)}
        <Effect next={next} />
        {away ? <Money label="Put away each month (£)" value={text} onChange={setText} /> : (
          <div className="grid grid-cols-2 gap-4">
            <Money label="Usual cost (£)" value={text} onChange={setText} />
            <Field label="How often">
              <Select value={weeks ? String(weeks) : 'month'} onValueChange={to => setWeeks(to === 'month' ? undefined : Number(to))}>
                <SelectTrigger aria-label="How often" className={BOX}><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="month">Every month</SelectItem>
                  {[...new Set([...EVERY_WEEKS, ...(weeks ? [weeks] : [])])].sort((a, b) => a - b).map(n => <SelectItem key={n} value={String(n)}>{everyOption(n)}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>
        )}
        {away ? <SpareChange plan={plan} more={amount - was} /> : amount > 0 && (
          <p role="status" className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span><b className="tabular-nums">{formatGBP(costAYear(amount))}</b> a year</span>
            {weeks && <span className="text-xs text-muted-foreground"><span className="tabular-nums">{formatGBP(amount)}</span> a month</span>}
          </p>
        )}
        {!!comesRound?.others && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <Checkbox checked={others} onCheckedChange={on => setOthers(on === true)} />
            Count {comesRound.others === 1 ? 'the other payment' : `the ${comesRound.others} other payments`} at this shop too
          </label>
        )}
        {!inName && (
          <More value={[emoji, provider].filter(Boolean).join(' ')}>
            <div className="grid grid-cols-[minmax(0,1fr)_4rem] gap-3">
              {providerBox('Who you pay')}
              <Field label="Emoji"><Input value={emoji} maxLength={8} onChange={e => setEmoji(e.target.value)} className={cn(BOX, 'px-1 text-center')} /></Field>
            </div>
          </More>
        )}
        <Buttons onDelete={line ? () => onDelete(category, line) : undefined} />
      </form>
    </>
  );
}
