/**
 * Net worth — unified balance sheet surface.
 *
 * Shows the 2020-to-now net worth chart with time ranges, reconstructed vs
 * snapshot provenance, UK ISA/Pension allowance bars, grouped accounts (Cash,
 * Cards, Investments & Pensions), memberships, and credit reports.
 */

import { HistoricalNetWorthCard } from '../components/HistoricalNetWorthCard';
import BankAccountsSection from '../components/BankAccountsSection';
import { CashbackSummaryCard } from '../components/CashbackSummaryCard';
import MembershipsSection from '../components/MembershipsSection';
import CreditReportsSection from '../components/CreditReportsSection';

export default function AccountsSurface() {
  return (
    <div className="space-y-8">
      <HistoricalNetWorthCard />
      <BankAccountsSection />
      <CashbackSummaryCard />
      <MembershipsSection />
      <CreditReportsSection />
    </div>
  );
}
