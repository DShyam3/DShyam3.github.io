import { useMemo, useState } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useFinanceData } from '../FinanceDataContext';
import type { BalanceForecastState } from '../useBalanceForecast';
import { toISODate } from '@/lib/finance/dates';
import { detectSubscriptionLifecycles, subscriptionPayments } from '@/lib/finance/subscription-lifecycle';
import { computeUkTaxWrappers, reconstructNetWorthHistory } from '@/lib/finance/net-worth-history';
import { safeToSpendUntilPayday } from '@/lib/finance/pacing';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { answerFinanceQuestion } from '@/lib/finance/ask-money';
import { cardAccountIdsOf } from '@/lib/finance/people';

const QUICK_PROMPTS = [
  'Active subscriptions',
  'Top merchants this year',
  'Compare 2025 vs 2026',
  'ISA & Pension',
] as const;

export function AskMoneyBar({ balance }: { balance: BalanceForecastState }) {
  const {
    mockTransactions,
    spendingLedger,
    categoryLedger,
    bankAccounts,
    debts,
    investmentHoldings,
    netWorthHistory,
    payslips,
    settings,
    dismissedSuggestions,
  } = useFinanceData();
  const { forecast, ready } = balance;
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [focused, setFocused] = useState(false);

  const today = toISODate(new Date());

  // Only compute full answer context once the user submits a question
  const answer = useMemo(() => {
    if (!submitted.trim()) return null;
    const holdingsValue = holdingsMarketValue(investmentHoldings);
    const subscriptions = detectSubscriptionLifecycles(subscriptionPayments(spendingLedger), today);
    const netWorth = reconstructNetWorthHistory({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      spendingLedger,
      holdingsValue,
      debts,
      snapshots: netWorthHistory,
      includeStudentLoan: false,
      today,
    });
    const taxWrappers = computeUkTaxWrappers({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      payslips,
      pensionType: settings.pensionType,
      pensionTypeBefore: settings.pensionTypeBefore,
      pensionTypeSince: settings.pensionTypeSince,
      today,
    });
    // Same gate as the card: before the bills load the forecast would leave them out.
    const safeToSpend = ready ? safeToSpendUntilPayday({ forecast, accounts: bankAccounts, today }) : null;
    return answerFinanceQuestion(submitted, {
      spendingLedger,
      categoryLedger,
      // Same inputs usePeople gives summarisePeople, so Top merchants matches Merchants.
      cardAccountIds: cardAccountIdsOf(bankAccounts),
      dismissed: dismissedSuggestions,
      subscriptions,
      netWorth,
      taxWrappers,
      safeToSpend,
      today,
    });
  }, [submitted, mockTransactions, spendingLedger, categoryLedger, bankAccounts, dismissedSuggestions, debts, investmentHoldings, netWorthHistory, payslips, settings.pensionType, settings.pensionTypeBefore, settings.pensionTypeSince, forecast, ready, today]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(query.trim());
  };

  return (
    <section aria-label="Ask your money" className="space-y-2">
      <form onSubmit={handleSubmit} className="relative flex items-center">
        <Search className="h-4 w-4 text-muted-foreground absolute left-4 pointer-events-none" />
        <Input
          value={query}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onChange={e => setQuery(e.target.value)}
          placeholder="Ask your money anything… (e.g. 'Tesco 2025', 'Active subscriptions', 'ISA & Pension')"
          className="h-11 rounded-full border-transparent bg-card pl-11 pr-9 shadow-card"
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(''); setSubmitted(''); }}
            aria-label="Clear question"
            className="absolute right-3 text-muted-foreground hover:text-foreground p-1"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      {(focused || Boolean(answer)) && (
        <div className="flex flex-wrap gap-2 px-1">
          {QUICK_PROMPTS.map(prompt => (
            <button
              key={prompt}
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => { setQuery(prompt); setSubmitted(prompt); }}
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-card px-3 text-xs text-muted-foreground shadow-card transition-colors hover:text-foreground [@media(pointer:coarse)]:min-h-11"
            >
              <Sparkles className="h-3 w-3 text-primary" />
              <span>{prompt}</span>
            </button>
          ))}
        </div>
      )}

      {answer && (
        <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card sm:p-5">
          <div className="text-sm font-semibold text-foreground">{answer.headline}</div>
          <p className="text-xs text-muted-foreground">{answer.detail}</p>
          {answer.rows && answer.rows.length > 0 && (
            <div className="divide-y divide-border pt-2">
              {answer.rows.map(row => (
                <div key={row.label} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <span className="text-muted-foreground truncate">{row.label}</span>
                  <span className="text-foreground font-semibold tabular-nums shrink-0">{row.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
