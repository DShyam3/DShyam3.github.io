import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { billTitle } from '@/lib/finance/bill-face';
import type { BillAsk } from '@/lib/finance/month-money';
import { epochDay, isoOfEpochDay } from '@/lib/finance/dates';
import { payslipMatchFingerprint } from '@/lib/finance/pay-received';
import { HOW_OFTEN } from '@/lib/finance/recurring-detection';
import { formatDayMonth } from '@/lib/format-date';
import { recall, remember } from '@/lib/remember';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { useThings } from '../links/context';
import { FOCUS, ThingLink } from '../links/pieces';
import { keyOf, shopKey, splitKey, type ThingKey } from '../links/things';
import { CategorySelect, useCategoryOptions } from '../spending/CategorySelect';
import { ASK_DAYS, choicesFor, likeOf, recentQuestions } from '../spending/review-model';
import { useAnswerTransfer, useFileShop, type ReviewLists } from '../spending/useReviewLists';
import { pathForTab } from '../../surfaces';
import { formatGBP } from '../../utils/calculations';
import { CARD, LINK, TitleLink } from '../ui';
import type { NeedsYouItem } from './needs-you';
import { canTick } from './today-model';

interface Question {
  title: string;
  /** What the title stands for: a card, or a page. */
  about?: ThingKey;
  to?: string;
  detail?: string;
  body?: ReactNode;
  answers: ReactNode;
}

/** Payments shown before the rest are asked for. */
const FEW = 3;

/** Repeats asked about at one time: a new owner can have dozens. */
const REPEATS = 3;

const ASKED = 'finance:question';
/** A key can hold a shop's name and an amount, and what is kept on the device may not. */
const mark = (key: string): string =>
  [...key].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261).toString(36);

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
  const { allRecurrings, dismissSuggestion, payQuestions, mockTransactions, savePayslipReconciliation } = useFinanceData();
  const { toggleRecurringPaid, answerRepeat, billsBusy, links, openThing } = useThings();
  const answerTransfer = useAnswerTransfer();
  const fileShop = useFileShop();
  const categories = useCategoryOptions();
  /** The question on show, by its key: the list changes as answers and payments land. `was` is what headed the list when it was last left. */
  const [at, setAt] = useState<{ key: string; index: number; was?: string }>(() => {
    const [key = '', was = ''] = recall(ASKED)?.split(' ') ?? [];
    return { key, index: 0, was };
  });
  const [allOf, setAllOf] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const title = useRef<HTMLHeadingElement>(null);

  /** The next question takes this one's place under the pointer, so a double press must not answer it too. */
  const save = (work: () => Promise<unknown> | void) => {
    if (saving) return;
    setSaving(true);
    // Once answered it goes, and the one after it takes its place.
    leaveAt(index, index + 1);
    void Promise.resolve(work()).finally(() => window.setTimeout(() => setSaving(false), 400));
    title.current?.focus({ preventScroll: true });
  };
  const busy = saving || billsBusy;
  const go = (to: number) => { const next = (to + questions.length) % questions.length; leaveAt(next, next); };
  const later = () => { go(index + 1); title.current?.focus({ preventScroll: true }); };

  const fromItem = (item: NeedsYouItem): Question => {
    const things = item.things ?? [];
    const shown = allOf === item.key ? things : things.slice(0, FEW);
    const payment = things.find(thing => splitKey(thing)?.kind === 'payment');
    return {
      title: item.title,
      // Payments are listed under it, each with its own card.
      ...(!payment && { about: things[0], to: item.to }),
      detail: item.detail,
      body: shown.length > 0 && <div className="grid max-h-80 gap-2 overflow-y-auto">{shown.map(thing => <ThingLink key={thing} thing={thing} />)}</div>,
      answers: (
        <>
          {item.dismiss && <Answer busy={busy} onClick={() => save(() => dismissSuggestion(item.dismiss!))}>Dismiss</Answer>}
          {/* The payments are what there is to check, so no page is opened for them. */}
          {item.card ? <Answer main busy={busy} onClick={() => openThing(item.card!)}>{item.action}</Answer>
            : !payment ? <Link to={item.to} className={cn(buttonVariants(), 'flex-1')}>{item.action}</Link>
            : shown.length < things.length ? <Answer main busy={busy} onClick={() => setAllOf(item.key)}>{`Show all ${things.length}`}</Answer>
            : <Answer main busy={busy} onClick={() => openThing(payment)}>{item.action}</Answer>}
        </>
      ),
    };
  };
  const { transfers: { rows: transferRows }, unfiled: { shops: unfiledShops } } = review;
  const { rows, shops, older } = useMemo(
    () => recentQuestions(transferRows, unfiledShops, mockTransactions, isoOfEpochDay(epochDay(today)! - ASK_DAYS)),
    [transferRows, unfiledShops, mockTransactions, today],
  );
  const other = items.filter(item => item.severity !== 'critical' && item.key !== 'payslips_to_match' && !(item.key === 'unreviewed_transactions' && review.unfiled.shops.length > 0));
  const questions: { key: string; ask: () => Question }[] = [
    // Pay first, by the owner's choice: above even a critical alert.
    ...payQuestions.map(match => ({ key: `pay:${match.payslipId}:${match.transactionId}`, ask: () => ({
      title: 'Is this your pay?',
      detail: `The payslip's exact take-home reached the bank on ${formatDayMonth(mockTransactions.find(tx => tx.id === match.transactionId)?.date ?? today)}.`,
      body: <div className="grid gap-2"><ThingLink thing={keyOf('payslip', match.payslipId)} /><ThingLink thing={keyOf('payment', match.transactionId)} /></div>,
      answers: <><Answer busy={busy} onClick={() => save(() => dismissSuggestion(payslipMatchFingerprint(match)))}>No</Answer><Answer main busy={busy} onClick={() => save(() => savePayslipReconciliation(match.payslipId, match.transactionId))}>Yes</Answer></>,
    }) })),
    ...items.filter(item => item.severity === 'critical').map(item => ({ key: item.key, ask: () => fromItem(item) })),
    ...bills.flatMap(({ billId, date, late }) => {
      const bill = allRecurrings.find(b => b.id === billId);
      // The bank may already show today's as paid, though nobody has ticked it.
      return bill && canTick(bill, date, today) && (late || links().due(billId) === date) ? [{ key: `bill:${billId}:${date}`, ask: () => ({
        title: `${billTitle(bill)} ${late ? 'looks late' : 'is due today'}`,
        about: keyOf('bill', billId),
        body: <ThingLink thing={keyOf('bill', billId)} />,
        answers: <><Answer busy={busy} onClick={later}>Not yet</Answer><Answer main busy={busy} onClick={() => save(() => toggleRecurringPaid(billId))}>Paid</Answer></>,
      }) }] : [];
    }),
    ...other.map(item => ({ key: item.key, ask: () => fromItem(item) })),
    ...rows.map(row => ({ key: `move:${row.key}`, ask: () => ({
      title: 'Is this your own money moving?',
      detail: row.why && `${row.why[0]!.toUpperCase()}${row.why.slice(1)}`,
      body: <div className="grid gap-2">{[row.outId, row.inId].map(id => id && <ThingLink key={id} thing={keyOf('payment', id)} />)}</div>,
      answers: <><Answer busy={busy} onClick={() => save(() => answerTransfer(row, false))}>No</Answer><Answer main busy={busy} onClick={() => save(() => answerTransfer(row, true))}>Yes</Answer></>,
    }) })),
    ...shops.map(shop => ({ key: shop.key, ask: () => {
      const category = picked[shop.key] ?? shop.guess ?? '';
      // A shop's card is about spending, so money in shows itself.
      const about = shop.direction === 'income' ? keyOf('payment', shop.ids[0]!) : shopKey(shop.example);
      return {
        title: `Where does ${shop.label} belong?`,
        about,
        body: (
          <div className="grid gap-2">
            <ThingLink thing={about} />
            <CategorySelect label={`Category for ${shop.label}`} value={category} onChange={name => setPicked(p => ({ ...p, [shop.key]: name }))} options={choicesFor(shop, categories)} like={likeOf(shop)} />
          </div>
        ),
        answers: (
          <>
            <Answer busy={busy} onClick={later}>Later</Answer>
            {category && <Answer main busy={busy} onClick={() => save(() => fileShop(shop, category))}>{`File ${shop.count}`}</Answer>}
          </>
        ),
      };
    } })),
    // Last, as the calendar shows them either way: a yes is what lets the budget and safe to spend count them.
    ...links().repeats().filter(repeat => !repeat.comesBack && !repeat.cardId).slice(0, REPEATS).map(({ bill, candidate, paymentId }) => ({ key: bill.id, ask: () => ({
      title: `Is ${billTitle(bill)} a ${HOW_OFTEN[bill.frequency]} bill?`,
      detail: `${formatGBP(bill.amount)}, ${candidate.payments.length} times so far.`,
      body: <ThingLink thing={keyOf('payment', paymentId)} />,
      answers: <><Answer busy={busy} onClick={() => save(() => answerRepeat(candidate, false))}>No</Answer><Answer main busy={busy} onClick={() => save(() => answerRepeat(candidate, true))}>Yes</Answer></>,
    }) })),
  ];

  const marks = questions.map(({ key }) => mark(key));
  const kept = marks.indexOf(at.key);
  // Pay that came while the page was away is asked about first, wherever it was left.
  const newPay = at.was !== undefined && at.was !== marks[0] && questions[0]?.key.startsWith('pay:');
  const index = newPay ? 0 : kept >= 0 ? kept : Math.min(at.index, Math.max(0, questions.length - 1));
  const leaveAt = (here: number, back: number) => {
    setAt({ key: marks[here] ?? '', index: here });
    remember(ASKED, `${marks[back] ?? ''} ${marks[0] ?? ''}`);
  };
  const question = questions[index]?.ask();
  const step = 'grid size-11 place-items-center rounded-full text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground';

  return (
    <section aria-label="Needs you" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex items-start justify-between gap-2">
        <h2 ref={title} tabIndex={-1} className="flex min-w-0 items-center gap-2 text-base font-bold outline-none [overflow-wrap:anywhere]">
          {!question && !incomplete && <Check className="size-4 shrink-0 text-positive" aria-hidden="true" />}
          {question ? (
            <TitleLink {...(question.about && links().brief(question.about) ? { onOpen: () => openThing(question.about!) } : { to: question.to })}>{question.title}</TitleLink>
          ) : incomplete ? 'Not everything loaded' : 'All caught up'}
        </h2>
        {questions.length > 1 && (
          <div className="-my-3 -mr-3 flex shrink-0 items-center">
            <button type="button" aria-label="Previous question" onClick={() => go(index - 1)} className={cn(step, FOCUS)}><ChevronLeft className="size-4" aria-hidden="true" /></button>
            <span className="text-xs tabular-nums text-muted-foreground"><span aria-hidden="true">{index + 1}/{questions.length}</span><span className="sr-only">Question {index + 1} of {questions.length}</span></span>
            <button type="button" aria-label="Next question" onClick={() => go(index + 1)} className={cn(step, FOCUS)}><ChevronRight className="size-4" aria-hidden="true" /></button>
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
