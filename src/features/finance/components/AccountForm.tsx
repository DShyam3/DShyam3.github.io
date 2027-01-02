import { useId, useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { SheetTitle } from '@/components/ui/sheet';
import { bankOf } from '@/lib/finance/bank-groups';
import { epochDay } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import type { BankAccount } from '../finance-types';
import { kindOf, rateOf, stampTyped, typedBalance } from '../next/accounts/accounts-model';
import { BOX, Choices, Field, FormButtons, More } from '../next/form';
import { poundsOf } from '../utils/calculations';
import { BankLogo } from './BankLogo';

const TYPES: [BankAccount['type'], string][] = [['checking', 'Current'], ['savings', 'Savings'], ['credit', 'Card'], ['investment', 'Investments']];
const BALANCE: Record<BankAccount['type'], string> = { checking: 'Balance (£)', savings: 'Balance (£)', credit: 'Owed now (£)', investment: 'Cash not invested (£)' };
const digits = (text: string, most: number) => text.replace(/\D/g, '').slice(-most);

/** Adds an account, or changes one. Balances sent by a linked bank are not asked for; card statements may still be overridden. */
export function AccountForm({ account, fromBank = false, saving, onSave, onClose }: {
  account?: BankAccount;
  /** The bank is still linked and keeps this account up to date. */
  fromBank?: boolean;
  saving: boolean;
  onSave: (account: Omit<BankAccount, 'id'>) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<BankAccount['type']>(account?.type ?? 'checking');
  const [issuer, setIssuer] = useState(account?.issuer ?? '');
  const [name, setName] = useState(account?.name ?? '');
  const card = type === 'credit';
  const [balance, setBalance] = useState(account ? String(typedBalance(account.type, account.balance)) : '');
  // Typed again at the same figure is still today's figure.
  const [retyped, setRetyped] = useState(false);
  const [limit, setLimit] = useState(account?.creditLimit == null ? '' : String(account.creditLimit));
  const [stmtBal, setStmtBal] = useState(account?.statementBalance == null ? '' : String(account.statementBalance));
  const [stmtDate, setStmtDate] = useState(account?.statementDate ?? '');
  const [stmtDue, setStmtDue] = useState(account?.statementDueDate ?? '');
  const [rate, setRate] = useState(account?.interestRate == null ? '' : String(account.interestRate));
  const [payInTarget, setPayInTarget] = useState(account?.monthlyPayInTarget == null ? '' : String(account.monthlyPayInTarget));
  const [monthFee, setMonthFee] = useState(account?.monthlyFee == null ? '' : String(account.monthlyFee));
  const [fee, setFee] = useState(account?.annualFee ? String(account.annualFee) : '');
  const [sortCode, setSortCode] = useState(account?.sortCode ?? '');
  const [last4, setLast4] = useState(account?.accountNumberLast4 ?? '');
  const [openedOn, setOpenedOn] = useState(account?.openedOn ?? '');
  const [closedOn, setClosedOn] = useState(account?.closedOn ?? '');
  const [useCase, setUseCase] = useState(account?.useCase ?? '');

  const checking = type === 'checking';
  const hasRate = checking || type === 'savings';
  const interestRate = hasRate ? rateOf(rate) : null;
  const creditLimit = card && limit.trim() !== '' ? poundsOf(limit) : null;
  const statementBalance = card && stmtBal.trim() !== '' ? poundsOf(stmtBal) : null;
  const monthlyPayInTarget = checking && payInTarget.trim() !== '' ? poundsOf(payInTarget) : null;
  const monthlyFee = checking && monthFee.trim() !== '' ? poundsOf(monthFee) : null;
  const annualFee = fee.trim() === '' ? 0 : poundsOf(fee);
  const wrong = {
    rate: interestRate === undefined && 'Type interest as a number from 0 to 100.',
    limit: card && limit.trim() !== '' && creditLimit === null && 'Type the limit as an amount, such as 2500.',
    stmtBal: card && stmtBal.trim() !== '' && statementBalance === null && 'Type the statement balance as an amount, such as 412.50.',
    stmtDates: card && stmtDate !== '' && stmtDue !== '' && stmtDue < stmtDate && 'The due date must be on or after the statement date.',
    payIn: checking && payInTarget.trim() !== '' && (monthlyPayInTarget === null || monthlyPayInTarget <= 0) && 'Type the monthly pay-in as an amount above 0, such as 2000.',
    monthFee: checking && monthFee.trim() !== '' && monthlyFee === null && 'Type the monthly fee as an amount, such as 5.',
    fee: annualFee === null && 'Type the fee as an amount, such as 35 or 7.99.',
    sort: !card && sortCode !== '' && sortCode.length !== 6 && 'A sort code has six digits.',
    last4: last4 !== '' && last4.length !== 4 && 'Use the last four digits.',
  };
  const suggested = issuer.trim() && `${bankOf(issuer).name} ${kindOf({ type, name: '', issuer } as BankAccount).toLowerCase()}`;
  const inMore = [wrong.fee, wrong.sort, wrong.last4].filter(Boolean);
  const isWrong = Object.values(wrong).some(Boolean);
  const [message, moreMessage] = [useId(), useId()];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saving || isWrong || interestRate === undefined || annualFee === null) return;
    const effectiveStmtDate = (() => {
      if (!card) return account?.statementDate;
      if (!stmtDate) return null;
      // If due date moved to another cycle without editing the hidden statement date, drop the stale cut-off.
      const dueMoved = stmtDue !== (account?.statementDueDate ?? '');
      const dateUntouched = stmtDate === (account?.statementDate ?? '');
      if (dueMoved && dateUntouched && stmtDue) {
        const gap = (epochDay(stmtDue) ?? 0) - (epochDay(stmtDate) ?? 0);
        if (gap < 0 || gap > 35 || (account?.statementDueDate && stmtDue.slice(0, 7) !== account.statementDueDate.slice(0, 7))) return null;
      }
      return stmtDate;
    })();
    onSave(stampTyped({
      ...account,
      type,
      issuer: issuer.trim(),
      name: name.trim() || suggested,
      balance: typedBalance(type, Number(balance) || 0),
      creditLimit: card ? creditLimit : account?.creditLimit,
      statementBalance: card ? statementBalance : account?.statementBalance,
      statementDate: effectiveStmtDate,
      statementDueDate: card ? (stmtDue || null) : account?.statementDueDate,
      interestRate,
      monthlyPayInTarget: checking ? monthlyPayInTarget : account?.monthlyPayInTarget,
      monthlyFee: checking ? monthlyFee : account?.monthlyFee,
      annualFee,
      sortCode: card ? account?.sortCode ?? null : sortCode || null,
      accountNumberLast4: last4 || null,
      openedOn: openedOn || null,
      closedOn: closedOn || null,
      useCase: useCase.trim() || undefined,
    }, account?.id, retyped ? undefined : account?.balance));
  };
  const nameBox = <Field label="Name it anything" className="flex-1"><Input value={name} onChange={e => setName(e.target.value)} required={!!account} placeholder={suggested} maxLength={80} autoComplete="off" className={BOX} /></Field>;

  return (
    <>
      <SheetTitle className="text-base font-bold">{account ? 'Edit account' : 'Add account'}</SheetTitle>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-end gap-3">
          <BankLogo name={issuer || name} className="size-11" />
          {account ? nameBox : <Field label="Bank" className="flex-1"><Input value={issuer} onChange={e => setIssuer(e.target.value)} required maxLength={80} autoComplete="off" className={BOX} /></Field>}
        </div>
        {!account && <Choices label="Kind of account" value={type} options={TYPES} onChange={next => setType(next)} />}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Not a decimal keypad: a phone's has no minus sign, and an overdraft needs one. */}
          {!fromBank && <Field label={BALANCE[type]}><Input type="number" step="0.01" required={type !== 'investment'} value={balance} onChange={e => { setBalance(e.target.value); setRetyped(true); }} className={cn(BOX, 'tabular-nums')} /></Field>}
          {card && (!fromBank || account?.creditLimit == null) && <Field label="Limit (£)"><Input inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} aria-invalid={!!wrong.limit} aria-describedby={wrong.limit ? message : undefined} className={cn(BOX, 'tabular-nums')} /></Field>}
          {card && <Field label="Latest statement (£)"><Input inputMode="decimal" value={stmtBal} onChange={e => setStmtBal(e.target.value)} aria-invalid={!!wrong.stmtBal} aria-describedby={wrong.stmtBal ? message : undefined} className={cn(BOX, 'tabular-nums')} /></Field>}
          {card && <Field label="Statement due"><Input type="date" value={stmtDue} onChange={e => setStmtDue(e.target.value)} aria-invalid={!!wrong.stmtDates} aria-describedby={wrong.stmtDates ? message : undefined} className={BOX} /></Field>}
          {hasRate && <Field label="Interest (% a year)"><Input inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} aria-invalid={!!wrong.rate} aria-describedby={wrong.rate ? message : undefined} className={cn(BOX, 'tabular-nums')} /></Field>}
          {checking && <Field label="Pay in each month (£)"><Input inputMode="decimal" value={payInTarget} placeholder="e.g. 2000" onChange={e => setPayInTarget(e.target.value)} aria-invalid={!!wrong.payIn} aria-describedby={wrong.payIn ? message : undefined} className={cn(BOX, 'tabular-nums')} /></Field>}
          {checking && <Field label="Fee if missed (£)"><Input inputMode="decimal" value={monthFee} placeholder="e.g. 5" onChange={e => setMonthFee(e.target.value)} aria-invalid={!!wrong.monthFee} aria-describedby={wrong.monthFee ? message : undefined} className={cn(BOX, 'tabular-nums')} /></Field>}
        </div>
        {(wrong.rate || wrong.limit || wrong.stmtBal || wrong.stmtDates || wrong.payIn || wrong.monthFee) && <p id={message} role="alert" className="text-xs text-destructive">{wrong.rate || wrong.limit || wrong.stmtBal || wrong.stmtDates || wrong.payIn || wrong.monthFee}</p>}
        {checking && !wrong.monthFee && monthlyFee !== null && monthlyFee > 0 && monthlyPayInTarget === null && <p className="text-xs text-muted-foreground">Add a monthly pay-in target to get a reminder on Today.</p>}
        {card && !wrong.stmtBal && statementBalance !== null && !stmtDue && <p className="text-xs text-muted-foreground">Add a due date to place this statement on the calendar.</p>}
        {fromBank && <p className="text-xs text-muted-foreground">Your bank keeps the balance up to date.</p>}
        {type === 'investment' && <p className="text-xs text-muted-foreground">Shares and funds go on the Investments page.</p>}
        {!account && nameBox}
        <More wrong={inMore.length > 0}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {!card && !(fromBank && account?.sortCode) && <Field label="Sort code"><Input inputMode="numeric" value={sortCode} onChange={e => setSortCode(digits(e.target.value, 6))} autoComplete="off" aria-invalid={!!wrong.sort} aria-describedby={wrong.sort ? moreMessage : undefined} className={cn(BOX, 'tabular-nums')} /></Field>}
            {!(fromBank && account?.accountNumberLast4) && <Field label={card ? 'Card, last 4 digits' : 'Account, last 4 digits'}><Input inputMode="numeric" value={last4} onChange={e => setLast4(digits(e.target.value, 4))} autoComplete="off" aria-invalid={!!wrong.last4} aria-describedby={wrong.last4 ? moreMessage : undefined} className={cn(BOX, 'tabular-nums')} /></Field>}
            <Field label="Yearly fee (£)"><Input inputMode="decimal" value={fee} onChange={e => setFee(e.target.value)} aria-invalid={!!wrong.fee} aria-describedby={wrong.fee ? moreMessage : undefined} className={cn(BOX, 'tabular-nums')} /></Field>
            {card && <Field label="Statement date"><Input type="date" value={stmtDate} onChange={e => setStmtDate(e.target.value)} aria-invalid={!!wrong.stmtDates} aria-describedby={wrong.stmtDates ? message : undefined} className={BOX} /></Field>}
            <Field label="Opened"><Input type="date" value={openedOn} onChange={e => setOpenedOn(e.target.value)} className={BOX} /></Field>
            {account && <Field label="Closed"><Input type="date" value={closedOn} onChange={e => setClosedOn(e.target.value)} className={BOX} /></Field>}
          </div>
          {inMore.length > 0 && <p id={moreMessage} role="alert" className="text-xs text-destructive">{inMore.join(' ')}</p>}
          <Field label="Used for"><Input value={useCase} onChange={e => setUseCase(e.target.value)} maxLength={200} autoComplete="off" className={BOX} /></Field>
        </More>
        <FormButtons save={account ? 'Save' : 'Add'} busy={saving} disabled={isWrong} onCancel={onClose} />
      </form>
    </>
  );
}
