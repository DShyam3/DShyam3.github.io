/**
 * Add or edit a debt. One form for both, because the two used to be separate
 * copies of the same 500 lines and had already started to disagree.
 *
 * `kind` splits the fields rather than the component. A student loan is not
 * repaid on a schedule -- it is a share of income above a threshold -- so it
 * has no monthly payment, payoff date or balloon to ask for, and a mortgage
 * has no plan or course dates.
 */

import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { Plus, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Input } from '@/components/ui/input';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import type { Debt, DebtDraw } from '@/features/finance/finance-types';
import { formatGBP, priceOf } from '@/features/finance/utils/calculations';
import {
  DEBT_TYPE_LABELS,
  STUDENT_LOAN_PLAN_LABELS,
  STUDENT_LOAN_WRITE_OFF_YEARS,
  loanMonthlyRepayment,
  rateDeal,
  studentLoanPay,
  withRateDeal,
  type StudentLoanPlanKey,
} from '@/lib/finance';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../FinanceDataContext';
import { BOX, Choices, Field, FormButtons, More, PickField } from '../next/form';
import { isBorrowing, studentLoanBorrowed } from '@/lib/finance/student-loan';
import { repayingLoans } from '../next/loan/loan-model';
import { isStudentLoanDebt, useDebtMutations } from '../useDebtMutations';
import { useStudentLoanRules } from '../useStudentLoanRules';

export type DebtFormKind = 'standard' | 'student';

type StandardType = Exclude<Debt['type'], 'student'>;
const STANDARD_TYPES = (Object.keys(DEBT_TYPE_LABELS) as Debt['type'][])
  .filter((t): t is StandardType => t !== 'student');

interface FormState {
  name: string;
  type: StandardType;
  lender: string;
  repaymentType: 'amortising' | 'pcp';
  plan: StudentLoanPlanKey;
  balance: string;
  originalAmount: string;
  interestRate: string;
  /** The last day of that rate, and the one after it. */
  rateEnds: string;
  rateThen: string;
  minPayment: string;
  finalPayment: string;
  startDate: string;
  courseEndDate: string;
  payoffDate: string;
  notes: string;
  draws: DebtDraw[];
}

const str = (n: number | undefined) => (n === undefined || n === 0 ? '' : String(n));

const toForm = (kind: DebtFormKind, debt: Debt | null | undefined, defaultPlan: StudentLoanPlanKey, deal: ReturnType<typeof rateDeal> | null): FormState => ({
  name: debt?.name ?? (kind === 'student' ? 'Student loan' : ''),
  type: debt && debt.type !== 'student' ? debt.type : 'mortgage',
  lender: debt?.lender ?? (kind === 'student' ? 'Student Loans Company' : ''),
  repaymentType: debt?.repaymentType === 'pcp' ? 'pcp' : 'amortising',
  plan: debt?.studentLoanPlan ?? defaultPlan,
  balance: str(debt?.balance),
  originalAmount: str(debt?.originalAmount),
  // Shown even at nought: a saved 0 is an answer, and a blank is not.
  interestRate: deal ? String(deal.rate) : '',
  rateEnds: deal?.ends ?? '',
  rateThen: deal?.then === undefined ? '' : String(deal.then),
  minPayment: debt ? String(debt.minPayment) : '',
  finalPayment: str(debt?.finalPayment),
  startDate: debt?.startDate ?? '',
  courseEndDate: debt?.courseEndDate ?? '',
  payoffDate: debt?.payoffDate ?? '',
  notes: debt?.notes ?? '',
  // Only borrowing is edited here; refunds and payments on a student loan are
  // recorded from its section and carried through untouched.
  draws: (debt?.draws ?? []).filter(isBorrowing),
});

export function DebtFormDialog({
  open,
  onOpenChange,
  kind,
  debt,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: DebtFormKind;
  /** Present when editing. */
  debt?: Debt | null;
  onSaved?: (debt: Debt) => void;
}) {
  const { toast } = useToast();
  const { settings, debts } = useFinanceData();
  const { saveDebt } = useDebtMutations();
  const [saving, setSaving] = useState(false);
  const { today, planRules, rateNow } = useStudentLoanRules();

  const defaultPlan: StudentLoanPlanKey =
    settings.studentLoanPlan && settings.studentLoanPlan !== 'none' ? settings.studentLoanPlan : 'plan2';

  const [form, setForm] = useState<FormState>(() => toForm(kind, debt, defaultPlan, debt ? rateDeal(debt, today) : null));
  const [draw, setDraw] = useState({ date: '', amount: '', label: '' });

  // Re-seed on every open, so a cancelled edit does not leak into the next one.
  useEffect(() => {
    if (open) {
      setForm(toForm(kind, debt, defaultPlan, debt ? rateDeal(debt, today) : null));
      setDraw({ date: '', amount: '', label: '' });
    }
  }, [open, kind, debt, defaultPlan, today]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm(f => ({ ...f, [key]: value }));

  const drawTotal = form.draws.reduce((sum, d) => sum + d.amount, 0);
  const borrowed = studentLoanBorrowed({ draws: form.draws, originalAmount: priceOf(form.originalAmount) ?? 0 });
  const borrowedFromDraws = kind === 'student' ? borrowed.source === 'draws' : drawTotal > 0;
  const isStudent = kind === 'student';
  const typed = {
    balance: priceOf(form.balance),
    original: priceOf(form.originalAmount),
    rate: isStudent ? 0 : priceOf(form.interestRate),
    then: isStudent ? null : priceOf(form.rateThen),
    payment: isStudent ? 0 : priceOf(form.minPayment),
    balloon: isStudent || form.repaymentType !== 'pcp' ? 0 : priceOf(form.finalPayment),
  };
  const { threshold, repaymentRate: ratePercent } = planRules(form.plan);
  // As the Student loan page has it: payroll charges it on pay after salary sacrifice.
  const studentPay = studentLoanPay(settings.grossSalary || 0, settings.pensionType, settings.personalPensionPercent);
  // Its part of the one deduction, beside any other student loan.
  const thisLoan = {
    id: debt?.id ?? 'new', studentLoanPlan: form.plan,
    // Nothing typed yet is not a loan paid off.
    balance: typed.balance ?? (borrowed.total || 1), originalAmount: borrowed.total, draws: form.draws,
    observations: debt?.observations, courseEndDate: form.courseEndDate || undefined, startDate: form.startDate || undefined,
  };
  const loans = repayingLoans([...debts.filter(d => isStudentLoanDebt(d) && d.id !== thisLoan.id), thisLoan], settings.studentLoanPlan, today);
  const studentMonthly = loanMonthlyRepayment(thisLoan.id, loans, studentPay, [today, loans[loans.length - 1]!.from].sort()[1]!);
  // A student loan's rate is not a term of the loan: it follows from the plan,
  // the published RPI and cap, and on Plan 2 your salary. Worked out, not typed.
  const studentRate = rateNow(form.plan, form.courseEndDate || undefined, studentPay);

  const wrong = [typed.balance, typed.rate, typed.payment, typed.balloon].includes(undefined);
  const wrongRate = !isStudent && (typed.then === undefined || (form.rateEnds !== '') !== (typed.then != null) || (form.rateEnds !== '' && form.rateEnds < today));
  const wrongOriginal = !borrowedFromDraws && typed.original === undefined;
  const wrongInMore = wrongOriginal || wrongRate;
  const message = useId();
  const bad: Partial<Record<keyof FormState, boolean>> = {
    balance: typed.balance === undefined, interestRate: typed.rate === undefined, minPayment: typed.payment === undefined,
    finalPayment: typed.balloon === undefined, originalAmount: wrongOriginal, rateEnds: wrongRate, rateThen: wrongRate,
  };
  const alert = (
    <p id={message} role="alert" className="text-xs text-destructive">
      {wrong || wrongOriginal || typed.then === undefined ? 'Type each amount as a number, such as 1250.' : 'Give the day the rate ends, today or later, and the rate after it.'}
    </p>
  );

  const suggested = kind === 'student' ? 'Student loan' : form.lender.trim() ? `${form.lender.trim()} ${DEBT_TYPE_LABELS[form.type].toLowerCase()}` : DEBT_TYPE_LABELS[form.type];

  const addDraw = () => {
    const amount = priceOf(draw.amount) ?? 0;
    const valid = kind === 'student'
      ? studentLoanBorrowed({ draws: [{ date: draw.date, amount }] }).source === 'draws'
      : Boolean(draw.date) && amount > 0;
    if (!valid) {
      toast({ title: 'Borrowing needs a date and an amount', variant: 'destructive' });
      return;
    }
    set('draws', [...form.draws, { id: `dw_${Date.now()}`, date: draw.date, amount, label: draw.label || undefined }]);
    setDraw({ date: '', amount: '', label: '' });
  };

  // Enter in a borrowing field adds the row once any of it is filled in. In
  // an empty row it falls through and submits the dialog, as it always did.
  const onDrawKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || !(draw.date || draw.amount || draw.label)) return;
    e.preventDefault();
    addDraw();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { balance } = typed;
    if (wrong || wrongInMore || balance == null || saving) return;
    // A student loan's "You borrowed" shows this figure as entered, so a blank
    // field stays blank rather than borrowing today's balance.
    const original = isStudent
      ? borrowed.total
      : drawTotal > 0 ? drawTotal : typed.original ?? balance;

    const saved: Debt = {
      // Spread first so fields this form does not show (observations, emoji,
      // colour) survive an edit.
      ...(debt ?? { id: `d_${Date.now()}`, color: 'hsl(var(--destructive))' }),
      name: form.name.trim() || suggested,
      type: isStudent ? 'student' : form.type,
      lender: form.lender.trim(),
      repaymentType: isStudent ? 'income_contingent' : form.repaymentType,
      studentLoanPlan: isStudent ? form.plan : undefined,
      writeOffYears: isStudent ? STUDENT_LOAN_WRITE_OFF_YEARS[form.plan] : undefined,
      balance,
      originalAmount: original,
      // A student loan's payment is whatever payroll takes, so it is derived
      // from salary rather than typed; stored so the column stays meaningful.
      minPayment: isStudent ? studentMonthly : typed.payment ?? 0,
      finalPayment: typed.balloon ?? 0,
      startDate: form.startDate || [...form.draws].sort((a, b) => a.date.localeCompare(b.date))[0]?.date || undefined,
      courseEndDate: isStudent ? form.courseEndDate || undefined : undefined,
      payoffDate: isStudent ? undefined : form.payoffDate || undefined,
      draws: [...form.draws, ...(debt?.draws ?? []).filter(d => !isBorrowing(d))],
      ...(isStudent
        ? { interestRate: Math.round(studentRate.rate * 100) / 100, ratePeriods: debt?.ratePeriods ?? [] }
        : withRateDeal(debt ?? { interestRate: 0 }, { rate: typed.rate ?? 0, ends: form.rateEnds, then: typed.then ?? undefined }, today)),
      notes: form.notes.trim() || undefined,
    };
    setSaving(true);
    const ok = await saveDebt(saved);
    setSaving(false);
    if (!ok) return;
    onOpenChange(false);
    onSaved?.(saved);
    toast({ title: debt ? 'Debt updated' : 'Debt added', description: saved.name });
  };

  const field = (key: keyof FormState, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label}>
      <Input value={form[key] as string} onChange={e => set(key, e.target.value as never)} aria-invalid={bad[key]} aria-describedby={bad[key] ? message : undefined} className={cn(BOX, 'tabular-nums')} {...props} />
    </Field>
  );
  const money = { inputMode: 'decimal' as const, placeholder: '0.00' };
  const borrowings = `${form.draws.length} borrowing${form.draws.length === 1 ? '' : 's'}`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <PillCardContent aria-describedby={undefined}>
        <SheetTitle className="text-base font-bold">{debt ? 'Edit' : 'Add'} {kind === 'student' ? 'student loan' : 'debt'}</SheetTitle>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {kind === 'standard' ? (
            <>
              <div className="grid grid-cols-2 gap-4">
                <PickField label="What it is" value={form.type} options={STANDARD_TYPES.map(t => [t, DEBT_TYPE_LABELS[t]])} onChange={v => set('type', v as StandardType)} />
                {field('lender', 'Owed to', { maxLength: 80, autoComplete: 'off', className: BOX })}
                {field('balance', 'Owed now (£)', { ...money, required: true })}
                {field('interestRate', 'Interest (% a year)', { inputMode: 'decimal', required: true })}
                {field('minPayment', 'Monthly payment (£)', { ...money, required: true })}
                {form.repaymentType === 'pcp' && field('finalPayment', 'Balloon at the end (£)', money)}
              </div>
              {(form.type === 'auto' || form.repaymentType === 'pcp') && (
                <Choices
                  label="Repaid by" value={form.repaymentType} onChange={v => set('repaymentType', v)}
                  options={[['amortising', 'Paid off monthly'], ['pcp', 'PCP, with a balloon']]}
                />
              )}
              {field('name', 'Name it anything', { placeholder: suggested, maxLength: 80, autoComplete: 'off', className: BOX })}
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4">
                {field('balance', 'Latest balance (£)', { ...money, required: true })}
                <PickField label="Plan" value={form.plan} options={(Object.keys(STUDENT_LOAN_PLAN_LABELS) as StudentLoanPlanKey[]).map(p => [p, STUDENT_LOAN_PLAN_LABELS[p]])} onChange={v => set('plan', v as StudentLoanPlanKey)} />
                {field('startDate', 'Course started', { type: 'date' })}
                {field('courseEndDate', 'Course ended', { type: 'date' })}
              </div>
              <p className="text-xs text-muted-foreground">
                {ratePercent}% of pay above {formatGBP(threshold)}: <b className="tabular-nums text-foreground">{formatGBP(studentMonthly)}</b> a month{loans.length > 1 && ' off this loan'}.
                {' '}Interest <b className="tabular-nums text-foreground">{studentRate.rate.toFixed(2)}%</b>.
                {' '}Written off {STUDENT_LOAN_WRITE_OFF_YEARS[form.plan]} years after repayments start.
              </p>
            </>
          )}

          {wrong && alert}
          <More value={form.draws.length > 0 ? borrowings : undefined} wrong={wrongInMore}>
            <div className="grid grid-cols-2 gap-4">
              {kind === 'student' && field('name', 'Name it anything', { placeholder: suggested, maxLength: 80, autoComplete: 'off', className: BOX })}
              {field('originalAmount', 'Borrowed (£)', {
                ...money,
                disabled: borrowedFromDraws,
                value: borrowedFromDraws ? String(kind === 'student' ? borrowed.total : drawTotal) : form.originalAmount,
              })}
              {kind === 'standard' && field('startDate', 'Taken on', { type: 'date' })}
              {kind === 'standard' && field('payoffDate', 'Last payment due', { type: 'date' })}
              {kind === 'standard' && field('rateEnds', 'Rate ends', { type: 'date', min: today })}
              {kind === 'standard' && field('rateThen', 'Then (% a year)', { inputMode: 'decimal' })}
            </div>
            {wrongInMore && !wrong && alert}
            <fieldset className="flex min-w-0 flex-col gap-4">
              <legend className="pb-1 text-xs text-muted-foreground">{kind === 'student' ? 'What you borrowed, a year at a time' : 'Extra borrowed since'}</legend>
              {form.draws.length > 0 && (
                <ul className="divide-y divide-border rounded-xl bg-well px-3">
                  {[...form.draws].sort((a, b) => a.date.localeCompare(b.date)).map(d => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-1 text-sm">
                      <span className="min-w-0">
                        <span className="tabular-nums font-semibold">{formatGBP(d.amount)}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {new Date(d.date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}{d.label ? ` · ${d.label}` : ''}
                        </span>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${formatGBP(d.amount)} borrowed ${d.date}`}
                        onClick={() => set('draws', form.draws.filter(x => x.id !== d.id))}
                        className="size-11 shrink-0 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="grid grid-cols-2 gap-4">
                <Field label="Date"><Input type="date" value={draw.date} onChange={e => setDraw({ ...draw, date: e.target.value })} onKeyDown={onDrawKeyDown} className={BOX} /></Field>
                <Field label="Amount (£)"><Input inputMode="decimal" value={draw.amount} onChange={e => setDraw({ ...draw, amount: e.target.value })} onKeyDown={onDrawKeyDown} className={cn(BOX, 'tabular-nums')} /></Field>
              </div>
              <div className="flex items-end gap-3">
                <Field label="What for" className="flex-1"><Input value={draw.label} onChange={e => setDraw({ ...draw, label: e.target.value })} onKeyDown={onDrawKeyDown} className={BOX} /></Field>
                <Button type="button" variant="outline" onClick={addDraw} aria-label="Add borrowing" className="h-11 shrink-0"><Plus className="h-4 w-4" />Add</Button>
              </div>
            </fieldset>
            <Field label="Notes"><Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} className="text-foreground" /></Field>
          </More>

          <FormButtons save={debt ? 'Save' : 'Add'} disabled={wrong || wrongInMore || saving} onCancel={() => onOpenChange(false)} />
        </form>
      </PillCardContent>
    </Sheet>
  );
}
