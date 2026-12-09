import { useMemo, useState } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useFinanceData } from '../FinanceDataContext';
import { useFinanceTotals } from '../useFinanceTotals';
import { toISODate } from '@/lib/finance/dates';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { computeUkTaxWrappers, reconstructNetWorthHistory } from '@/lib/finance/net-worth-history';
import { computeSafeToSpend } from '@/lib/finance/pacing';
import { answerFinanceQuestion } from '@/lib/finance/ask-money';

const QUICK_PROMPTS = [
  'Active subscriptions',
  'Top merchants this year',
  'Compare 2025 vs 2026',
  'ISA & Pension',
  'Net worth',
] as const;

export function AskMoneyBar() {
  const {
    mockTransactions,
    spendingLedger,
    bankAccounts,
    debts,
    investmentHoldings,
    netWorthHistory,
    payslips,
  } = useFinanceData();
  const { unpaidRecurrings } = useFinanceTotals();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');

  const today = toISODate(new Date());

  const context = useMemo(() => {
    const holdingsValue = investmentHoldings.reduce(
      (sum, h) => sum + (h.currentPriceKnown === false ? 0 : h.shares * h.currentPrice),
      0,
    );
    const subscriptions = detectSubscriptionLifecycles(spendingLedger, today);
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
      today,
    });
    const safeToSpend = computeSafeToSpend({
      accounts: bankAccounts,
      unpaidBillsAmount: unpaidRecurrings,
    });
    return { spendingLedger, subscriptions, netWorth, taxWrappers, safeToSpend, today };
  }, [mockTransactions, spendingLedger, bankAccounts, debts, investmentHoldings, netWorthHistory, payslips, unpaidRecurrings, today]);

  const answer = useMemo(
    () => (submitted.trim() ? answerFinanceQuestion(submitted, context) : null),
    [submitted, context],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(query.trim());
  };

  return (
    <section
      aria-label="Ask your money"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-3"
    >
      <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground absolute left-3 pointer-events-none" />
        <Input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Ask your money… e.g. 'Tesco 2025', 'Active subscriptions', 'Compare 2024 vs 2025'"
          className="pl-9 pr-8 h-10 rounded-lg bg-background/50 border-border/40 text-xs font-mono"
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(''); setSubmitted(''); }}
            aria-label="Clear question"
            className="absolute right-2 text-muted-foreground hover:text-foreground p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </form>

      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map(prompt => (
          <button
            key={prompt}
            type="button"
            onClick={() => { setQuery(prompt); setSubmitted(prompt); }}
            className="inline-flex items-center gap-1 rounded-full border border-border/40 bg-background/40 px-3 py-1 text-xs font-mono text-muted-foreground hover:text-foreground hover:border-border/80 transition-colors"
          >
            <Sparkles className="h-3 w-3 text-primary" />
            <span>{prompt}</span>
          </button>
        ))}
      </div>

      {answer && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
          <div className="text-xs font-semibold text-foreground font-mono">{answer.headline}</div>
          <p className="text-xs text-muted-foreground font-sans">{answer.detail}</p>
          {answer.rows && answer.rows.length > 0 && (
            <div className="divide-y divide-border/20 pt-1">
              {answer.rows.map(row => (
                <div key={row.label} className="flex items-center justify-between gap-2 py-1 text-xs font-mono">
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
