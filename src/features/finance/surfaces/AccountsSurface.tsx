/**
 * Accounts: net worth, cash against what is owed, every account under its
 * bank, then pensions, cashback, memberships and credit reports.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
import { CARD, LineFace, OpenRow, ROW } from '../next/ui';
import { pathForTab } from '../surfaces';
import { formatGBP, formatWholeGBP } from '../utils/calculations';

type Fold = 'memberships' | 'credit' | 'reports';
/** Each part's name on its line: where a link to it lands. */
const ANCHOR: Record<Fold, string> = { memberships: 'memberships', credit: 'your-credit', reports: 'credit-reports' };
const FOLDS = /^[a-z,]+$/;

export default function AccountsSurface() {
  const { unloaded } = useFinanceData();
  const { hash, search } = useLocation();
  // A link into a folded part opens it: the reminders, the cards' limits and "log your scores".
  const asked: Fold | null = hash === '#memberships' ? 'memberships' : hash === '#your-credit' ? 'credit'
    : new URLSearchParams(search).get('log') === 'scores' ? 'reports' : null;
  const [shown, setShown] = useChoice<string>('show', FOLDS, '');
  const open = new Set([...shown.split(',').filter(Boolean), ...(asked ? [asked] : [])]);
  const navigate = useNavigate();
  // Its line is scrolled to and given the focus, then it is kept as open and the link's own words leave the address.
  useEffect(() => {
    if (!asked) return;
    const line = document.getElementById(ANCHOR[asked])?.closest('button');
    line?.closest('li')?.scrollIntoView({ block: 'start' });
    line?.focus({ preventScroll: true });
    // Read from the browser: the part itself may just have changed the address.
    const params = new URLSearchParams(window.location.search);
    params.set('show', [...new Set([...(params.get('show')?.split(',') ?? []), asked])].join());
    params.delete('log');
    navigate({ search: params.toString() }, { replace: true, state: window.history.state?.usr });
  }, [asked, navigate]);
  const toggle = (key: Fold) => setShown((open.has(key) ? [...open].filter(other => other !== key) : [...open, key]).join());

  return (
    <div className="flex min-w-0 flex-col gap-4 [container-type:inline-size] lg:gap-6">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 lg:gap-6 [@container(min-width:60rem)]:grid-cols-[26rem_minmax(0,1fr)] [@container(min-width:60rem)]:grid-rows-[auto_1fr]">
        {/* With no accounts to read, it would state £0 as fact. */}
        {!unloaded.includes('bank_accounts') && <HistoricalNetWorthCard />}
        <div className="min-w-0 [@container(min-width:60rem)]:col-start-2 [@container(min-width:60rem)]:row-span-2 [@container(min-width:60rem)]:row-start-1"><BankAccountsSection /></div>
        <More open={open} onToggle={toggle} />
      </div>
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

  const fold = (key: Fold, face: Omit<Parameters<typeof LineFace>[0], 'id' | 'name'> & { name: string }, part: ReactNode) => (
    <OpenRow plain open={open.has(key)} onToggle={() => onToggle(key)} face={<LineFace id={ANCHOR[key]} {...face} />}>{part}</OpenRow>
  );
  const page = (name: string, note: string, figure: string | false) => <><span className="min-w-0 flex-1"><LineFace name={name} note={note} figure={figure} /></span><Onward /></>;
  return (
    <section aria-label="More" className={cn(CARD, 'min-w-0 px-4 py-1 text-sm sm:px-6')}>
      <ul className="divide-y divide-border">
        <li><Link to={pathForTab('retirement')} className={ROW}>{page('Pensions', 'When you can take them', pension > 0 && pounds(pension))}</Link></li>
        {cashback.count > 0 && <li><button type="button" onClick={() => setCashbackOpen(true)} className={ROW}>{page('Cashback', `Earned since ${cashback.firstDate!.slice(0, 4)}`, cashback.total > 0 && pounds(cashback.total))}</button></li>}
        {fold('memberships', unloaded.includes('memberships')
          ? { name: 'Memberships', note: <span className="text-destructive">Did not load</span> }
          : {
            name: 'Memberships',
            note: fees.rows.length > 0 ? `${fees.rows.length} held, ${fees.free === fees.rows.length ? 'all' : fees.free || 'none'} free` : 'None added yet',
            figure: fees.rows.length > 0 && `${Number.isInteger(fees.total) ? formatWholeGBP(fees.total) : formatGBP(fees.total)} a year`,
          }, <MembershipsSection />)}
        {hasCredit && fold('credit', {
          name: 'Your credit',
          note: (
            <>
              {[use && `${use.percent}% of ${pounds(use.limit)} limit used`, credit.estimate?.word, missing.length > 0 && `${plural(missing.length, 'card')} with no limit, not counted`].filter(Boolean).join(' · ')}
              {wrong && <span className="block text-destructive">{wrong.text}</span>}
            </>
          ),
          figure: use && `${pounds(use.owed)} owed`,
        }, <CreditOverview />)}
        {fold('reports', {
          name: 'Credit reports',
          note: unloaded.includes('credit_scores') ? <span className="text-destructive">Did not load</span> : lastScore
            ? `${lastScore.slice(0, 7) === today.slice(0, 7) ? 'Logged' : `${month} not logged, last`} ${formatDayMonth(lastScore, { withYear: lastScore.slice(0, 4) !== today.slice(0, 4) })}`
            : 'No scores yet',
        }, <CreditReportsSection />)}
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
