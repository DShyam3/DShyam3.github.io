import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import type { BillAsk } from '@/lib/finance/month-money';
import { epochDay, isoOfEpochDay } from '@/lib/finance/dates';
import { payslipMatchFingerprint } from '@/lib/finance/pay-received';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { useThings } from '../links/context';
import { FOCUS, ThingLink } from '../links/pieces';
import { keyOf, shopKey } from '../links/things';
import { CategorySelect, useCategoryOptions } from '../spending/CategorySelect';
import { ASK_DAYS, recentQuestions } from '../spending/review-model';
import { useAnswerTransfer, type ReviewLists } from '../spending/useReviewLists';
import { pathForTab } from '../../surfaces';
import { CARD, LINK } from '../ui';
import type { NeedsYouItem } from './needs-you';
import { canTick } from './today-model';

interface Question {
  title: string;
  detail?: string;
  body?: ReactNode;
  answers: ReactNode;
}

/** Not `disabled` while a save runs: that would drop keyboard focus. */
const Answer = ({ main, busy, onClick, children }: { main?: boolean; busy: boolean; onClick: () => void; children: string }) => (
  <Button type="button" variant={main ? 'default' : 'secondary'} aria-disabled={busy} className="flex-1 aria-disabled:opacity-50" onClick={() => { if (!busy) onClick(); }}>{children}</Button>
);

/** What wants a decision, one question at a time. An answer saves, and the next question takes its place. */
export function NeedsYou({ items, bills, review, today, incomplete }: {
  items: readonly NeedsYouItem[];
  /** Late bills, then today's. */
  bills: readonly BillAsk[];
  review: ReviewLists;
  today: string;
  incomplete: boolean;
}) {
  const { allRecurrings, saveCategoryRule, dismissSuggestion, payQuestions, mockTransactions, savePayslipReconciliation } = useFinanceData();
  const { toggleRecurringPaid, billsBusy, links } = useThings();
  const answerTransfer = useAnswerTransfer();
  const categories = useCategoryOptions();
  const [at, setAt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const title = useRef<HTMLHeadingElement>(null);

  /** The next question takes this one's place under the pointer, so a double press must not answer it too. */
  const save = (work: () => Promise<unknown> | void) => {
    if (saving) return;
    setSaving(true);
    void Promise.resolve(work()).finally(() => window.setTimeout(() => setSaving(false), 400));
    title.current?.focus({ preventScroll: true });
  };
  const busy = saving || billsBusy;
  const later = () => { setAt(n => n + 1); title.current?.focus({ preventScroll: true }); };

  const fromItem = (item: NeedsYouItem): Question => ({
    title: item.title,
    detail: item.detail,
    body: item.goalId && <ThingLink thing={keyOf('goal', item.goalId)} />,
    answers: (
      <>
        {item.dismiss && <Answer busy={busy} onClick={() => save(() => dismissSuggestion(item.dismiss!))}>Dismiss</Answer>}
        <Link to={item.to} className={cn(buttonVariants(), 'flex-1')}>{item.action}</Link>
      </>
    ),
  });
  const { transfers: { rows: transferRows }, unfiled: { shops: unfiledShops } } = review;
  const { rows, shops, older } = useMemo(
    () => recentQuestions(transferRows, unfiledShops, mockTransactions, isoOfEpochDay(epochDay(today)! - ASK_DAYS)),
    [transferRows, unfiledShops, mockTransactions, today],
  );
  const other = items.filter(item => item.severity !== 'critical' && item.key !== 'payslips_to_match' && !(item.key === 'unreviewed_transactions' && review.unfiled.shops.length > 0));
  const questions: (() => Question)[] = [
    ...items.filter(item => item.severity === 'critical').map(item => () => fromItem(item)),
    ...bills.flatMap(({ billId, date, late }) => {
      const bill = allRecurrings.find(b => b.id === billId);
      // The bank may already show today's as paid, though nobody has ticked it.
      return bill && canTick(bill, date, today) && (late || links().due(billId) === date) ? [() => ({
        title: `${bill.name} ${late ? 'looks late' : 'is due today'}`,
        body: <ThingLink thing={keyOf('bill', billId)} />,
        answers: <><Answer busy={busy} onClick={later}>Not yet</Answer><Answer main busy={busy} onClick={() => save(() => toggleRecurringPaid(billId))}>Paid</Answer></>,
      })] : [];
    }),
    ...payQuestions.map(match => () => ({
      title: 'Is this your pay?',
      detail: `The payslip's exact take-home reached the bank on ${formatDayMonth(mockTransactions.find(tx => tx.id === match.transactionId)?.date ?? today)}.`,
      body: <div className="grid gap-2"><ThingLink thing={keyOf('payslip', match.payslipId)} /><ThingLink thing={keyOf('payment', match.transactionId)} /></div>,
      answers: <><Answer busy={busy} onClick={() => save(() => dismissSuggestion(payslipMatchFingerprint(match)))}>No</Answer><Answer main busy={busy} onClick={() => save(() => savePayslipReconciliation(match.payslipId, match.transactionId))}>Yes</Answer></>,
    })),
    ...other.map(item => () => fromItem(item)),
    ...rows.map(row => () => ({
      title: 'Is this your own money moving?',
      detail: row.why && `${row.why[0]!.toUpperCase()}${row.why.slice(1)}`,
      body: <div className="grid gap-2">{[row.outId, row.inId].map(id => id && <ThingLink key={id} thing={keyOf('payment', id)} />)}</div>,
      answers: <><Answer busy={busy} onClick={() => save(() => answerTransfer(row, false))}>No</Answer><Answer main busy={busy} onClick={() => save(() => answerTransfer(row, true))}>Yes</Answer></>,
    })),
    ...shops.map(shop => () => {
      const category = picked[shop.key] ?? shop.guess ?? '';
      return {
        title: `Where does ${shop.label} belong?`,
        body: (
          <div className="grid gap-2">
            <ThingLink thing={shopKey(shop.example)} />
            <CategorySelect label={`Category for ${shop.label}`} value={category} onChange={name => setPicked(p => ({ ...p, [shop.key]: name }))} options={categories} />
          </div>
        ),
        answers: (
          <>
            <Answer busy={busy} onClick={later}>Later</Answer>
            {category && <Answer main busy={busy} onClick={() => save(() => saveCategoryRule({ merchant_pattern: shop.pattern, category, direction: shop.direction }))}>{`File ${shop.count}`}</Answer>}
          </>
        ),
      };
    }),
  ];

  const index = questions.length ? ((at % questions.length) + questions.length) % questions.length : 0;
  const question = questions[index]?.();
  const step = 'grid size-11 place-items-center rounded-full text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground';

  return (
    <section aria-label="Needs you" className={cn(CARD, 'flex min-w-0 flex-col gap-3 p-4 sm:p-6')}>
      <div className="flex items-start justify-between gap-2">
        <h2 ref={title} tabIndex={-1} className="flex min-w-0 items-center gap-2 text-base font-bold outline-none [overflow-wrap:anywhere]">
          {!question && !incomplete && <Check className="size-4 shrink-0 text-positive" aria-hidden="true" />}
          {question ? question.title : incomplete ? 'Not everything loaded' : 'All caught up'}
        </h2>
        {questions.length > 1 && (
          <div className="-my-3 -mr-3 flex shrink-0 items-center">
            <button type="button" aria-label="Previous question" onClick={() => setAt(index - 1)} className={cn(step, FOCUS)}><ChevronLeft className="size-4" aria-hidden="true" /></button>
            <span className="text-xs tabular-nums text-muted-foreground"><span aria-hidden="true">{index + 1}/{questions.length}</span><span className="sr-only">Question {index + 1} of {questions.length}</span></span>
            <button type="button" aria-label="Next question" onClick={() => setAt(index + 1)} className={cn(step, FOCUS)}><ChevronRight className="size-4" aria-hidden="true" /></button>
          </div>
        )}
      </div>
      {question?.detail && <p className="text-sm text-muted-foreground">{question.detail}</p>}
      {question?.body}
      {question && <div className="flex gap-2">{question.answers}</div>}
      {older > 0 && <Link to={pathForTab('review')} className={cn(LINK, 'self-start text-xs')}>{older.toLocaleString('en-GB')} older to sort, when you like</Link>}
      {!question && incomplete && <p className="text-sm text-muted-foreground">Some questions may be missing until everything loads.</p>}
    </section>
  );
}
