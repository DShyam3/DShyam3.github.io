import { useMemo, useState } from 'react';
import { RefreshCw } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { applyPortfolio, type Trading212Portfolio } from '@/lib/finance/trading212-portfolio';
import { readFunctionError } from '@/lib/function-error';
import type { BankAccount } from '../finance-types';
import { useFinanceData } from '../FinanceDataContext';
import { useSaveAccounts } from '../next/accounts/useSaveAccounts';

const NOTE = 'text-sm text-muted-foreground';

const PROBLEMS: Record<string, string> = {
  key_refused: 'Trading 212 refused the key. It may have been deleted, or made without permission to view the account and its portfolio.',
  busy: 'Trading 212 is asked too often just now. Try again in a minute.',
};

/** Brings shares, prices and cash in from Trading 212. The key belongs to the owner, so it is offered on their own profile only. */
export function Trading212Update({ formatGBP }: { formatGBP: (value: number) => string }) {
  const { isAdmin } = useAuth();
  const { bankAccounts, profiles, profileId } = useFinanceData();
  const [open, setOpen] = useState(false);
  const accounts = bankAccounts.filter(a => a.type === 'investment' && !a.closedOn && /trading\s*212/i.test(`${a.issuer ?? ''} ${a.name}`));
  const [account] = accounts;
  if (!isAdmin || !account || !profiles.some(p => p.id === profileId && p.isSelf)) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)} variant="outline" size="sm">
        <RefreshCw className="h-3.5 w-3.5" /> Update from Trading 212
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <PillCardContent>
          <SheetHeader>
            <SheetTitle>Update from Trading 212</SheetTitle>
            <SheetDescription>Shares, prices and cash{accounts.length === 1 && `, into ${account.name}`}. Nothing changes until you save.</SheetDescription>
          </SheetHeader>
          {/* shortcut: one key reads one account; give each its own key when the owner has two. */}
          {accounts.length === 1
            ? <Update account={account} formatGBP={formatGBP} onDone={() => setOpen(false)} />
            : <p className={NOTE}>There are {accounts.length} open Trading 212 accounts here and the key reads one, so it is not known which to update. Close the one you no longer use, or rename it.</p>}
        </PillCardContent>
      </Sheet>
    </>
  );
}

function Update({ account, formatGBP, onDone }: { account: BankAccount; formatGBP: (value: number) => string; onDone: () => void }) {
  const { bankAccounts, investmentHoldings, setInvestmentHoldings, currentLoadGenerations, saveDataToSupabase, fetchSupabaseData, loadingDb, unloaded } = useFinanceData();
  const { saveAccounts } = useSaveAccounts();
  const { toast } = useToast();
  const [portfolio, setPortfolio] = useState<Trading212Portfolio | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The cash would save and the holdings be refused, or be worked out from a list that is not all there.
  const ready = !loadingDb && unloaded.length === 0;
  const change = useMemo(() => (portfolio ? applyPortfolio(investmentHoldings, account.id, portfolio) : null), [portfolio, investmentHoldings, account.id]);

  const look = async () => {
    setBusy(true);
    setProblem(null);
    const { data, error } = await supabase.functions.invoke<Trading212Portfolio>('trading212-sync', { method: 'POST' });
    if (error || !data) {
      const detail = await readFunctionError(error);
      setProblem(detail.status === 429 ? 'busy' : detail.error ?? 'failed');
    } else {
      setPortfolio(data);
    }
    setBusy(false);
  };

  const save = async () => {
    if (!portfolio || !change) return;
    setBusy(true);
    const builtAt = currentLoadGenerations();
    // Cash first: if it fails, no holding has been removed, and shares are never counted on top of a balance that held them.
    const cashSaved = account.balance === portfolio.cash
      || await saveAccounts(bankAccounts.map(a => (a.id === account.id ? { ...a, balance: portfolio.cash } : a)));
    if (cashSaved && await saveDataToSupabase('investments', change.holdings, builtAt)) {
      if (currentLoadGenerations().finance_investment_holdings === builtAt.finance_investment_holdings) setInvestmentHoldings(change.holdings);
      else await fetchSupabaseData({ skipStaticReference: true });
      toast({ title: 'Trading 212 updated' });
      onDone();
      return;
    }
    void fetchSupabaseData();
    setBusy(false);
  };

  if (problem === 'not_set_up') {
    return (
      <div className={`${NOTE} space-y-2`}>
        <p>This needs a key from Trading 212 that can only view:</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>In the Trading 212 app, open Settings, then API, and make a key. Allow it to view your account, portfolio and metadata, and leave everything about orders and pies off.</li>
          <li>In Supabase, open Edge Functions, then Secrets. Add the key as TRADING212_API_KEY and its secret as TRADING212_API_SECRET.</li>
          <li>Come back here and try again.</li>
        </ol>
        <Button className="w-full" disabled={busy} onClick={() => void look()}>{busy ? 'Looking' : 'Try again'}</Button>
      </div>
    );
  }
  if (!portfolio || !change) {
    return (
      <>
        {problem && <p role="alert" className="text-sm text-destructive">{PROBLEMS[problem] ?? 'Trading 212 could not be read. Try again in a minute.'}</p>}
        <Button disabled={busy} onClick={() => void look()}>{busy ? 'Looking' : problem ? 'Try again' : 'See what is there'}</Button>
      </>
    );
  }

  const shares = change.held.reduce((sum, { holding }) => sum + holdingsMarketValue([holding]), 0);
  return (
    <>
      <dl className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <dt className={NOTE}>Shares</dt>
          <dd className="break-words text-lg font-medium tabular-nums">{formatGBP(shares)}</dd>
        </div>
        <div className="min-w-0">
          <dt className={NOTE}>Cash</dt>
          <dd className="break-words text-lg font-medium tabular-nums">{formatGBP(portfolio.cash)}</dd>
          {account.balance !== portfolio.cash && <dd className="text-xs text-muted-foreground">Instead of {formatGBP(account.balance)}</dd>}
        </div>
      </dl>
      {change.held.length === 0 ? <p className={NOTE}>Trading 212 shows no shares in this account.</p> : (
        <ul className="divide-y divide-border">
          {change.held.map(({ holding, isNew }) => (
            <li key={holding.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 break-words">{holding.name} <span className="text-xs text-muted-foreground">{holding.ticker}{isNew && ', new'}</span></span>
              <span className="shrink-0 tabular-nums">{holding.currentPriceKnown ? formatGBP(holdingsMarketValue([holding])) : 'No price'}</span>
            </li>
          ))}
        </ul>
      )}
      {change.gone.length > 0 && (
        <p role="alert" className="break-words text-sm text-destructive">Not at Trading 212, so it will be removed here: {change.gone.map(h => h.name).join(', ')}.</p>
      )}
      {!ready && !busy && <p className={NOTE}>Some of Finance has not loaded yet. Save works once it has.</p>}
      <Button disabled={busy || !ready} onClick={() => void save()}>{busy ? 'Saving' : 'Save'}</Button>
    </>
  );
}
