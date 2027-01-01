import { useState, type FormEvent, type ReactNode } from 'react';
import { Trash2 } from '@/components/ui/icons';
import { cellGround } from '@/components/ui/chart-cells';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SheetTitle } from '@/components/ui/sheet';
import { isoOfEpochDay, toISODate } from '@/lib/finance/dates';
import { targetFor } from '@/lib/finance/emergency-fund';
import { formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import type { BankAccount, Goal } from '../../finance-types';
import { axisMoney } from '../income/overview-model';
import { amountIn, asTyped, glance, pounds } from '../spending/budgets-model';
import { PILL, TEXT_LINK } from './bits';
import { savedOverTime } from './plan-model';

const FIELD = 'min-h-11 text-foreground';
/** The lengths an emergency fund is usually given. */
const MONTHS = [3, 6, 9, 12];
const AMOUNT = '\\s*£?\\s*(\\d[\\d,]*(\\.\\d{0,2})?|\\.\\d{1,2})?\\s*';
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">{label}{children}</label>;
const Money = ({ label, value, onChange, required }: { label: string; value: string; onChange: (text: string) => void; required?: boolean }) => (
  <Field label={label}><Input inputMode="decimal" autoComplete="off" placeholder="0" pattern={AMOUNT} title="An amount such as 250 or 12.50" required={required} value={value} onChange={e => onChange(e.target.value)} className={cn(FIELD, 'tabular-nums')} /></Field>
);
const Day = ({ label, value, onChange, max }: { label: string; value: string; onChange: (day: string) => void; max?: string }) => (
  <Field label={label}><Input type="date" min="1950-01-01" max={max ?? '2150-12-31'} value={value} onChange={e => onChange(e.target.value)} className={FIELD} /></Field>
);

export type GoalEdit = Omit<Goal, 'id' | 'contributions' | 'status'>;

/** A new goal, or one there is. */
export function GoalForm({ goal, fund, cost, onSave, onDelete, onPayments }: {
  goal: Goal | null;
  /** Another goal that is the emergency fund now. */
  fund: string | undefined;
  /** A month of needs, in pounds. Null when it is not known. */
  cost: number | null;
  onSave: (edit: GoalEdit) => void; onDelete: () => void; onPayments: () => void;
}) {
  const [emoji, setEmoji] = useState(goal?.emoji ?? '');
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? asTyped(goal.targetAmount) : '');
  const [current, setCurrent] = useState(goal ? asTyped(goal.currentAmount) : '');
  const [by, setBy] = useState(goal?.targetDate ?? '');
  const [from, setFrom] = useState(goal ? goal.startDate ?? '' : toISODate(new Date()));
  const [part, setPart] = useState(goal ? asTyped(goal.monthlyContribution ?? 0) : '');
  const [emergency, setEmergency] = useState(goal?.isEmergencyFund ?? false);
  const [refused, setRefused] = useState(false);
  /** A number of months other than the usual ones, as typed. */
  const [other, setOther] = useState('');
  /** The target as it was before other months were typed, for when they are rubbed out. */
  const [was, setWas] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const [targetAmount, currentAmount, monthlyContribution] = [target, current, part].map(amountIn);
    if (!name.trim() || !targetAmount || currentAmount === null || monthlyContribution === null) { setRefused(true); return; }
    onSave({ name: name.trim(), emoji: emoji.trim() || undefined, targetAmount, currentAmount, targetDate: by, startDate: from || undefined, monthlyContribution, isEmergencyFund: emergency });
  };
  return (
    <>
      <SheetTitle>{goal ? 'Edit goal' : 'New goal'}</SheetTitle>
      <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
        <div className="grid grid-cols-[minmax(0,1fr)_4rem] gap-3">
          <Field label="Name"><Input value={name} maxLength={60} required autoComplete="off" onChange={e => setName(e.target.value)} className={FIELD} /></Field>
          <Field label="Emoji"><Input value={emoji} maxLength={8} placeholder="🎯" onChange={e => setEmoji(e.target.value)} className={cn(FIELD, 'px-1 text-center')} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Money label="Target (£)" value={target} onChange={text => { setTarget(text); setOther(''); }} required />
          <Money label="Saved so far (£)" value={current} onChange={setCurrent} />
          {emergency && cost !== null && (
            <div role="group" aria-label="Target in months of needs" className="col-span-2 flex flex-wrap items-center gap-2">
              <span className="w-full text-xs text-muted-foreground">Months of needs</span>
              {MONTHS.map(months => {
                const on = amountIn(target) === targetFor(months, cost);
                return <button key={months} type="button" aria-pressed={on} aria-label={`${months} months`} onClick={() => { setTarget(asTyped(targetFor(months, cost))); setOther(''); }} className={cn(PILL, 'min-w-11', on ? 'bg-ribbon text-ribbon-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-ribbon' : 'bg-muted')}>{months}</button>;
              })}
              <Input
                inputMode="numeric"
                autoComplete="off"
                aria-label="Other number of months"
                placeholder="Other"
                maxLength={2}
                value={other}
                onChange={e => {
                  const text = e.target.value.replace(/\D/g, '');
                  if (!other) setWas(target);
                  setOther(text);
                  if (Number(text) > 0) setTarget(asTyped(targetFor(Number(text), cost)));
                  else if (other) setTarget(was);
                }}
                // Enter here would save the goal before the target is looked at.
                onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
                className={cn(FIELD, 'w-20 tabular-nums')}
              />
            </div>
          )}
          <Money label="Put away a month (£)" value={part} onChange={setPart} />
          <Day label="Wanted by" value={by} onChange={setBy} />
          <Day label="Started" value={from} onChange={setFrom} />
          <label className="flex min-h-11 items-center gap-3 self-end text-sm"><Checkbox checked={emergency} onCheckedChange={on => setEmergency(on === true)} />Emergency fund</label>
        </div>
        {emergency && fund && <p role="status" className="text-xs text-muted-foreground">Takes over from {fund}.</p>}
        {refused && <p role="alert" className="text-xs text-destructive">Give it a name and a target above £0.</p>}
        {goal && goal.contributions.length > 0 && <button type="button" onClick={onPayments} className={cn(TEXT_LINK, '-my-2 self-start text-sm')}>{goal.contributions.length} paid in</button>}
        <div className="flex gap-2">
          {goal && <Button type="button" variant="outline" className="h-11 text-destructive hover:text-destructive" onClick={onDelete}>Delete</Button>}
          <Button type="submit" className="h-11 flex-1">Save</Button>
        </div>
      </form>
    </>
  );
}

const NONE = 'none';
const dated = (day: string) => formatDayMonth(day, { withYear: true });
export interface MoneyIn { amount: number; date: string; note?: string; accountId?: string }

/** Whether money put towards a goal adds to the account it is noted against, or leaves it. */
export const goesIn = (account: BankAccount) => account.type === 'savings' || account.type === 'investment';

/** Money paid in to a goal. With an account chosen, its balance follows, unless the bank payment moves it already. */
export function MoneyForm({ goal, accounts, followed, onSave }: { goal: Goal; accounts: readonly BankAccount[]; followed: ReadonlySet<string>; onSave: (money: MoneyIn) => void }) {
  const today = toISODate(new Date());
  const [text, setText] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [accountId, setAccountId] = useState(NONE);
  const amount = amountIn(text);
  const account = accounts.find(a => a.id === accountId);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (amount) onSave({ amount, date: date || today, note: note.trim() || undefined, accountId: account?.id });
  };
  return (
    <>
      <SheetTitle>Add money</SheetTitle>
      <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
        <p className="text-sm">{goal.emoji} {goal.name}</p>
        <div className="grid grid-cols-2 gap-4">
          <Money label="Amount (£)" value={text} onChange={setText} required />
          <Day label="Date" value={date} onChange={setDate} max={today} />
        </div>
        <Field label="Note"><Input value={note} maxLength={120} autoComplete="off" onChange={e => setNote(e.target.value)} className={FIELD} /></Field>
        <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          Account
          <Select value={accountId} onValueChange={setAccountId}>
            <SelectTrigger aria-label="Account" className="!min-h-11 text-foreground"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value={NONE}>No account</SelectItem>
              {accounts.filter(a => !a.closedOn).map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <span role="status">{account && followed.has(account.id) ? `${account.name} follows your bank payments, so its balance does not change here.` : account && amount ? `${account.name} goes ${goesIn(account) ? 'up' : 'down'} by ${pounds(amount)}.` : 'No bank balance changes.'}</span>
        </div>
        <Button type="submit" className="h-11">Add</Button>
      </form>
    </>
  );
}

/** What a goal has held since it began, and every payment in. */
export function GoalPayments({ goal, accounts, onDelete }: { goal: Goal; accounts: readonly BankAccount[]; onDelete: (id: string) => void }) {
  const points = savedOverTime(goal, toISODate(new Date()));
  const long = points[points.length - 1]!.day - points[0]!.day > 60;
  return (
    <>
      <SheetTitle>{goal.emoji} {goal.name}</SheetTitle>
      <p id="goal-paid-in" tabIndex={-1} className="-mt-2 text-sm tabular-nums text-muted-foreground outline-none">{pounds(goal.currentAmount)} saved{goal.startDate && ` since ${formatMonthYear(goal.startDate)}`}</p>
      {points.length > 1 && (
        <div role="img" aria-label={`Saved over time, from ${glance(points[0]!.amount)} to ${glance(points[points.length - 1]!.amount)}`} className="h-40 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              {cellGround('goal-saved', 'hsl(var(--chart-2))')}
              <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="day" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(day: number) => (long ? formatMonthYear(isoOfEpochDay(day)) : formatDayMonth(isoOfEpochDay(day)))} minTickGap={32} tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
              <YAxis width={44} tickFormatter={axisMoney} tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
              <Tooltip labelFormatter={(day: number) => dated(isoOfEpochDay(day))} formatter={(value: number) => [pounds(value), 'Saved']} contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 16, fontSize: 12, color: 'hsl(var(--foreground))' }} />
              <Area type="linear" dataKey="amount" stroke="hsl(var(--chart-2))" strokeWidth={2} fill="url(#goal-saved)" fillOpacity={1} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
      <ul>
        {[...goal.contributions].sort((a, b) => b.date.localeCompare(a.date)).map(c => (
          <li key={c.id} className="flex min-h-14 items-center gap-3 border-t border-border text-sm first:border-t-0">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="tabular-nums">{dated(c.date)}</span>
              <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{[accounts.find(a => a.id === c.bankAccountId)?.name, c.note].filter(Boolean).join(' · ')}</span>
            </span>
            <b className="shrink-0 tabular-nums">{pounds(c.amount)}</b>
            <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${pounds(c.amount)} on ${dated(c.date)}`} className="-mr-2 size-11 shrink-0 text-muted-foreground" onClick={() => onDelete(c.id)}><Trash2 aria-hidden="true" className="size-4" /></Button>
          </li>
        ))}
        {goal.contributions.length === 0 && <li className="py-3 text-sm text-muted-foreground">Nothing paid in yet.</li>}
      </ul>
    </>
  );
}
