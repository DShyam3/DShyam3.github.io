/**
 * Accounts: net worth, cash against what is owed, every account under its
 * bank, then pensions, cashback, memberships and credit reports.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { useChoice } from '@/hooks/useChoice';
import { accountWorth } from '@/lib/finance/bank-groups';
import { summarizeCashback } from '@/lib/finance/cashback';
import { cardLimits, creditHealth } from '@/lib/finance/credit-health';
import { toISODate } from '@/lib/finance/dates';
import { membershipFees } from '@/lib/finance/membership-fees';
import { isPensionAccount } from '@/lib/finance/net-worth';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import BankAccountsSection from '../components/BankAccountsSection';
import { CashbackSummaryCard } from '../components/CashbackSummaryCard';
import CreditReportsSection from '../components/CreditReportsSection';
import { HistoricalNetWorthCard } from '../components/HistoricalNetWorthCard';
import MembershipsSection from '../components/MembershipsSection';
import { useFinanceData } from '../FinanceDataContext';
import { plural, pounds } from '../next/accounts/accounts-model';
import { Onward } from '../next/accounts/BankList';
import { CreditOverview } from '../next/credit/CreditOverview';
import { CARD, ROW } from '../next/ui';
import { pathForTab } from '../surfaces';
import { formatGBP, formatWholeGBP } from '../utils/calculations';

type Fold = 'memberships' | 'credit' | 'reports';
const FOLDS = /^[a-z,]+$/;

export default function AccountsSurface() {
  const { unloaded } = useFinanceData();
  const { hash, search } = useLocation();
  // A link into a folded part opens it: the reminders, the cards' limits and "log your scores".
  const asked: Fold | null = hash === '#memberships' ? 'memberships' : hash === '#your-credit' ? 'credit'
    : new URLSearchParams(search).get('log') === 'scores' ? 'reports' : null;
  const [shown, setShown] = useChoice<string>('show', FOLDS, '');
  const open = new Set([...shown.split(',').filter(Boolean), ...(asked ? [asked] : [])]);
  // Kept as open, after the part itself has scrolled to or opened what was asked. Read from the browser: the part may just have changed it.
  useEffect(() => {
    if (!asked) return;
    const had = new URLSearchParams(window.location.search).get('show')?.split(',') ?? [];
    if (!had.includes(asked)) setShown([...had, asked].join());
  }, [asked, setShown]);
  const toggle = (key: Fold) => {
    if (open.has(key)) return setShown([...open].filter(other => other !== key).join());
    setShown([...open, key].join());
    // It opens under the whole grid, which may be out of sight.
    requestAnimationFrame(() => document.getElementById(`fold-${key}`)?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 [container-type:inline-size] lg:gap-6">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 lg:gap-6 [@container(min-width:60rem)]:grid-cols-[26rem_minmax(0,1fr)] [@container(min-width:60rem)]:grid-rows-[auto_1fr]">
        {/* With no accounts to read, it would state £0 as fact. */}
        {!unloaded.includes('bank_accounts') && <HistoricalNetWorthCard />}
        <div className="min-w-0 [@container(min-width:60rem)]:col-start-2 [@container(min-width:60rem)]:row-span-2 [@container(min-width:60rem)]:row-start-1"><BankAccountsSection /></div>
        <More open={open} onToggle={toggle} />
      </div>
      {open.has('memberships') && <div id="fold-memberships"><MembershipsSection /></div>}
      {open.has('credit') && <div id="fold-credit"><CreditOverview /></div>}
      {open.has('reports') && <div id="fold-reports"><CreditReportsSection /></div>}
    </div>
  );
}

/** What goes with the accounts and has a page, a card or a part of its own: a line each. */
function More({ open, onToggle }: { open: ReadonlySet<string>; onToggle: (key: Fold) => void }) {
  const { bankAccounts, investmentHoldings, mockTransactions, transferExcludedIds, memberships, creditBureaus, creditScores, unloaded } = useFinanceData();
  const [cashbackOpen, setCashbackOpen] = useState(false);
  const pension = bankAccounts.filter(a => !a.closedOn && isPensionAccount(a)).reduce((sum, a) => sum + accountWorth(a, investmentHoldings).held, 0);
  const cashback = useMemo(
    () => summarizeCashback(mockTransactions, { accounts: bankAccounts, excludedIds: transferExcludedIds }),
    [mockTransactions, bankAccounts, transferExcludedIds],
  );

  const fees = membershipFees(memberships);
  const today = toISODate(new Date());
  // The estimate and what is wrong need no payment dates: those only age the accounts.
  const credit = creditHealth({ accounts: bankAccounts, firstPayment: new Map(), scores: creditScores, today });
  const { use, missing } = cardLimits(bankAccounts);
  const wrong = credit.signs.find(sign => sign.tone === 'bad');
  // The same test as the part itself, which draws nothing without either.
  const hasCredit = !unloaded.includes('bank_accounts') && (Boolean(use) || missing.length > 0 || credit.estimate !== null);
  const lastScore = creditBureaus.flatMap(b => creditScores[b.key].map(entry => entry.date)).sort().pop();
  const month = new Date().toLocaleDateString('en-GB', { month: 'long' });

  const inside = (name: string, note: ReactNode, figure: string | false) => (
    <>
      <span className="flex min-w-0 flex-1 flex-col"><span className="font-medium">{name}</span><span className="text-xs text-muted-foreground">{note}</span></span>
      {figure && <b className="shrink-0 tabular-nums">{figure}</b>}
    </>
  );
  const fold = (key: Fold, name: string, note: ReactNode, figure: string | false) => (
    <li>
      <button type="button" aria-expanded={open.has(key)} aria-controls={open.has(key) ? `fold-${key}` : undefined} onClick={() => onToggle(key)} className={ROW}>
        {inside(name, note, figure)}
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', open.has(key) && 'rotate-180')} />
      </button>
    </li>
  );
  return (
    <section aria-label="More" className={cn(CARD, 'min-w-0 px-4 py-1 text-sm sm:px-6')}>
      <ul className="divide-y divide-border">
        <li><Link to={pathForTab('retirement')} className={ROW}>{inside('Pensions', 'When you can take them', pension > 0 && pounds(pension))}<Onward /></Link></li>
        {cashback.count > 0 && <li><button type="button" onClick={() => setCashbackOpen(true)} className={ROW}>{inside('Cashback', `Earned since ${cashback.firstDate!.slice(0, 4)}`, cashback.total > 0 && pounds(cashback.total))}<Onward /></button></li>}
        {unloaded.includes('memberships')
          ? fold('memberships', 'Memberships', <span className="text-destructive">Did not load</span>, false)
          : fold('memberships', 'Memberships', fees.rows.length > 0 ? `${fees.rows.length} held, a year` : 'None added yet', fees.rows.length > 0 && (Number.isInteger(fees.total) ? formatWholeGBP(fees.total) : formatGBP(fees.total)))}
        {hasCredit && fold('credit', 'Your credit', wrong
          ? <span className="text-destructive">{wrong.text}</span>
          : [use && `${use.percent}% of limits used`, credit.estimate?.word, missing.length > 0 && `${plural(missing.length, 'card')} with no limit`].filter(Boolean).join(' · '),
        use ? `${pounds(use.owed)} owed` : false)}
        {fold('reports', 'Credit reports', lastScore
          ? `${lastScore.slice(0, 7) === today.slice(0, 7) ? 'Logged' : `${month} not logged, last`} ${formatDayMonth(lastScore, { withYear: lastScore.slice(0, 4) !== today.slice(0, 4) })}`
          : 'No scores yet', false)}
      </ul>
      <Sheet open={cashbackOpen} onOpenChange={setCashbackOpen}>
        <PillCardContent aria-describedby={undefined} className="sm:max-w-2xl" bodyClassName="pt-14 sm:pt-14">
          <SheetTitle className="sr-only">Cashback earned</SheetTitle>
          <CashbackSummaryCard />
        </PillCardContent>
      </Sheet>
    </section>
  );
}
