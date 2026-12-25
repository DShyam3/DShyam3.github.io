/**
 * Accounts: net worth, cash against what is owed, every account under its
 * bank, then pensions, cashback, memberships and credit reports.
 */

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { accountWorth } from '@/lib/finance/bank-groups';
import { summarizeCashback } from '@/lib/finance/cashback';
import { isPensionAccount } from '@/lib/finance/net-worth';
import { cn } from '@/lib/utils';
import BankAccountsSection from '../components/BankAccountsSection';
import { CashbackSummaryCard } from '../components/CashbackSummaryCard';
import CreditReportsSection from '../components/CreditReportsSection';
import { HistoricalNetWorthCard } from '../components/HistoricalNetWorthCard';
import MembershipsSection from '../components/MembershipsSection';
import { useFinanceData } from '../FinanceDataContext';
import { pounds } from '../next/accounts/accounts-model';
import { Onward } from '../next/accounts/BankList';
import { CashStrip } from '../next/accounts/CashStrip';
import { CreditOverview } from '../next/credit/CreditOverview';
import { CARD, ROW } from '../next/ui';
import { pathForTab } from '../surfaces';

export default function AccountsSurface() {
  const { bankAccounts, unloaded } = useFinanceData();

  return (
    <div className="flex min-w-0 flex-col gap-4 [container-type:inline-size] lg:gap-6">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 lg:gap-6 [@container(min-width:60rem)]:grid-cols-[26rem_minmax(0,1fr)] [@container(min-width:60rem)]:grid-rows-[auto_1fr]">
        {/* With no accounts to read, both would state £0 as fact. */}
        {!unloaded.includes('bank_accounts') && (
          <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
            <HistoricalNetWorthCard />
            {bankAccounts.length > 0 && <CashStrip />}
          </div>
        )}
        <div className="min-w-0 [@container(min-width:60rem)]:col-start-2 [@container(min-width:60rem)]:row-span-2 [@container(min-width:60rem)]:row-start-1"><BankAccountsSection /></div>
        <More />
      </div>
      <MembershipsSection />
      <CreditOverview />
      <CreditReportsSection />
    </div>
  );
}

/** What goes with the accounts and has a page or a card of its own. */
function More() {
  const { bankAccounts, investmentHoldings, mockTransactions, transferExcludedIds } = useFinanceData();
  const [cashbackOpen, setCashbackOpen] = useState(false);
  const pension = bankAccounts.filter(a => !a.closedOn && isPensionAccount(a)).reduce((sum, a) => sum + accountWorth(a, investmentHoldings).held, 0);
  const cashback = useMemo(
    () => summarizeCashback(mockTransactions, { accounts: bankAccounts, excludedIds: transferExcludedIds }),
    [mockTransactions, bankAccounts, transferExcludedIds],
  );
  const inside = (name: string, note: string, amount: number) => (
    <>
      <span className="flex min-w-0 flex-1 flex-col"><span className="font-medium">{name}</span><span className="truncate text-xs text-muted-foreground">{note}</span></span>
      {amount > 0 && <b className="shrink-0 tabular-nums">{pounds(amount)}</b>}
      <Onward />
    </>
  );
  return (
    <section aria-label="More" className={cn(CARD, 'min-w-0 px-4 py-1 text-sm sm:px-6')}>
      <ul className="divide-y divide-border">
        <li><Link to={pathForTab('retirement')} className={ROW}>{inside('Pensions', 'When you can take them', pension)}</Link></li>
        {cashback.count > 0 && <li><button type="button" onClick={() => setCashbackOpen(true)} className={ROW}>{inside('Cashback', `Earned since ${cashback.firstDate!.slice(0, 4)}`, cashback.total)}</button></li>}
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
