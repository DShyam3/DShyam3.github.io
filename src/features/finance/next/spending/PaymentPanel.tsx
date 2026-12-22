import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { calculateRuleImpact, canonicalMerchantName, isUncategorisedTransaction, matchesCategoryRule, resolveMerchant, type CategoryRule } from '@/lib/finance';
import { formatDate } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import type { MockTransaction } from '../../finance-types';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { LINK } from '../ui';
import { axisStep, refundChoices, shopYear } from './activity-model';
import { PlainSelect } from './AddPaymentSheet';
import { CategorySelect, type CategoryOption } from './CategorySelect';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pill = 'inline-flex shrink-0 items-center rounded-full px-2 py-1 text-xs font-bold';
const row = 'flex items-start justify-between gap-4 border-b border-border py-3 text-sm';

interface Props {
  payment: MockTransaction;
  /** Inside a card that already names the shop, the amount and the account. */
  bare?: boolean;
  /** The category the classifier filled in, when nobody has filed it. */
  guess?: string;
  reimbursed: boolean;
  categories: readonly CategoryOption[];
  onChange: (change: Partial<MockTransaction>) => void;
  onSplit: () => void;
  onDelete: () => void;
  onShop: () => void;
  onEditRule: (rule: CategoryRule) => void;
}

/** One payment: what it was, where it counts, and what can be done with it. Mount it with a `key` of the payment's id. */
export function PaymentPanel({ payment, bare, guess, reimbursed, categories, onChange, onSplit, onDelete, onShop, onEditRule }: Props) {
  const {
    mockTransactions, spendingLedger, bankAccounts, categoryRules, saveCategoryRule,
    paymentSplits, storedSplits, splitsAvailable,
    transferExcludedIds, transferLinks, autoTransferLinks, deleteTransferLink, dismissTransferPair, decideTransferSingleLeg,
    transactionNetting, transactionNettingAvailable, saveTransactionNetting, deleteTransactionNetting,
  } = useFinanceData();
  const [busy, setBusy] = useState(false);
  const [matching, setMatching] = useState(false);
  const run = async (task: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await task(); } finally { setBusy(false); }
  };

  const { id } = payment;
  const shop = canonicalMerchantName(payment.merchant || payment.name);
  const account = bankAccounts.find(a => a.id === (payment.bankAccountId || payment.accountId));
  const fromBank = id.startsWith('tl_') || id.startsWith('stmt_');
  const bankText = payment.merchant || payment.name;
  const ownMoney = transferExcludedIds.has(id);
  const parts = paymentSplits.get(id);
  // Saved parts that no longer add up count for nothing, so the payment says so.
  const brokenSplit = !parts && storedSplits.some(part => part.transactionId === id);
  const unfiled = isUncategorisedTransaction(payment);

  const year = useMemo(() => (ownMoney || payment.amount <= 0 ? null : shopYear(spendingLedger, payment)), [ownMoney, spendingLedger, payment]);
  const refunds = transactionNetting.filter(link => link.parentTransactionId === id);
  const refundOf = transactionNetting.find(link => link.inflowTransactionId === id);
  const paymentOf = (transactionId: string) => mockTransactions.find(tx => tx.id === transactionId);

  const pattern = (payment.merchant || resolveMerchant(payment.name).label || payment.name).trim();
  const rule = categoryRules.find(r => matchesCategoryRule(payment, r));
  const others = useMemo(
    () => (unfiled || rule || !pattern ? 0 : calculateRuleImpact(mockTransactions, { merchant_pattern: pattern, category: payment.category }).unmodifiedCount),
    [unfiled, rule, pattern, mockTransactions, payment.category],
  );

  const notATransfer = () => run(async () => {
    const link = transferLinks.find(l => l.outflowTransactionId === id || l.inflowTransactionId === id);
    const pair = autoTransferLinks.find(p => p.outflowId === id || p.inflowId === id);
    if (link && !(await deleteTransferLink(link.id))) return;
    // Without this the same pair would be linked again as soon as the link goes.
    if (link) await dismissTransferPair(link.outflowTransactionId, link.inflowTransactionId);
    else if (pair) await dismissTransferPair(pair.outflowId, pair.inflowId);
    else await decideTransferSingleLeg(id, 'external');
  });

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {!bare && (
        <div className="flex min-w-0 flex-col gap-2">
          <h2 className="break-words text-base font-bold">{shop}</h2>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={cn('break-all text-3xl font-bold tabular-nums', payment.amount < 0 && 'text-positive')}>
              {payment.amount < 0 && '+'}{formatGBP(Math.abs(payment.amount))}
            </span>
            <span className={cn(pill, fromBank ? 'bg-positive/10 text-positive' : 'bg-muted text-muted-foreground')}>{fromBank ? 'Settled' : 'Added by you'}</span>
          </div>
        </div>
      )}

      <dl className="empty:hidden">
        {!bare && <div className={row}><dt className="text-muted-foreground">Date</dt><dd className="text-right font-bold">{formatDate(payment.date)}</dd></div>}
        {!bare && <div className={row}><dt className="text-muted-foreground">Account</dt><dd className="min-w-0 break-words text-right font-bold">{account?.name ?? 'None'}</dd></div>}
        {fromBank && <div className={row}><dt className="shrink-0 text-muted-foreground">Bank text</dt><dd className="min-w-0 break-words text-right font-bold">{bankText}</dd></div>}
        {ownMoney && <div className={row}><dt className="text-muted-foreground">Counts as</dt><dd className="text-right font-bold">Your own money moving, not spending</dd></div>}
      </dl>

      {parts ? (
        <section className="flex flex-col" aria-label="Split">
          <h3 className="text-sm font-bold">Split into {parts.length} parts</h3>
          <ul>
            {parts.map((part, i) => (
              <li key={i} className={row}>
                <span className="min-w-0 break-words text-muted-foreground">{part.category}</span>
                <b className="tabular-nums">{formatGBP(part.amount)}</b>
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" className="mt-3 h-11 w-full" onClick={onSplit}>Change the split</Button>
        </section>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Category</span>
            <CategorySelect
              label="Category"
              value={unfiled ? '' : payment.category}
              onChange={category => onChange({ category })}
              options={categories}
              placeholder={guess ? `${guess}, guessed` : 'No category yet'}
            />
            {guess && (
              <button type="button" onClick={() => onChange({ category: guess })} className={cn(LINK, 'self-start')}>Yes, {guess}</button>
            )}
          </div>
          {brokenSplit && <p role="alert" className="text-xs text-destructive">The amount changed, so the saved split no longer adds up and is not counted.</p>}
          {payment.amount > 0 && !ownMoney && splitsAvailable && (
            <Button type="button" variant="outline" className="h-11 w-full" onClick={onSplit}>{brokenSplit ? 'Fix the split' : 'Split this payment'}</Button>
          )}
        </div>
      )}

      {reimbursed && <p className="text-xs text-positive">Paid back through a payslip.</p>}
      {refunds.map(link => {
        const refund = paymentOf(link.inflowTransactionId);
        return refund && (
          <div key={link.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0"><b className="tabular-nums text-positive">{formatGBP(Math.abs(refund.amount))}</b> came back {formatDate(refund.date)}</span>
            <Button type="button" variant="outline" size="sm" className="h-11" disabled={busy} onClick={() => void run(() => deleteTransactionNetting(link.id))}>Undo</Button>
          </div>
        );
      })}
      {refundOf && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="min-w-0 break-words">Taken off {paymentOf(refundOf.parentTransactionId)?.name ?? 'a payment'}</span>
          <Button type="button" variant="outline" size="sm" className="h-11" disabled={busy} onClick={() => void run(() => deleteTransactionNetting(refundOf.id))}>Undo</Button>
        </div>
      )}

      {!bare && year && year.visits > 0 && (
        <>
          <ShopYearChart year={year} month={Number(payment.date.slice(5, 7)) - 1} />
          <button type="button" onClick={onShop} className={cn(LINK, 'self-start')}>Open {shop} →</button>
        </>
      )}

      {!unfiled && pattern && (rule ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="min-w-0">A rule files this shop as {rule.category}</span>
          <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => onEditRule(rule)}>Edit rule</Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 w-full whitespace-normal py-2 text-left"
          disabled={busy}
          onClick={() => void run(() => saveCategoryRule({ merchant_pattern: pattern, category: payment.category }))}
        >
          Always file this shop as {payment.category}{others > 0 && ` (${others} past ${others === 1 ? 'payment' : 'payments'})`}
        </Button>
      ))}

      {matching && (
        <RefundPicker
          payment={payment}
          busy={busy}
          onClose={() => setMatching(false)}
          onPick={inflowId => void run(async () => { if (await saveTransactionNetting(id, inflowId)) setMatching(false); })}
        />
      )}

      <div className="flex flex-wrap gap-2">
        {payment.amount > 0 && !ownMoney && transactionNettingAvailable && !matching && (
          <Button type="button" variant="outline" className="h-11" onClick={() => setMatching(true)}>Match a refund</Button>
        )}
        {ownMoney
          ? <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => void notATransfer()}>Not a transfer</Button>
          : !parts && <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => void run(() => decideTransferSingleLeg(id, 'internal'))}>Mark as transfer</Button>}
        <Button type="button" variant="outline" className="h-11 text-destructive hover:text-destructive" onClick={onDelete}>Delete</Button>
      </div>

      <EditDetails payment={payment} onChange={onChange} />
    </div>
  );
}

function RefundPicker({ payment, busy, onPick, onClose }: {
  payment: MockTransaction;
  busy: boolean;
  onPick: (inflowId: string) => void;
  onClose: () => void;
}) {
  const { mockTransactions, transactionNetting, transferExcludedIds } = useFinanceData();
  const choices = useMemo(
    () => refundChoices(payment, mockTransactions, transactionNetting, transferExcludedIds).slice(0, 8),
    [payment, mockTransactions, transactionNetting, transferExcludedIds],
  );
  return (
    <section aria-label="Match a refund" className="flex flex-col gap-2 rounded-xl bg-muted p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold">Which one came back?</h3>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={onClose} aria-label="Close"><X aria-hidden="true" /></Button>
      </div>
      {choices.length === 0 && <p className="text-xs text-muted-foreground">No money in of this size in the 60 days after.</p>}
      <ul className="flex flex-col">
        {choices.map(choice => (
          <li key={choice.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPick(choice.id)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-1 py-2 text-left text-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <span className="min-w-0"><span className="block truncate">{canonicalMerchantName(choice.merchant || choice.name)}</span><span className="block text-xs text-muted-foreground">{formatDate(choice.date)}</span></span>
              <b className="shrink-0 tabular-nums text-positive">+{formatGBP(Math.abs(choice.amount))}</b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Twelve bars, one a month, with this payment's own month named. */
function ShopYearChart({ year, month }: { year: ReturnType<typeof shopYear>; month: number }) {
  const step = axisStep(Math.max(...year.months));
  const top = step * 2;
  return (
    <figure className="m-0 flex flex-col gap-3">
      <figcaption className="text-sm font-bold">Here in {year.year}: {formatGBP(year.spent)} over {year.visits} {year.visits === 1 ? 'visit' : 'visits'}</figcaption>
      <div className="flex gap-2" role="img" aria-label={`Spent here by month: ${year.months.map((m, i) => (m > 0 ? `${MONTHS[i]} ${formatGBP(m)}` : '')).filter(Boolean).join(', ')}`}>
        <div className="relative h-24 w-10 shrink-0 text-xs tabular-nums text-muted-foreground" aria-hidden="true">
          {[0, step, top].map(tick => <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(tick / top) * 100}%` }}>{formatWholeGBP(tick)}</span>)}
        </div>
        <div className="min-w-0 flex-1" aria-hidden="true">
          <div className="relative grid h-24 grid-cols-12 items-end gap-1 border-b border-border">
            {[step, top].map(tick => <span key={tick} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(tick / top) * 100}%` }} />)}
            {year.months.map((spent, i) => (
              <span key={i} className={cn('relative rounded-t-sm', i === month ? 'bg-chart-2' : 'bg-chart-2/35')} style={{ height: `${(spent / top) * 100}%` }}>
                {i === month && spent > 0 && (
                  <b className={cn('absolute bottom-full whitespace-nowrap bg-card px-1 text-xs', i > 8 ? 'right-0' : i < 3 ? 'left-0' : 'left-1/2 -translate-x-1/2')}>{formatWholeGBP(spent)}</b>
                )}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-12 gap-1 pt-1 text-center text-xs text-muted-foreground">
            {MONTHS.map((name, i) => <span key={name} className={cn(i === month && 'font-bold text-foreground')}>{name[0]}</span>)}
          </div>
        </div>
      </div>
    </figure>
  );
}

const field = 'flex min-w-0 flex-col gap-1 text-xs text-muted-foreground';

/** Saved as each field is left, so a half-typed amount is never stored. */
function EditDetails({ payment, onChange }: { payment: MockTransaction; onChange: (change: Partial<MockTransaction>) => void }) {
  const { bankAccounts, goals } = useFinanceData();
  return (
    <details className="border-t border-border pt-2">
      <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Edit details</summary>
      <div className="flex flex-col gap-3 pt-2">
        <label className={field}>
          Name
          <Input
            key={payment.name}
            defaultValue={payment.name}
            maxLength={200}
            onBlur={e => { const name = e.target.value.trim(); if (name && name !== payment.name) onChange({ name }); }}
            className="min-h-11 text-foreground"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={field}>
            Amount £
            <Input
              key={payment.amount}
              inputMode="decimal"
              defaultValue={Math.abs(payment.amount).toFixed(2)}
              onBlur={e => {
                const pounds = Math.round(Number(e.target.value.replace(/[£,\s]/g, '')) * 100) / 100;
                if (pounds > 0 && pounds !== Math.abs(payment.amount)) onChange({ amount: payment.amount < 0 ? -pounds : pounds });
                else e.target.value = Math.abs(payment.amount).toFixed(2);
              }}
              className="min-h-11 text-foreground"
            />
          </label>
          <div className={field}>
            <span>Direction</span>
            <Button type="button" variant="outline" className="h-11" onClick={() => onChange({ amount: -payment.amount })}>{payment.amount < 0 ? 'Money in' : 'Money out'}</Button>
          </div>
        </div>
        <PlainSelect
          label="Account"
          value={payment.bankAccountId || payment.accountId || 'none'}
          onChange={next => { const accountId = next === 'none' ? undefined : next; onChange({ bankAccountId: accountId, accountId }); }}
          none="No account"
          options={bankAccounts}
        />
        <PlainSelect label="Goal" value={payment.goalId || 'none'} onChange={next => onChange({ goalId: next === 'none' ? undefined : next })} none="No goal" options={goals} />
        <label className={field}>
          Note
          <Textarea
            key={payment.notes ?? ''}
            defaultValue={payment.notes ?? ''}
            onBlur={e => { const notes = e.target.value.trim() || undefined; if (notes !== payment.notes) onChange({ notes }); }}
            className="min-h-16 text-sm text-foreground"
          />
        </label>
        <label className={field}>
          Tags, with commas between
          <Input
            key={(payment.tags ?? []).join()}
            defaultValue={(payment.tags ?? []).join(', ')}
            onBlur={e => {
              const tags = [...new Set(e.target.value.split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean))];
              if (tags.join() !== (payment.tags ?? []).join()) onChange({ tags: tags.length > 0 ? tags : undefined });
            }}
            className="min-h-11 text-foreground"
          />
        </label>
      </div>
    </details>
  );
}
