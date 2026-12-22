/**
 * Net worth — unified balance sheet surface.
 *
 * Shows the 2020-to-now net worth chart with time ranges, reconstructed vs
 * snapshot provenance, UK ISA/Pension allowance bars, grouped accounts (Cash,
 * Cards, Investments & Pensions), memberships, and credit reports.
 */

import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { HistoricalNetWorthCard } from '../components/HistoricalNetWorthCard';
import BankAccountsSection from '../components/BankAccountsSection';
import { CardUse } from '../components/CardUse';
import { CashbackSummaryCard } from '../components/CashbackSummaryCard';
import MembershipsSection from '../components/MembershipsSection';
import CreditReportsSection from '../components/CreditReportsSection';
import { useFinanceData } from '../FinanceDataContext';
import { isPensionAccount } from '@/lib/finance/net-worth';
import { formatGBP } from '../utils/calculations';
import { pathForTab } from '../surfaces';

export default function AccountsSurface() {
  const { bankAccounts } = useFinanceData();
  const pensionPot = bankAccounts
    .filter(isPensionAccount)
    .reduce((sum, a) => sum + Math.max(0, a.balance), 0);

  return (
    <div className="space-y-6">
      <HistoricalNetWorthCard />
      <BankAccountsSection />
      <CardUse />
      <section
        aria-label="Pensions and retirement"
        className="surface-card flex flex-wrap items-center justify-between gap-4 p-6"
      >
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold">
            State and private pension
          </h3>
          <p className="text-xs text-muted-foreground">
            {pensionPot > 0
              ? `Tracked pension pot: ${formatGBP(pensionPot)}. See when private and State pensions unlock, how each is taxed, and your combined retirement income.`
              : 'See when private and State pensions unlock, how each is built and taxed, and your combined retirement projection.'}
          </p>
        </div>
        <Link
          to={pathForTab('retirement')}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-input px-4 text-sm font-medium hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Open retirement
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </section>
      <CashbackSummaryCard />
      <MembershipsSection />
      <CreditReportsSection />
    </div>
  );
}
