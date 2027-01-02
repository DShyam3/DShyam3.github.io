import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toISODate } from '@/lib/finance/dates';
import { resolveBankHolidaysForYear } from '@/lib/finance/holiday-bank';
import { paydaysMet } from '@/lib/finance/pay-received';
import { loanPaymentsFromPay } from '@/lib/finance/student-loan-share';
import { getNormalizedHolidays } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { EmployerOrgsContext } from '../../employer-logo';
import { usePaymentBank } from '../../usePaymentBank';
import { isStudentLoanDebt } from '../../useDebtMutations';
import { repayingLoans } from '../loan/loan-model';
import { useEmployerOrgs } from '../income/EmployerMark';
import { ThingsContext, type LinkActions } from './context';
import { buildLinks, splitKey, type Links, type ThingKey } from './things';
import { ThingCard } from './ThingCard';

/** The cards open now, oldest first. They live in the browser's history entry, not the address, so names and sums stay out of it. */
const trailOf = (state: unknown): ThingKey[] => {
  const cards = (state as { cards?: unknown } | null)?.cards;
  return Array.isArray(cards) ? cards.filter((key): key is ThingKey => splitKey(key) !== null) : [];
};

/** A card's fields save when they are left, and taking the card away is not leaving them. */
const leaveField = () => {
  const field = document.activeElement;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.blur();
};

/** Lets anything in Finance open anything else as a card. Each card is a step in the browser's history, so Back closes the newest. */
export function LinksProvider({ actions, ready, children }: {
  actions: LinkActions;
  /** False until this profile's rows are here: a card would add up nothing, or the profile before. */
  ready: boolean;
  children: ReactNode;
}) {
  const {
    mockTransactions, spendingLedger, categoryLedger, transferExcludedIds, bankAccounts, allRecurrings, recurringDataReady, transferExclusionsFailed, unloaded,
    budgetCategories, budgets, goals, debts, payslips, payslipPayments, received, settings, holidayDefaults, fetchedBankHolidays, fetchedBankHolidaysMap,
    transferLinks, autoTransferLinks, unlandedCardPayments,
  } = useFinanceData();
  const { results } = useFinanceTotals();
  const annualNetPay = results.netTakeHome;
  const bankOf = usePaymentBank();
  const orgs = useEmployerOrgs();
  const today = toISODate(new Date());

  const links = useMemo(() => {
    let built: Links | null = null;
    return () => {
      if (built) return built;
      const now = Number(today.slice(0, 4));
      const first = mockTransactions.reduce((year, tx) => Math.min(year, Number(tx.date.slice(0, 4)) || year), now);
      // Every year a payment is in, and the two the calendar can reach.
      const bankHolidays = Object.assign({}, ...Array.from({ length: now + 3 - first }, (_, i) =>
        resolveBankHolidaysForYear(first + i, settings.ukRegion || 'england-and-wales', fetchedBankHolidays, fetchedBankHolidaysMap).map)) as Record<string, string>;
      const accountOf = new Map(mockTransactions.map(tx => [tx.id, tx.bankAccountId || tx.accountId || '']));
      const cards = new Set(bankAccounts.filter(a => a.type === 'credit').map(a => a.id));
      const cardPayments = new Map(unlandedCardPayments.map(p => [p.transactionId, p.cardId]));
      const cardsBehind = new Set(cardPayments.values());
      for (const [out, into] of [...transferLinks.map(l => [l.outflowTransactionId, l.inflowTransactionId] as const), ...autoTransferLinks.map(l => [l.outflowId, l.inflowId] as const)]) {
        const account = accountOf.get(into) ?? '';
        if (cards.has(account)) cardPayments.set(out, account);
      }
      return (built = buildLinks({
        today,
        payments: mockTransactions,
        ledger: spendingLedger,
        categoryLedger,
        ownMoney: transferExcludedIds,
        cardPayments,
        cardsBehind,
        bankOf,
        accounts: bankAccounts,
        bills: allRecurrings,
        billsReady: recurringDataReady && !transferExclusionsFailed,
        paymentsReady: !unloaded.includes('transactions'),
        budgetCategories,
        budgets,
        goals,
        debts,
        payslips,
        loanPayments: id => loanPaymentsFromPay(id, repayingLoans(debts.filter(isStudentLoanDebt), settings.studentLoanPlan, today), payslips, settings),
        payslipPayments,
        received: received.pays,
        pay: {
          schedule: settings.paydaySchedule,
          opts: { payDayOfMonth: settings.payDayOfMonth, weekday: settings.paydayWeekday, biweeklyAnchor: settings.paydayBiweeklyAnchor },
          bankHolidays: Object.keys(bankHolidays),
          annualNetPay,
          met: paydaysMet(received.pays),
        },
        daysOff: getNormalizedHolidays(settings, holidayDefaults),
        bankHolidays,
      }));
    };
  }, [
    today, mockTransactions, spendingLedger, categoryLedger, transferExcludedIds, transferLinks, autoTransferLinks, unlandedCardPayments, bankOf, bankAccounts, allRecurrings, recurringDataReady, transferExclusionsFailed, unloaded,
    budgetCategories, budgets, goals, debts, payslips, payslipPayments, received, settings, holidayDefaults, fetchedBankHolidays, fetchedBankHolidaysMap, annualNetPay,
  ]);

  const { pathname, search, hash, state, key: entry } = useLocation();
  const navigate = useNavigate();
  const trail = useMemo(() => trailOf(state), [state]);
  // The address changes a moment after it is asked to, so a second press goes by what was asked for:
  // it must not stack the same card twice, or go back past the page the cards are over.
  const asked = useRef({ trail, leaving: false });
  useEffect(() => { asked.current = { trail, leaving: false }; }, [entry, trail]);
  const openThing = useCallback((key: ThingKey, instead = false) => {
    const now = asked.current;
    if (now.leaving || now.trail[now.trail.length - 1] === key) return;
    leaveField();
    const cards = [...(instead ? now.trail.slice(0, -1) : now.trail), key];
    asked.current = { trail: cards, leaving: false };
    navigate({ pathname, search, hash }, { state: { ...(state as object | null), cards }, replace: instead });
  }, [navigate, pathname, search, hash, state]);
  const back = useCallback((steps: number) => {
    if (asked.current.leaving) return;
    asked.current.leaving = true;
    navigate(-steps);
  }, [navigate]);
  // Every way of closing a card is a step back. Heard on the way down, so before the router takes the card away.
  useEffect(() => {
    window.addEventListener('popstate', leaveField, true);
    return () => window.removeEventListener('popstate', leaveField, true);
  }, []);

  const value = useMemo(() => ({ ...actions, openThing, links }), [actions, openThing, links]);
  return (
    <ThingsContext.Provider value={value}>
      <EmployerOrgsContext.Provider value={orgs}>
        {children}
        <ThingCard trail={trail} ready={ready} onBack={back} />
      </EmployerOrgsContext.Provider>
    </ThingsContext.Provider>
  );
}
