import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { matchesCategoryRule } from '@/lib/finance';
import { epochDay, toISODate } from '@/lib/finance/dates';
import { resolveMerchant } from '@/lib/finance/merchant';
import { isActiveRecurring, tickIsForEarlierDate } from '@/lib/finance/recurring-detection';
import { openAndDownload } from '@/lib/download';
import { useFinanceData } from '../../FinanceDataContext';
import type { BankAccount, BudgetCategory, Goal } from '../../finance-types';
import { signedDocumentUrl } from '../../finance-storage';
import { stampTyped } from '../accounts/accounts-model';
import { formatGBP, poundsOf } from '../../utils/calculations';
import { pathForIncome } from '../income/paths';
import { CategorySelect, useCategoryOptions } from '../spending/CategorySelect';
import { usePaymentEditor } from '../spending/usePaymentEditor';
import { canTick } from '../today/today-model';
import { useThings } from './context';
import { splitKey, type ThingKey } from './things';

/** What can be changed about a thing without leaving its card. Nothing for a thing that is only added up. */
export function ThingEdits({ thing, onGone }: { thing: ThingKey; onGone: () => void }): ReactNode {
  const { kind, id } = splitKey(thing)!;
  switch (kind) {
    case 'payment': return <PaymentEdits id={id} onGone={onGone} />;
    case 'shop': return <ShopEdits slug={id} />;
    case 'category': return <CategoryEdits name={id} />;
    case 'account': return <AccountEdits id={id} />;
    case 'bill': return <BillEdits id={id} />;
    case 'goal': return <GoalEdits id={id} />;
    case 'debt': return <DebtEdits id={id} />;
    case 'payslip': return <PayslipFile id={id} />;
    case 'day': return <DayEdits date={id} />;
    default: return null;
  }
}

/** A payment made that day, or the day booked off. */
function DayEdits({ date }: { date: string }) {
  const { links, addPayment } = useThings();
  const today = toISODate(new Date());
  const [day] = links().days(date, date);
  const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
  const free = date >= today && !weekend && day && !day.off && !day.bankHoliday;
  if (date > today && !free) return null;
  return (
    <div className="flex gap-2">
      {date <= today && <Button type="button" variant="secondary" className="h-11 min-w-0 flex-1" onClick={() => addPayment(date)}>Add a payment</Button>}
      {free && <Button asChild variant="secondary" className="h-11 min-w-0 flex-1"><Link to={`${pathForIncome('leave')}?day=${date}`}>Book it off</Link></Button>}
    </div>
  );
}

/** One amount and its button. Saved by Enter or the button, never while half typed. */
function MoneyField({ label, value, action = 'Save', again = false, disabled = false, onSave }: {
  label: string;
  /** The saved amount. Without one the field starts, and ends, empty. */
  value?: number;
  action?: string;
  /** Saving the same amount still says something: it is right today. */
  again?: boolean;
  /** External busy guard so sibling fields on the same account cannot overlap writes. */
  disabled?: boolean;
  /** False when it did not save, which keeps what was typed. */
  onSave: (amount: number) => unknown;
}) {
  const field = useId();
  const saved = value === undefined ? '' : value.toFixed(2);
  const [text, setText] = useState(saved);
  const [was, setWas] = useState(saved);
  const [busy, setBusy] = useState(false);
  // A figure changed elsewhere, or by this save, replaces what is shown, but never what is half typed: a bank sync can land at any time.
  if (was !== saved) { setWas(saved); if (busy || text === was) setText(saved); }
  const amount = poundsOf(text);
  const changed = amount !== null && (value === undefined ? amount > 0 : amount !== value);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (amount === null || !(changed || again) || busy || disabled) return;
    setBusy(true);
    try {
      const saved = await onSave(amount);
      if (value === undefined && saved !== false) setText('');
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={e => void submit(e)} className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={field} className="text-xs text-muted-foreground">{label}</label>
      <span className="flex gap-2">
        <Input id={field} inputMode="decimal" value={text} placeholder="0.00" onChange={e => setText(e.target.value)} className="min-h-11 min-w-0 flex-1 tabular-nums" />
        {/* Not `disabled`: that would drop keyboard focus when a save puts it back. */}
        <Button type="submit" variant={changed ? 'default' : 'secondary'} aria-disabled={!(changed || (again && amount !== null)) || busy || disabled} className="h-11 shrink-0 aria-disabled:opacity-50">{action}</Button>
      </span>
    </form>
  );
}

function PaymentEdits({ id, onGone }: { id: string; onGone: () => void }) {
  const { mockTransactions } = useFinanceData();
  const { panel, dialogs } = usePaymentEditor(ids => { if (ids.has(id)) onGone(); });
  const payment = mockTransactions.find(tx => tx.id === id);
  return payment ? <>{panel(payment)}{dialogs}</> : null;
}

function ShopEdits({ slug }: { slug: string }) {
  const { mockTransactions, categoryRules, saveCategoryRule } = useFinanceData();
  const { links } = useThings();
  const categories = useCategoryOptions();
  const [busy, setBusy] = useState(false);
  const text = links().mark(`shop:${slug}`);
  const newest = mockTransactions.find(tx => (tx.merchant || tx.name) === text);
  if (!text || !newest) return null;
  const rule = categoryRules.find(r => matchesCategoryRule(newest, r));
  const save = (category: string) => {
    if (busy) return;
    setBusy(true);
    void saveCategoryRule({ ...rule, merchant_pattern: rule?.merchant_pattern ?? (newest.merchant || resolveMerchant(newest.name).label || newest.name).trim(), category }).finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground">
      <span>Always file under</span>
      <CategorySelect label="Always file under" value={rule?.category ?? ''} onChange={save} options={categories} like={{ text, moneyIn: false }} placeholder="No rule yet" className="!min-h-11 w-full rounded-lg text-sm text-foreground" />
    </div>
  );
}

function CategoryEdits({ name }: { name: string }) {
  const { budgetCategories, budgets, datedBudget, setBudgetCategories, saveDataToSupabase } = useFinanceData();
  const [busy, setBusy] = useState(false);
  const group = budgetCategories.find(b => b.name.trim().toLowerCase() === name.trim().toLowerCase());
  // A savings budget is the sum of its lines, so it is set on them.
  if (!group || group.group === 'savings') return null;
  const month = toISODate(new Date()).slice(0, 7);
  const save = (next: Partial<BudgetCategory>) => {
    const updated = datedBudget(budgetCategories.map(b => (b.id === group.id ? { ...b, ...next } : b)));
    setBudgetCategories(updated);
    return saveDataToSupabase('budget', updated);
  };
  return (
    <div className="flex flex-col gap-2">
      <MoneyField label="Budget each month" value={group.budgeted || 0} onSave={budgeted => save({ budgeted })} />
      {budgets.of(group.id, month).carried !== 0 && (
        <Button
          type="button"
          variant="secondary"
          className="h-11 self-start aria-disabled:opacity-50"
          aria-disabled={busy}
          onClick={() => {
            if (busy) return;
            setBusy(true);
            void save({ history: [{ from: month, amount: group.budgeted }] }).finally(() => setBusy(false));
          }}
        >
          Forget earlier months
        </Button>
      )}
    </div>
  );
}

function AccountEdits({ id }: { id: string }) {
  const { bankAccounts, setBankAccounts, saveDataToSupabase, currentLoadGenerations, fetchSupabaseData } = useFinanceData();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const account = bankAccounts.find(a => a.id === id);
  if (!account || account.closedOn) return null;
  const fromBank = /^tl_(acc|card)_/.test(id);
  const card = account.type === 'credit';
  // A linked non-card sends its own balance and has no statement override.
  if (fromBank && !card) return null;
  if (!card && account.balance < 0) return null;

  const persistAccount = async (transform: (current: BankAccount) => BankAccount) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const updated = bankAccounts.map(a => (a.id === id ? transform(a) : a));
      const builtAt = currentLoadGenerations();
      const saved = await saveDataToSupabase('accounts', { bankAccounts: updated }, builtAt);
      // A bank sync that landed meanwhile knows better than this list.
      if (!saved || currentLoadGenerations().finance_bank_accounts !== builtAt.finance_bank_accounts) await fetchSupabaseData({ skipStaticReference: true });
      else setBankAccounts(current => (current === bankAccounts ? updated : current));
      return saved;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {!fromBank && (
        <MoneyField
          label={card ? 'Owed now' : 'Balance now'}
          value={card ? Math.max(0, -account.balance) : account.balance}
          again={!card && !id.startsWith('tl_')}
          disabled={saving}
          onSave={amount => persistAccount(a => stampTyped({ ...a, balance: card ? -amount : amount }, id))}
        />
      )}
      {card && <CardStatementEdits account={account} busy={saving} onSave={patch => persistAccount(a => ({ ...a, ...patch }))} />}
    </div>
  );
}

/** Manual full-statement balance and due date override for any open credit card. */
function CardStatementEdits({ account, busy, onSave }: {
  account: BankAccount;
  busy: boolean;
  onSave: (patch: Pick<BankAccount, 'statementBalance' | 'statementDate' | 'statementDueDate'>) => Promise<boolean>;
}) {
  const [balId, dueId, errId] = [useId(), useId(), useId()];
  const balInputRef = useRef<HTMLInputElement>(null);
  const savedBal = account.statementBalance == null ? '' : account.statementBalance.toFixed(2);
  const savedDue = account.statementDueDate ?? '';
  const [balText, setBalText] = useState(savedBal);
  const [dueText, setDueText] = useState(savedDue);
  const [was, setWas] = useState({ bal: savedBal, due: savedDue });

  if (was.bal !== savedBal || was.due !== savedDue) {
    const syncBal = busy || balText === was.bal;
    const syncDue = busy || dueText === was.due;
    setWas({ bal: savedBal, due: savedDue });
    if (syncBal) setBalText(savedBal);
    if (syncDue) setDueText(savedDue);
  }

  const parsedBal = balText.trim() === '' ? null : poundsOf(balText);
  const badBal = balText.trim() !== '' && parsedBal === null;
  const due = dueText.trim() || null;
  const changed = parsedBal !== (account.statementBalance ?? null) || due !== (account.statementDueDate ?? null);
  const hasSaved = account.statementBalance != null || account.statementDueDate != null || account.statementDate != null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || badBal || !changed) return;
    // Clear a stored cut-off date whenever due date moved to another cycle or before/too far past it.
    const keepStatementDate = (() => {
      if (!account.statementDate || !due) return null;
      if (due < account.statementDate) return null;
      if (account.statementDueDate && due.slice(0, 7) !== account.statementDueDate.slice(0, 7)) return null;
      const gap = (epochDay(due) ?? 0) - (epochDay(account.statementDate) ?? 0);
      return gap <= 35 ? account.statementDate : null;
    })();
    await onSave({ statementBalance: parsedBal, statementDate: keepStatementDate, statementDueDate: due });
  };

  const clear = async () => {
    if (busy || !hasSaved) return;
    const saved = await onSave({ statementBalance: null, statementDate: null, statementDueDate: null });
    if (saved) balInputRef.current?.focus();
  };

  return (
    <form onSubmit={e => void submit(e)} className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={balId} className="text-xs text-muted-foreground">Latest statement (£)</label>
          <Input
            ref={balInputRef}
            id={balId}
            inputMode="decimal"
            value={balText}
            placeholder="0.00"
            aria-invalid={badBal}
            aria-describedby={badBal ? errId : undefined}
            onChange={e => setBalText(e.target.value)}
            className="min-h-11 min-w-0 tabular-nums"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={dueId} className="text-xs text-muted-foreground">Statement due</label>
          <Input
            id={dueId}
            type="date"
            value={dueText}
            onChange={e => setDueText(e.target.value)}
            className="min-h-11 min-w-0 tabular-nums"
          />
        </div>
      </div>
      {badBal && <p id={errId} role="alert" className="text-xs text-destructive">Type the statement balance as an amount, such as 412.50.</p>}
      {!badBal && parsedBal !== null && !due && <p className="text-xs text-muted-foreground">Add a due date to place this statement on the calendar.</p>}
      <div className="flex gap-2">
        <Button type="submit" variant={changed && !badBal ? 'default' : 'secondary'} aria-disabled={!changed || badBal || busy} className="h-11 flex-1 aria-disabled:opacity-50">
          Save statement
        </Button>
        {hasSaved && (
          <Button type="button" variant="ghost" aria-disabled={busy} className="h-11 shrink-0 aria-disabled:opacity-50" onClick={() => void clear()}>
            Clear
          </Button>
        )}
      </div>
    </form>
  );
}

function BillEdits({ id }: { id: string }) {
  const { allRecurrings } = useFinanceData();
  const { toggleRecurringPaid, editBill, billsBusy, links } = useThings();
  const bill = allRecurrings.find(b => b.id === id);
  if (!bill) return null;
  const active = isActiveRecurring(bill);
  const today = toISODate(new Date());
  const due = links().due(id);
  const tick = active && !bill.isPaid && due !== undefined && canTick(bill, due, today);
  // Until its day comes, a yearly bill still holds last year's tick, which is not this one's to undo.
  const untick = active && bill.isPaid && !tickIsForEarlierDate(bill, today);
  const canEdit = bill.status !== 'dismissed';
  if (!tick && !untick && !canEdit) return null;
  return (
    <div className="flex gap-2">
      {(tick || untick) && (
        <Button type="button" variant={bill.isPaid ? 'outline' : 'default'} aria-disabled={billsBusy} className="h-11 flex-1 aria-disabled:opacity-50" onClick={() => { if (!billsBusy) toggleRecurringPaid(id); }}>
          {bill.isPaid ? 'Not paid after all' : 'Mark paid'}
        </Button>
      )}
      {canEdit && (
        <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => editBill(bill)}>Edit bill</Button>
      )}
    </div>
  );
}

function GoalEdits({ id }: { id: string }) {
  const { goals, setGoals, saveDataToSupabase } = useFinanceData();
  const { toast } = useToast();
  const goal = goals.find(g => g.id === id);
  if (!goal) return null;
  const save = async (next: Partial<Goal>) => {
    const updated = goals.map(g => (g.id === id ? { ...g, ...next } : g));
    setGoals(updated);
    const saved = await saveDataToSupabase('goals', updated);
    // Left on screen it would look saved, and trying again would add the money twice.
    if (!saved) setGoals(current => (current === updated ? goals : current));
    return saved;
  };
  return (
    <div className="flex flex-col gap-4">
      <MoneyField
        label="Add money"
        action="Add"
        onSave={async amount => {
          const contribution = { id: `c_${Date.now()}`, amount, date: toISODate(new Date()) };
          const saved = await save({ currentAmount: Math.round((goal.currentAmount + amount) * 100) / 100, contributions: [contribution, ...goal.contributions] });
          if (saved) toast({ title: `${formatGBP(amount)} added to ${goal.name}`, description: 'Your bank balances have not changed.' });
          return saved;
        }}
      />
      <div className="flex gap-3">
        <MoneyField label="Each month" value={goal.monthlyContribution ?? 0} onSave={monthlyContribution => save({ monthlyContribution })} />
        <MoneyField label="Target" value={goal.targetAmount} onSave={targetAmount => (targetAmount > 0 ? save({ targetAmount }) : undefined)} />
      </div>
    </div>
  );
}

function DebtEdits({ id }: { id: string }) {
  const { debts, addDebtObservation } = useFinanceData();
  const debt = debts.find(d => d.id === id);
  if (!debt) return null;
  return <MoneyField label="Balance today" value={debt.balance} onSave={balance => addDebtObservation({ debtId: id, balance, observedOn: toISODate(new Date()), source: 'manual' })} />;
}

function PayslipFile({ id }: { id: string }) {
  const { payslips } = useFinanceData();
  const { toast } = useToast();
  const slip = payslips.find(p => p.id === id);
  if (!slip?.storagePath) return null;
  const open = async () => {
    const url = await signedDocumentUrl(slip.storagePath!);
    if (url) openAndDownload(url, `payslip-${slip.payDate}`);
    else toast({ title: 'The file did not open', description: 'Try again in a moment.', variant: 'destructive' });
  };
  return <Button type="button" variant="outline" className="h-11 w-full" onClick={() => void open()}>Open the payslip file</Button>;
}
