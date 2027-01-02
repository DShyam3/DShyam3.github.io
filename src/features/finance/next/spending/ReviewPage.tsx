import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { calculateRuleImpact, canonicalMerchantName, type CategoryRule } from '@/lib/finance';
import { refundFingerprint } from '@/lib/finance/tx-fixes';
import { formatDate, formatDayMonth, formatShortDate } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { CategoryRulesDialog } from '../../components/CategoryRulesDialog';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { EmployerOrgsContext, payerLogo } from '../../employer-logo';
import { bundledMerchantLogo } from '../../merchant-logo-assets';
import { addOwnLogo, MERCHANT_LOGOS_QUERY_KEY, ownLogoKeys, removeOwnLogo, useMerchantLogoIndex, useMerchantLogos } from '../../useMerchantLogos';
import { useReviewShortcuts } from '../../useReviewShortcuts';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { PRESS, ThingName } from '../links/pieces';
import { keyOf, shopKey } from '../links/things';
import { PageHead } from '../PageHead';
import { CARD, LINK, Seg } from '../ui';
import { SEG_BAR } from '@/components/shared/segments';
import { OWN_MONEY } from './categories';
import { CategorySelect, useCategoryOptions } from './CategorySelect';
import { choicesFor, likeOf, logoPrompt, rulesByUse, shopOfKey, shopsWithoutLogo, type ShopWithoutLogo, type UnfiledShop } from './review-model';
import { useAnswerTransfer, useFileShop, type ReviewLists } from './useReviewLists';

const VIEWS = ['all', 'category', 'transfers', 'fixes', 'logos', 'rules'] as const;
type View = (typeof VIEWS)[number];

const PAGE = 20;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** What the rest of the page offers: one thing at a time, so two answers never race. */
interface Answering {
  busy: boolean;
  run: (task: () => Promise<unknown>) => void;
}

export default function ReviewPage({ lists }: { lists: ReviewLists }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get('show') as View | null;
  const view: View = asked && VIEWS.includes(asked) ? asked : 'all';
  const setView = (next: View) => setParams(next === 'all' ? {} : { show: next }, { replace: true });
  const [busy, setBusy] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const pressed = useRef<{ list: Element | null; index: number; section: Element | null } | null>(null);
  const answering: Answering = {
    busy,
    run: task => {
      if (busy) return;
      const row = document.activeElement?.closest('li') ?? null;
      pressed.current = page.current?.contains(document.activeElement)
        ? { list: row?.parentElement ?? null, index: row ? [...row.parentElement!.children].indexOf(row) : 0, section: row?.closest('section') ?? null }
        : null;
      setBusy(true);
      void task().finally(() => setBusy(false));
    },
  };
  // An answered row goes and takes the focus with it: move to the row now in its place.
  useEffect(() => {
    const was = pressed.current;
    if (busy || !was) return;
    pressed.current = null;
    if (document.activeElement !== document.body) return;
    const rows = was.list?.isConnected ? was.list.children : [];
    const next = rows[Math.min(was.index, rows.length - 1)] ?? (was.section?.isConnected ? was.section.querySelector('h2') : null) ?? page.current?.querySelector('button');
    if (!(next instanceof HTMLElement)) return;
    // Rows and headings take focus only here, so a click on one never catches the keys.
    if (next.tabIndex < 0) next.tabIndex = -1;
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
  }, [busy]);
  const { unfiled, transfers, fixes, total } = lists;
  const noLogo = useShopsWithoutLogo();
  const labels: Record<View, string> = {
    all: `All ${total}`,
    category: `No category ${unfiled.payments}`,
    transfers: `Transfers ${transfers.rows.length}`,
    fixes: `Refunds and fixes ${fixes}`,
    logos: noLogo ? `No logo ${noLogo.length}` : 'No logo',
    rules: 'Rules',
  };
  const all = view === 'all';

  return (
    <div ref={page} className="flex flex-col gap-4 lg:gap-6 [container-type:inline-size]">
      <PageHead subtitle={total === 0 ? 'Nothing to check' : `${plural(total, 'thing')} to check`} />
      <div className="scrollbar-hide -mx-3 -my-3 overflow-x-auto px-3 py-3">
        <div role="group" aria-label="Show" className={cn(SEG_BAR, 'w-max')}>
          {VIEWS.map(key => <Seg key={key} on={view === key} onClick={() => setView(key)}><span className="whitespace-nowrap">{labels[key]}</span></Seg>)}
        </div>
      </div>

      {(view === 'category' || (all && unfiled.payments > 0)) && <NoCategory key={view} lists={lists} answering={answering} short={all} onMore={() => setView('category')} />}
      {(all || view === 'transfers') && <Transfers key={`t-${view}`} lists={lists} answering={answering} short={all} onMore={() => setView('transfers')} />}
      {(view === 'logos' || (all && noLogo && noLogo.length > 0)) && <Logos key={`l-${view}`} shops={noLogo} answering={answering} short={all} onMore={() => setView('logos')} />}
      <div className={cn('grid grid-cols-1 items-start gap-4 lg:gap-6', all && '[@container(min-width:58rem)]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}>
        {(all || view === 'fixes') && <Fixes key={`f-${view}`} lists={lists} answering={answering} short={all} onMore={() => setView('fixes')} />}
        {(all || view === 'rules') && <Rules short={all} onMore={() => setView('rules')} />}
      </div>
    </div>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2 className={cn('rounded text-base font-bold', RING)}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const Aside = ({ onClick, children, expanded }: { onClick: () => void; children: ReactNode; expanded?: boolean }) => (
  <button type="button" onClick={onClick} aria-expanded={expanded} className={LINK}>{children}</button>
);
const Quiet = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;
/** Column names, drawn only where the columns are. */
const HEAD = 'hidden border-b border-border pb-2 text-xs text-muted-foreground';
const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const ROW = cn('grid items-center gap-x-4 gap-y-2 border-b border-border py-3 text-sm last:border-b-0', RING);

/* ---- No category ---- */

const SHOP_COLUMNS = '[@container(min-width:48rem)]:grid-cols-[minmax(0,2fr)_5rem_7rem_minmax(12rem,1.2fr)_6rem]';

function NoCategory({ lists, answering, short, onMore }: { lists: ReviewLists; answering: Answering; short: boolean; onMore: () => void }) {
  const { mockTransactions } = useFinanceData();
  const fileShop = useFileShop();
  const { shops, payments, loose } = lists.unfiled;
  const categories = useCategoryOptions();
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [focused, setFocused] = useState<string | null>(null);
  const [limit, setLimit] = useState(short ? 4 : PAGE);
  const shown = useMemo(() => shops.slice(0, limit), [shops, limit]);
  const keys = useMemo(() => shown.map(shop => shop.key), [shown]);
  // A rule files every payment it matches that nobody filed by hand, in whatever category it now sits.
  const files = useMemo(
    () => new Map(shown.map(shop => [shop.key, calculateRuleImpact(mockTransactions, { merchant_pattern: shop.pattern, category: '', direction: shop.direction }).unmodifiedCount])),
    [shown, mockTransactions],
  );
  const choiceOf = (shop: UnfiledShop) => choices[shop.key] ?? shop.guess ?? '';
  const file = (shop: UnfiledShop) => {
    const category = choiceOf(shop);
    if (category) answering.run(() => fileShop(shop, category));
  };
  useReviewShortcuts({
    orderedIds: keys,
    focusedId: focused,
    setFocusedId: setFocused,
    clearSelection: () => setFocused(null),
    open: key => { const shop = shown.find(s => s.key === key); if (shop) file(shop); },
  });

  const guessed = shops.filter(shop => shop.guess).length;
  return (
    <Section
      title={payments === 0 ? 'No category' : `No category · ${plural(payments, 'payment')}, ${plural(shops.length, 'shop')}`}
      aside={short && shops.length > limit && <Aside onClick={onMore}>{plural(shops.length - limit, 'more shop', 'more shops')}</Aside>}
    >
      {payments === 0 && <Quiet>Every payment has a category.</Quiet>}
      {shown.length > 0 && (
        <div>
          <div aria-hidden="true" className={cn(HEAD, 'gap-x-4 [@container(min-width:48rem)]:grid', SHOP_COLUMNS)}>
            <span>Shop</span><span className="text-right">Payments</span><span className="text-right">Total</span><span>File as</span><span />
          </div>
          <ul>
            {shown.map(shop => {
              const choice = choiceOf(shop);
              const inAll = choice === OWN_MONEY ? shop.count : files.get(shop.key) ?? shop.count;
              return (
                <li key={shop.key} className={cn(ROW, 'grid-cols-[minmax(0,1fr)_auto]', SHOP_COLUMNS, shop.key === focused && 'bg-primary/5')}>
                  <div className="flex min-w-0 items-center gap-3">
                    <MerchantAvatar merchant={shop.example} fallbackName={shop.label} />
                    <div className="min-w-0">
                      <div className="truncate font-bold"><ThingName thing={shop.direction === 'income' ? keyOf('payment', shop.ids[0]!) : shopKey(shop.example)}>{shop.label}</ThingName>{shop.direction === 'income' && <span className="font-normal text-positive"> · money in</span>}</div>
                      <div className="truncate text-xs text-muted-foreground"><span className="[@container(min-width:48rem)]:hidden">{plural(shop.count, 'payment')} · </span>{shop.example}</div>
                    </div>
                  </div>
                  <span className="hidden text-right tabular-nums [@container(min-width:48rem)]:block">{shop.count}</span>
                  <span className="text-right tabular-nums">{formatGBP(shop.total)}</span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <CategorySelect label={`Category for ${shop.label}`} value={choice} onChange={category => setChoices(c => ({ ...c, [shop.key]: category }))} options={choicesFor(shop, categories)} like={likeOf(shop)} />
                    {(inAll > shop.count || (choice && choice === shop.guess && !choices[shop.key])) && (
                      <span className="text-xs text-muted-foreground">
                        {[choice && !choices[shop.key] && 'Guessed', inAll > shop.count && `files ${inAll} in all`].filter(Boolean).join(', ')}
                      </span>
                    )}
                  </div>
                  <Button type="button" variant={choice ? 'default' : 'outline'} className="h-11 justify-self-end" disabled={!choice || answering.busy} onClick={() => file(shop)} aria-label={`File ${plural(shop.count, 'payment')} from ${shop.label}${choice && ` as ${choice === OWN_MONEY ? 'your own money' : choice}`}`}>File {shop.count}</Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {!short && limit < shops.length && <Button type="button" variant="outline" className="h-11 self-start" onClick={() => setLimit(limit + PAGE)}>Show more shops</Button>}
      {loose > 0 && (
        <p className="text-sm">
          {plural(loose, 'payment has', 'payments have')} no clear shop name.{' '}
          <Link to={`${pathForTab('transactions')}?kind=no-category`} className={LINK}>See them in Spending →</Link>
        </p>
      )}
      {shops.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Filing a shop also sets a rule, so its next payment files itself.{guessed > 0 && ` ${plural(guessed, 'shop has', 'shops have')} a guess to accept.`}
          <span className="hidden [@container(min-width:48rem)]:inline"> J and K move, Enter files.</span>
        </p>
      )}
    </Section>
  );
}

/* ---- Possible transfers ---- */

const TRANSFER_COLUMNS = '[@container(min-width:48rem)]:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_7rem_minmax(0,1fr)_13rem]';

function Transfers({ lists, answering, short, onMore }: { lists: ReviewLists; answering: Answering; short: boolean; onMore: () => void }) {
  const {
    mockTransactions, bankAccounts, dismissTransferPair, decideTransferSingleLeg,
    transferLinks, autoTransferLinks, autoInternalSingleLegs, transferSingleLegs, transferDismissals,
    deleteTransferLink, undoTransferSingleLeg, restoreTransferPair,
  } = useFinanceData();
  const answer = useAnswerTransfer();
  const { openThing } = useThings();
  const { rows, cycles } = lists.transfers;
  const [limit, setLimit] = useState(short ? 4 : PAGE);
  const [checking, setChecking] = useState(false);
  const byId = useMemo(() => new Map(mockTransactions.map(tx => [tx.id, tx])), [mockTransactions]);
  const accounts = useMemo(() => new Map(bankAccounts.map(account => [account.id, account.name])), [bankAccounts]);
  const nameOf = (id: string) => byId.get(id)?.name ?? 'A payment no longer here';
  const accountOf = (id: string) => { const tx = byId.get(id); return accounts.get(tx?.bankAccountId || tx?.accountId || '') ?? 'No account'; };

  // Only ever built for the owner looking at it: a busy ledger has hundreds.
  const answered: UndoRow[] = !checking ? [] : [
    ...transferLinks.map(link => ({ key: link.id, ids: [link.outflowTransactionId, link.inflowTransactionId], verdict: 'You confirmed', undo: () => deleteTransferLink(link.id) })),
    ...transferSingleLegs.map(leg => ({ key: leg.id, ids: [leg.transactionId], verdict: leg.verdict === 'internal' ? 'Your own money' : 'Not a transfer', undo: () => undoTransferSingleLeg(leg.id) })),
    ...transferDismissals.map(pair => ({ key: pair.id, ids: [pair.outflowTransactionId, pair.inflowTransactionId], verdict: 'Not a transfer', undo: () => restoreTransferPair(pair.id) })),
    ...autoTransferLinks.map(pair => ({ key: `${pair.outflowId}_${pair.inflowId}`, ids: [pair.outflowId, pair.inflowId], verdict: 'Linked for you', undo: () => dismissTransferPair(pair.outflowId, pair.inflowId) })),
    ...autoInternalSingleLegs.map(leg => ({ key: leg.transactionId, ids: [leg.transactionId], verdict: 'Linked for you', undo: () => decideTransferSingleLeg(leg.transactionId, 'external') })),
  ].map(row => {
    const first = byId.get(row.ids[0]!);
    return { ...row, title: row.ids.map(nameOf).join(' → '), amount: Math.abs(first?.amount ?? 0), detail: [row.verdict, row.ids.map(accountOf).join(' → '), formatDate(first?.date)].filter(Boolean).join(' · ') };
  });
  const linkedForYou = autoTransferLinks.length + autoInternalSingleLegs.length;
  const byOwner = transferLinks.length + transferSingleLegs.length + transferDismissals.length;

  const side = (id: string | undefined, className: string) => (
    <div className={cn('min-w-0', className)}>
      {!id || !byId.has(id) ? <div className="truncate">{id ? nameOf(id) : 'Not an account here'}</div> : (
        <button type="button" onClick={() => openThing(keyOf('payment', id))} className={cn('-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-lg px-2', PRESS)}>
          <span className="block truncate font-bold">{accountOf(id)}</span>
          <span className="block truncate text-xs text-muted-foreground">{formatShortDate(byId.get(id)?.date, { withWeekday: true })} · {nameOf(id)}</span>
        </button>
      )}
    </div>
  );

  return (
    <Section
      title={rows.length === 0 ? 'Possible transfers' : `Possible transfers · ${rows.length}`}
      aside={short && rows.length > limit && <Aside onClick={onMore}>{rows.length - limit} more</Aside>}
    >
      {lists.transfersFailed ? <Quiet>Transfers did not load, so none are asked about.</Quiet> : rows.length === 0 && <Quiet>None waiting.</Quiet>}
      {rows.length > 0 && (
        <div>
          <div aria-hidden="true" className={cn(HEAD, 'gap-x-4 [@container(min-width:48rem)]:grid', TRANSFER_COLUMNS)}>
            <span>Out</span><span>In</span><span className="text-right">Amount</span><span>Why</span><span />
          </div>
          <ul>
            {rows.slice(0, limit).map(row => (
              <li key={row.key} className={cn(ROW, 'grid-cols-[minmax(0,1fr)_auto]', TRANSFER_COLUMNS)}>
                {side(row.outId, 'order-1 [@container(min-width:48rem)]:order-none')}
                {side(row.inId, 'order-3 col-span-2 [@container(min-width:48rem)]:order-none [@container(min-width:48rem)]:col-span-1')}
                <span className="order-2 text-right font-bold tabular-nums [@container(min-width:48rem)]:order-none">{formatGBP(row.amount)}</span>
                <span className="order-4 col-span-2 text-xs text-muted-foreground [@container(min-width:48rem)]:order-none [@container(min-width:48rem)]:col-span-1">{row.why}</span>
                <span className="order-5 col-span-2 flex justify-end gap-2 [@container(min-width:48rem)]:order-none [@container(min-width:48rem)]:col-span-1">
                  <Button type="button" variant="outline" className="h-11" disabled={answering.busy} onClick={() => answering.run(() => answer(row, false))}>Not one</Button>
                  <Button type="button" className="h-11" disabled={answering.busy} onClick={() => answering.run(() => answer(row, true))}>Confirm</Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!short && limit < rows.length && <Button type="button" variant="outline" className="h-11 self-start" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
      {!short && cycles.map((cycle, i) => (
        <p key={i} className="text-xs text-muted-foreground">Went in a circle: {cycle.accountPath.map(id => accounts.get(id) ?? 'No account').join(' → ')}, {formatGBP(cycle.totalMoved)} moved.</p>
      ))}
      {linkedForYou + byOwner > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{linkedForYou > 0 && `${plural(linkedForYou, 'clear one was', 'clear ones were')} linked for you.`}{byOwner > 0 && ` You answered ${byOwner}.`}</span>
          <Aside expanded={checking} onClick={() => setChecking(open => !open)}>{checking ? 'Hide them' : 'Check or undo them'}</Aside>
        </div>
      )}
      {checking && <UndoList rows={answered} answering={answering} />}
    </Section>
  );
}

interface UndoRow {
  key: string;
  title: string;
  detail: string;
  amount?: number;
  undo: () => Promise<unknown>;
  action?: string;
  /** A shop whose logo stands beside the row. */
  mark?: string;
}

function UndoList({ rows, answering }: { rows: readonly UndoRow[]; answering: Answering }) {
  const [limit, setLimit] = useState(PAGE);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-muted px-4 py-2">
      <ul className="divide-y divide-border">
        {rows.slice(0, limit).map(row => (
          <li key={row.key} className={cn('flex items-center gap-3 py-2 text-sm', RING)}>
            {row.mark && <MerchantAvatar merchant={row.mark} />}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{row.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{row.detail}</span>
            </span>
            {row.amount !== undefined && <span className="shrink-0 tabular-nums">{formatGBP(row.amount)}</span>}
            <Button type="button" variant="outline" className="h-11 shrink-0 bg-card" disabled={answering.busy} onClick={() => answering.run(row.undo)} aria-label={`${row.action ?? 'Undo'}: ${row.title}`}>{row.action ?? 'Undo'}</Button>
          </li>
        ))}
      </ul>
      {limit < rows.length && <Button type="button" variant="outline" className="h-11 self-start bg-card" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </div>
  );
}

/* ---- Refunds and fixes ---- */

function Fixes({ lists, answering, short, onMore }: { lists: ReviewLists; answering: Answering; short: boolean; onMore: () => void }) {
  const {
    mockTransactions, applyTransactionFix, applyAllTransactionFixes, dismissSuggestion, dismissSuggestions, restoreSuggestion,
    transactionNetting, deleteTransactionNetting, hiddenSuggestionsFailed,
  } = useFinanceData();
  const { refunds, wrong, dismissedRefunds, fixes } = lists;
  const [limit, setLimit] = useState(short ? 5 : PAGE);
  const [checking, setChecking] = useState(false);
  const { busy, run } = answering;
  // The shop's page is found by the bank's text, not by the name made from it.
  const bankTextOf = (id: string) => { const tx = mockTransactions.find(t => t.id === id); return tx?.merchant || tx?.name; };

  const rows = [
    ...refunds.map(fix => ({
      key: fix.fingerprint,
      thing: keyOf('payment', fix.inflowTransactionId),
      title: `${fix.merchantName} sent ${formatGBP(fix.refundAmount)} back`,
      detail: `Matches ${formatGBP(fix.parentAmount)} on ${formatDayMonth(fix.parentDate, { withYear: true })}`,
      amount: fix.refundAmount,
      no: 'Not it',
      yes: 'Match',
      onNo: () => dismissSuggestion(fix.fingerprint),
      onYes: () => applyTransactionFix(fix),
    })),
    ...wrong.map(group => ({
      key: group.key,
      thing: shopKey(bankTextOf(group.fixes[0]!.transactionId) ?? group.shop),
      title: `${group.shop} filed as ${group.from}, usually ${group.to}`,
      detail: `${plural(group.fixes.length, 'payment')}: ${group.fixes.slice(0, 4).map(fix => formatDayMonth(fix.date, { withYear: true })).join(', ')}${group.fixes.length > 4 ? ` and ${group.fixes.length - 4} more` : ''}`,
      amount: group.total,
      no: 'Leave',
      yes: `Fix ${group.fixes.length}`,
      onNo: () => dismissSuggestions(group.fixes.map(fix => fix.fingerprint)),
      onYes: () => applyAllTransactionFixes(group.fixes),
    })),
  ];
  const past = transactionNetting.length + dismissedRefunds.length;
  const nameOf = (id: string) => { const tx = mockTransactions.find(t => t.id === id); return tx ? canonicalMerchantName(tx.merchant || tx.name) : 'A payment no longer here'; };
  const answered: UndoRow[] = !checking ? [] : [
    ...transactionNetting.map(link => {
      const refund = mockTransactions.find(tx => tx.id === link.inflowTransactionId);
      return {
        key: link.id, title: nameOf(link.parentTransactionId), amount: Math.abs(refund?.amount ?? 0),
        detail: `${link.kind === 'refund' ? 'Refund' : 'Paid back'} from ${nameOf(link.inflowTransactionId)} · ${formatDate(refund?.date)}`,
        undo: () => deleteTransactionNetting(link.id),
      };
    }),
    ...dismissedRefunds.map(refund => ({
      key: refundFingerprint(refund), title: canonicalMerchantName(refund.merchantName), amount: refund.refundAmount,
      detail: `You said not a refund of ${formatGBP(refund.parentAmount)}`, action: 'Ask again',
      undo: () => restoreSuggestion(refundFingerprint(refund)),
    })),
  ];

  return (
    <Section
      title={fixes === 0 ? 'Refunds and fixes' : `Refunds and fixes · ${fixes}`}
      aside={short && rows.length > limit && <Aside onClick={onMore}>{rows.length - limit} more</Aside>}
    >
      {hiddenSuggestionsFailed ? <Quiet>Your past answers did not load, so nothing is suggested.</Quiet> : rows.length === 0 && <Quiet>Nothing to fix.</Quiet>}
      {rows.length > 0 && (
        <ul>
          {rows.slice(0, limit).map(row => (
            <li key={row.key} className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-3 text-sm last:border-b-0', RING)}>
              <div className="min-w-0 grow basis-52">
                <div className="break-words font-bold"><ThingName thing={row.thing}>{row.title}</ThingName></div>
                <div className="text-xs text-muted-foreground">{row.detail}</div>
              </div>
              <span className="tabular-nums">{formatGBP(row.amount)}</span>
              <span className="ml-auto flex gap-2">
                <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => run(row.onNo)}>{row.no}</Button>
                <Button type="button" className="h-11" disabled={busy} onClick={() => run(row.onYes)}>{row.yes}</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!short && limit < rows.length && <Button type="button" variant="outline" className="h-11 self-start" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
      {past > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{[transactionNetting.length > 0 && `${transactionNetting.length} matched`, dismissedRefunds.length > 0 && `${dismissedRefunds.length} dismissed`].filter(Boolean).join(', ')}.</span>
          <Aside expanded={checking} onClick={() => setChecking(open => !open)}>{checking ? 'Hide them' : 'Check or undo them'}</Aside>
        </div>
      )}
      {checking && <UndoList rows={answered} answering={answering} />}
    </Section>
  );
}

/* ---- No logo ---- */

/** Null until the logos have loaded: before then every brand would be asked about. */
function useShopsWithoutLogo(): ShopWithoutLogo[] | null {
  const { mockTransactions, transferExcludedIds } = useFinanceData();
  const { data: logos } = useMerchantLogoIndex();
  const orgs = useContext(EmployerOrgsContext);
  return useMemo(
    () => !logos ? null : shopsWithoutLogo(mockTransactions, transferExcludedIds, (mark, key) =>
      logos.has(key) || (mark.kind === 'brand' ? Boolean(bundledMerchantLogo(mark.slug)) : mark.kind === 'initials' && Boolean(payerLogo(mark.label, orgs)))),
    [mockTransactions, transferExcludedIds, logos, orgs],
  );
}

function Logos({ shops: found, answering, short, onMore }: { shops: readonly ShopWithoutLogo[] | null; answering: Answering; short: boolean; onMore: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const shops = found ?? [];
  const own = ownLogoKeys(useMerchantLogos());
  const [limit, setLimit] = useState(short ? 5 : PAGE);
  // Ticked by the owner, never for them: a bank row can be a person, and only the owner knows which.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [checking, setChecking] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const picking = useRef<ShopWithoutLogo | null>(null);
  const shown = shops.slice(0, limit);
  const asked = shown.filter(shop => ticked.has(shop.key));
  const change = async (task: () => Promise<void>, done: string) => {
    try {
      await task();
      await queryClient.invalidateQueries({ queryKey: MERCHANT_LOGOS_QUERY_KEY });
      toast({ title: done });
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : 'That did not work. Try again.', variant: 'destructive' });
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(logoPrompt(asked));
      toast({ title: 'Prompt copied' });
    } catch {
      toast({ title: 'Could not copy. Select the text and copy it.', variant: 'destructive' });
    }
  };
  return (
    <Section
      title={shops.length === 0 ? 'No logo' : `No logo · ${plural(shops.length, 'shop')}`}
      aside={short && shops.length > limit && <Aside onClick={onMore}>{shops.length - limit} more</Aside>}
    >
      {!found ? <Quiet>The logos have not loaded, so none are asked about.</Quiet> : shops.length === 0 ? <Quiet>Every shop has a logo.</Quiet> : (
        <>
          <Quiet>No logo was found for these. Add one yourself, or tick some and ask an agent to find them. One picture covers every payment to that shop.</Quiet>

          <input
            ref={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/heic" aria-label="Logo picture" className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              const shop = picking.current;
              e.target.value = '';
              if (file && shop) answering.run(() => change(() => addOwnLogo(shop.key, file), `Logo added for ${shop.label}`));
            }}
          />
          <ul>
            {shown.map(shop => (
              <li key={shop.key} className={cn(ROW, 'grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-3')}>
                <label className="flex min-h-11 items-center pr-1">
                  <Checkbox aria-label={`Ask an agent about ${shop.label}`} checked={ticked.has(shop.key)} onCheckedChange={() => setTicked(now => { const next = new Set(now); if (!next.delete(shop.key)) next.add(shop.key); return next; })} />
                </label>
                <MerchantAvatar merchant={shop.label} />
                <div className="min-w-0">
                  <div className="break-words font-bold">{shop.label}</div>
                  <div className="text-xs text-muted-foreground">{plural(shop.count, 'payment')}</div>
                </div>
                <Button type="button" variant="outline" className="h-11" disabled={answering.busy} aria-label={`Add a logo for ${shop.label}`} onClick={() => { picking.current = shop; picker.current?.click(); }}>Add logo</Button>
              </li>
            ))}
          </ul>
          {!short && limit < shops.length && <Button type="button" variant="outline" className="h-11 self-start" onClick={() => setLimit(limit + PAGE)}>Show more shops</Button>}
          {asked.length > 0 && (
            <section aria-label="Ask an agent" className="flex flex-col gap-4 rounded-xl bg-muted p-4">
              <h3 className="text-sm font-bold">Ask an agent about {plural(asked.length, 'shop')}</h3>
              <p className="text-sm">Paste this into any agent, then add the pictures it finds above. Whoever runs the agent will see these names, so leave people unticked.</p>
              <Textarea readOnly aria-label="Prompt for an agent" value={logoPrompt(asked)} rows={10} className="bg-card text-base sm:text-sm" />
              <Button type="button" className="h-11 self-start" onClick={() => void copy()}>Copy prompt</Button>
            </section>
          )}
        </>
      )}
      {!short && own.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>You added {plural(own.length, 'logo')}.</span>
          <Aside expanded={checking} onClick={() => setChecking(open => !open)}>{checking ? 'Hide them' : 'Check or remove them'}</Aside>
        </div>
      )}
      {!short && checking && (
        <UndoList
          answering={answering}
          rows={own.map(key => ({ key, title: shopOfKey(key), detail: 'Added by you', mark: shopOfKey(key), action: 'Remove', undo: () => change(() => removeOwnLogo(key), `Logo removed for ${shopOfKey(key)}`) }))}
        />
      )}
    </Section>
  );
}

/* ---- Rules ---- */

function Rules({ short, onMore }: { short: boolean; onMore: () => void }) {
  const { mockTransactions, categoryRules, saveCategoryRule, deleteCategoryRule } = useFinanceData();
  const categories = useCategoryOptions();
  const rules = useMemo(() => rulesByUse(mockTransactions, categoryRules), [mockTransactions, categoryRules]);
  const [editing, setEditing] = useState<CategoryRule | 'new' | null>(null);
  const shown = short ? rules.slice(0, 5) : rules;
  return (
    <Section
      title={rules.length === 0 ? 'Your rules' : `Your rules · ${rules.length}`}
      aside={short && rules.length > 0
        ? <Aside onClick={onMore}>All rules</Aside>
        : <Button type="button" variant="outline" className="h-11" onClick={() => setEditing('new')}>Add a rule</Button>}
    >
      {rules.length === 0 ? <Quiet>None yet. Filing a shop above sets one.</Quiet> : (
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 font-normal">When it says</th>
              <th scope="col" className="py-2 font-normal">File as</th>
              <th scope="col" className="w-16 py-2 text-right font-normal">Used</th>
              {!short && <th scope="col" className="w-20 py-2"><span className="sr-only">Change</span></th>}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ rule, used }) => (
              <tr key={rule.id} className="border-b border-border last:border-b-0">
                <td className="break-words py-3 pr-3 font-bold">{rule.merchant_pattern}</td>
                <td className="break-words py-3 pr-3">{rule.category}</td>
                <td className="py-3 text-right tabular-nums">{used}</td>
                {!short && (
                  <td className="py-1 text-right">
                    <Button type="button" variant="ghost" className="h-11 px-3" onClick={() => setEditing(rule)} aria-label={`Edit the rule for ${rule.merchant_pattern}`}>Edit</Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <CategoryRulesDialog
        open={editing !== null}
        onOpenChange={open => { if (!open) setEditing(null); }}
        rules={categoryRules}
        onSaveRule={saveCategoryRule}
        onDeleteRule={deleteCategoryRule}
        transactions={mockTransactions}
        allCategoryOptions={categories.map(option => ({ id: option.name, ...option }))}
        initialRule={editing === 'new' ? null : editing}
      />
    </Section>
  );
}
