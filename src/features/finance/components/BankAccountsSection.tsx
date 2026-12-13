import { AccountInspector } from './AccountInspector';
import React, { useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useFinanceData } from '../FinanceDataContext';
import { useSpendingLedger } from '../useSpendingLedger';
import { editedFields } from '../save-safety';
import { useTrueLayer } from '../useTrueLayer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BankAccount } from '@/features/finance/finance-types';
import { formatGBP, getAccountDefaultColor, getAccountDefaultEmoji } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import { BankSyncStatus } from './BankSyncStatus';
import { BankLogo } from './BankLogo';
import { toISODate } from '@/lib/finance/dates';
import { computeLiquidCash } from '@/lib/finance/pacing';
import { ArrowUpRight, ChevronDown, Clock, Link2, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';

/**
 * TrueLayer's `provider_name` is either already a display name (has a space
 * or an uppercase letter) or a bare provider id like `uk-ob-barclays`, which
 * shows up until the next sync fills in the real display name.
 */
function providerDisplayName(name: string) {
  if (/[A-Z ]/.test(name)) return name;
  const stripped = name.replace(/^(uk-ob-|uk-oauth-|ob-|oauth-)/, '');
  return stripped
    .split(/[-_]/)
    .filter(Boolean)
    .map(word => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}

function isTrueLayerAccount(account: BankAccount) {
  return account.id.startsWith('tl_acc_') || account.id.startsWith('tl_card_');
}

export default function BankAccountsSection() {
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const {
    bankAccounts,
    mockTransactions,
    recurrings,
    currentLoadGenerations,
    saveDataToSupabase,
    deleteFinanceRows,
    setBankAccounts,
    fetchSupabaseData,
    refreshAfterBankSync,
    unloaded,
  } = useFinanceData();
  const { ledger: spendingLedger, exclusionsUnreliable } = useSpendingLedger();

  const {
    trueLayerStatus,
    isSyncingTrueLayer,
    syncAvailableAt,
    isConnectingTrueLayer,
    connectTrueLayer,
    disconnectTrueLayer,
    syncTrueLayer,
  } = useTrueLayer(refreshAfterBankSync);

  /* Blank means the limit is unknown, which is not the same as £0: an unknown
     limit leaves the card out of utilisation instead of counting it as maxed. */
  const parseCreditLimit = (value: string): number | null => {
    if (value.trim() === '') return null;
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
  };

  /* Typed as text so "4." survives; blank is unknown (null), anything outside 0-100 is invalid (undefined). */
  const parseRate = (value: string): number | null | undefined => {
    if (value.trim() === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : undefined;
  };
  const hasRate = (type: BankAccount['type']) => type === 'checking' || type === 'savings';
  const rateError = () => toast({ title: 'Error', description: 'Interest rate must be between 0 and 100.', variant: 'destructive' });
  const [newRateText, setNewRateText] = useState('');
  const [editRateText, setEditRateText] = useState('');

  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [isEditAccountOpen, setIsEditAccountOpen] = useState(false);
  const [isConnectionsOpen, setIsConnectionsOpen] = useState(false);
  const [showClosedAccounts, setShowClosedAccounts] = useState(false);
  const [activeAccount, setActiveAccount] = useState<BankAccount | null>(null);
  // The account as the edit dialog opened on it; see handleEditAccount.
  const [editBase, setEditBase] = useState<BankAccount | null>(null);
  const [newAccount, setNewAccount] = useState<Omit<BankAccount, 'id' | 'balance' | 'annualFee'> & { balance: number | ''; annualFee: number | ''; }>({
    name: '',
    type: 'checking',
    issuer: '',
    balance: '',
    annualFee: '',
    openedOn: null,
    useCase: '',
    emoji: '',
    color: 'hsl(var(--muted-foreground))'
  });

  const [savingAccount, setSavingAccount] = useState(false);
  const draftId = React.useRef<string | null>(null);
  const closeAddAccount = () => {
    draftId.current = null;
    setIsAddAccountOpen(false);
    setNewRateText('');
    setNewAccount({ name: '', type: 'checking', issuer: '', balance: '', annualFee: '', openedOn: null, useCase: '', emoji: '', color: 'hsl(var(--muted-foreground))' });
  };
  const saveAccounts = async (updated: BankAccount[]) => {
    if (savingAccount) return false;
    setSavingAccount(true);
    const builtAt = currentLoadGenerations();
    const saved = await saveDataToSupabase('accounts', { bankAccounts: updated }, builtAt);
    if (!saved || currentLoadGenerations().finance_bank_accounts !== builtAt.finance_bank_accounts) {
      await fetchSupabaseData({ skipStaticReference: true });
    } else {
      setBankAccounts(current => current === bankAccounts ? updated : current);
    }
    setSavingAccount(false);
    return saved;
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccount.name || !newAccount.issuer) {
      toast({ title: 'Error', description: 'Please fill in name and issuer.', variant: 'destructive' });
      return;
    }
    const rate = hasRate(newAccount.type) ? parseRate(newRateText) : null;
    if (rate === undefined) { rateError(); return; }
    const created: BankAccount = {
      ...newAccount,
      interestRate: rate,
      balance: newAccount.balance === '' ? 0 : newAccount.balance,
      annualFee: newAccount.annualFee === '' ? 0 : newAccount.annualFee,
      emoji: newAccount.emoji || getAccountDefaultEmoji(newAccount.type, newAccount.name),
      color: newAccount.color || getAccountDefaultColor(newAccount.name),
      id: draftId.current ??= 'a_' + crypto.randomUUID()
    };
    const updated = [...bankAccounts.filter(a => a.id !== created.id), created];
    if (!(await saveAccounts(updated))) return;
    closeAddAccount();
    toast({ title: 'Account Added', description: `Added ${created.name}.` });
  };

  const handleEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;
    if (!bankAccounts.some(a => a.id === activeAccount.id)) {
      toast({ title: 'Account no longer available', variant: 'destructive' });
      return;
    }
    const rate = hasRate(activeAccount.type) ? parseRate(editRateText) : null;
    if (rate === undefined) { rateError(); return; }
    const edited = { ...activeAccount, interestRate: rate };
    // Only the fields changed in the dialog, applied to the account as it is
    // now: the dialog's copy dates from when it opened, and a bank sync since
    // may have moved the balance.
    const changed = editBase ? editedFields(editBase, edited) : edited;
    const updated = bankAccounts.map(a => a.id === activeAccount.id ? { ...a, ...changed } : a);
    if (!(await saveAccounts(updated))) return;
    setIsEditAccountOpen(false);
    setActiveAccount(null);
    toast({ title: 'Account Updated', description: 'Successfully saved changes.' });
  };

  const performDeleteAccount = (id: string) => {
    const updated = bankAccounts.filter(a => a.id !== id);
    setBankAccounts(updated);
    // Saves never delete accounts (the list may predate a newly connected
    // bank), so the removal is sent by id. On failure, reload rather than
    // leave an account that still exists missing from the screen.
    void deleteFinanceRows('finance_bank_accounts', [id]).then(ok => {
      if (ok) toast({ title: 'Account Deleted', description: 'Bank account removed.' });
      else void fetchSupabaseData();
    });
  };

  const handleDeleteAccount = (id: string) =>
    askDelete({
      name: bankAccounts.find(a => a.id === id)?.name,
      onConfirm: () => performDeleteAccount(id),
    });

  const handleToggleClosedAccount = async (account: BankAccount) => {
    const nextClosedOn = account.closedOn ? null : toISODate(new Date());
    const updated = bankAccounts.map(a => (a.id === account.id ? { ...a, closedOn: nextClosedOn } : a));
    if (!(await saveAccounts(updated))) return;
    toast({
      title: nextClosedOn ? 'Account closed' : 'Account reopened',
      description: nextClosedOn
        ? `${account.name} is hidden from active accounts. All historical transactions and net worth data are preserved.`
        : `${account.name} is visible in active accounts again.`,
    });
  };

  const activeAccounts = bankAccounts.filter(a => !a.closedOn);
  const closedAccounts = bankAccounts.filter(a => Boolean(a.closedOn));
  const connections = trueLayerStatus?.connections ?? [];
  const hasConnections = Boolean(trueLayerStatus?.connected && connections.length > 0);

  const accountGroups = [
    {
      key: 'cash',
      label: 'Checking & savings',
      items: activeAccounts.filter(a => a.type === 'checking' || a.type === 'savings'),
    },
    {
      key: 'credit',
      label: 'Credit cards',
      items: activeAccounts.filter(a => a.type === 'credit'),
    },
    {
      key: 'investments',
      label: 'Investments & pensions',
      items: activeAccounts.filter(a => a.type === 'investment'),
    },
  ].filter(group => group.items.length > 0);

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold font-sans text-foreground">
              Accounts &amp; cards
            </h2>
            <p className="text-xs text-muted-foreground font-sans mt-1">
              Live balances, credit cards, and Open Banking connections
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {hasConnections && (
              <Button
                variant="outline"
                onClick={syncTrueLayer}
                disabled={isSyncingTrueLayer || syncAvailableAt !== null}
                className="rounded-xl text-xs h-9 px-3 font-sans"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isSyncingTrueLayer && 'animate-spin')} />
                {isSyncingTrueLayer
                  ? 'Syncing…'
                  : syncAvailableAt !== null
                    ? <CooldownCountdown until={syncAvailableAt} />
                    : 'Sync banks'}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => setIsConnectionsOpen(true)}
              className="rounded-xl text-xs h-9 px-3 font-sans"
            >
              <Link2 className="h-3.5 w-3.5" />
              {hasConnections ? `Connections (${connections.length})` : 'Connect bank'}
            </Button>
            <Button onClick={() => setIsAddAccountOpen(true)} className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs h-9 px-4 font-sans">
              <Plus className="h-3.5 w-3.5" /> Add account
            </Button>
          </div>
        </div>

        {/* Monarch-style 3-tile balance snapshot (single tested liquid calculation) */}
        {(() => {
          const { cashAndSavings, liveCreditCardDebt, netLiquidCash } = computeLiquidCash(bankAccounts);
          return (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-1">
                <p className="text-xs font-sans font-medium text-muted-foreground">Cash &amp; savings</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-foreground">{formatGBP(cashAndSavings)}</p>
                <p className="text-xs font-sans text-muted-foreground">
                  {activeAccounts.filter(a => a.type === 'checking' || a.type === 'savings').length} active deposit accounts
                </p>
              </div>
              <div className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-1">
                <p className="text-xs font-sans font-medium text-muted-foreground">Credit card balances</p>
                <p className={cn('text-2xl font-bold font-mono tabular-nums', liveCreditCardDebt > 0 ? 'text-destructive' : 'text-foreground')}>
                  {liveCreditCardDebt > 0 ? `-${formatGBP(liveCreditCardDebt)}` : formatGBP(0)}
                </p>
                <p className="text-xs font-sans text-muted-foreground">
                  {activeAccounts.filter(a => a.type === 'credit').length} active credit cards
                </p>
              </div>
              <div className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-1">
                <p className="text-xs font-sans font-medium text-muted-foreground">Net liquid cash</p>
                <p className={cn('text-2xl font-bold font-mono tabular-nums', netLiquidCash < 0 ? 'text-destructive' : 'text-positive')}>
                  {netLiquidCash < 0 ? `-${formatGBP(Math.abs(netLiquidCash))}` : formatGBP(netLiquidCash)}
                </p>
                <p className="text-xs font-sans text-muted-foreground">Cash minus live card balances</p>
              </div>
            </div>
          );
        })()}

        {activeAccounts.length === 0 ? (
          <p className="surface-card rounded-2xl border p-6 text-sm font-sans text-muted-foreground">
            {unloaded.includes('bank_accounts') ? 'Bank accounts did not load.' : 'No active accounts yet. Connect a bank or add an account to track balances.'}
          </p>
        ) : (
          <div className="space-y-6">
            {accountGroups.map(group => {
              const groupTotal = group.items.reduce((sum, a) => sum + (a.balance || 0), 0);
              return (
                <section key={group.key} className="space-y-3" aria-label={group.label}>
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-sm font-semibold font-sans text-foreground">
                      {group.label}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">({group.items.length})</span>
                    </h3>
                    <span className="text-xs font-mono font-semibold tabular-nums text-muted-foreground">
                      {groupTotal < 0 ? `-${formatGBP(Math.abs(groupTotal))}` : formatGBP(groupTotal)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {group.items.map(account => (
                      <AccountInspector
                        key={account.id}
                        account={account}
                        transactions={mockTransactions}
                        spendingTransactions={spendingLedger}
                        exclusionsUnreliable={exclusionsUnreliable}
                        bills={recurrings}
                        onEdit={() => { setActiveAccount(account); setEditBase(account); setEditRateText(account.interestRate == null ? '' : String(account.interestRate)); setIsEditAccountOpen(true); }}
                        onToggleClosed={() => handleToggleClosedAccount(account)}
                        onDelete={() => handleDeleteAccount(account.id)}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {/* Collapsible Closed Accounts drawer — hidden by default, preserves all history */}
        {closedAccounts.length > 0 && (
          <section className="space-y-3 pt-2 border-t border-border/30" aria-label="Closed accounts">
            <button
              type="button"
              onClick={() => setShowClosedAccounts(open => !open)}
              aria-expanded={showClosedAccounts}
              className="flex items-center gap-2 text-xs font-sans font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <ChevronDown className={cn('h-4 w-4 transition-transform', !showClosedAccounts && '-rotate-90')} aria-hidden="true" />
              <span>Closed accounts ({closedAccounts.length})</span>
              <span className="text-muted-foreground/70">· hidden from active balances, history preserved</span>
            </button>
            {showClosedAccounts && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 opacity-80">
                {closedAccounts.map(account => (
                  <AccountInspector
                    key={account.id}
                    account={account}
                    transactions={mockTransactions}
                    spendingTransactions={spendingLedger}
                    exclusionsUnreliable={exclusionsUnreliable}
                    bills={recurrings}
                    onEdit={() => { setActiveAccount(account); setEditBase(account); setEditRateText(account.interestRate == null ? '' : String(account.interestRate)); setIsEditAccountOpen(true); }}
                    onToggleClosed={() => handleToggleClosedAccount(account)}
                    onDelete={() => handleDeleteAccount(account.id)}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* DIALOG: TrueLayer Open Banking Connections */}
      <Dialog open={isConnectionsOpen} onOpenChange={setIsConnectionsOpen}>
        <DialogContent className="sm:rounded-2xl border border-border/40 bg-card max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-sans font-semibold text-foreground">
              Open Banking connections
            </DialogTitle>
            <DialogDescription className="text-xs font-sans text-muted-foreground">
              {hasConnections
                ? `${connections.length} ${connections.length === 1 ? 'bank' : 'banks'} linked via TrueLayer.`
                : 'Link your UK banks to sync balances and transactions automatically.'}
            </DialogDescription>
          </DialogHeader>

          {hasConnections ? (
            <div className="space-y-4">
              <div className="divide-y divide-border/20 rounded-xl border border-border/40 bg-background/50 overflow-hidden">
                {connections.map(conn => {
                  const providerName = providerDisplayName(conn.provider_name);
                  const expiry = conn.consent_expires_at || (conn.created_at ? new Date(new Date(conn.created_at).getTime() + 90 * 24 * 60 * 60 * 1000).toISOString() : null);
                  const daysLeft = expiry
                    ? Math.max(0, Math.ceil((new Date(expiry).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
                    : null;
                  const isExpiringSoon = daysLeft !== null && daysLeft <= 14 && daysLeft > 0;

                  return (
                    <div key={conn.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 gap-3 hover:bg-muted/10 transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <BankLogo name={providerName} className="h-10 w-10" />
                        <div className="min-w-0">
                          <div className="font-semibold font-sans text-sm text-foreground truncate">{providerName}</div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground font-mono mt-1">
                            {conn.last_synced_at ? (
                              <span>Synced: {new Date(conn.last_synced_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                            ) : (
                              <span>Awaiting sync</span>
                            )}
                            {daysLeft !== null && (
                              <span className={cn('inline-flex items-center gap-1', isExpiringSoon ? 'text-chart-4 font-semibold' : 'text-muted-foreground')}>
                                <Clock className="w-3 h-3" />
                                {daysLeft === 0 ? 'Consent expired' : `${daysLeft}d left`}
                              </span>
                            )}
                            {conn.backfill_complete ? (
                              <span>History imported</span>
                            ) : conn.last_synced_at ? (
                              <span>Importing history</span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => connectTrueLayer({ newTab: true, connectionId: conn.id })}
                          disabled={isConnectingTrueLayer}
                          className={cn(
                            'h-8 px-2 text-xs font-sans hover:bg-muted/40',
                            daysLeft === 0 || isExpiringSoon ? 'text-chart-4 font-semibold' : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          <RefreshCw className="w-3 h-3 mr-1" />
                          Reconnect
                          <span className="sr-only"> {providerName} (opens in a new tab)</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => askDelete({
                            name: conn.provider_name,
                            onConfirm: () => disconnectTrueLayer(conn.id),
                          })}
                          className="h-8 px-2 text-xs font-sans text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="w-3 h-3 mr-1" />
                          Disconnect
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Button
                  onClick={() => connectTrueLayer({ newTab: true })}
                  disabled={isConnectingTrueLayer}
                  variant="outline"
                  className="rounded-xl gap-2 text-xs h-9 px-3 font-sans"
                >
                  {isConnectingTrueLayer ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Connect another bank
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <BankSyncStatus
                    status={trueLayerStatus}
                    isSyncing={isSyncingTrueLayer}
                    syncAvailableAt={syncAvailableAt}
                    onSync={syncTrueLayer}
                    className="h-9"
                  />
                  <Button
                    onClick={syncTrueLayer}
                    disabled={isSyncingTrueLayer || syncAvailableAt !== null}
                    className="rounded-xl bg-primary text-primary-foreground gap-2 font-semibold text-xs h-9 px-4 font-sans"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', isSyncingTrueLayer && 'animate-spin')} />
                    {isSyncingTrueLayer
                      ? 'Syncing…'
                      : syncAvailableAt !== null
                        ? <CooldownCountdown until={syncAvailableAt} />
                        : 'Sync all banks'}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                Connect your UK banks via TrueLayer to fetch balances and transactions automatically.
              </p>
              <Button
                onClick={() => connectTrueLayer()}
                disabled={isConnectingTrueLayer}
                className="rounded-xl bg-primary text-primary-foreground gap-2 font-semibold text-xs h-9 px-4 font-sans shrink-0"
              >
                {isConnectingTrueLayer ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Connecting…
                  </>
                ) : (
                  <>
                    Connect bank
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </>
                )}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG: Add Account */}
      <Dialog open={isAddAccountOpen} onOpenChange={open => { if (!open && !savingAccount) closeAddAccount(); }}>
        <DialogContent className="sm:rounded-lg border border-border/40 bg-card max-w-sm font-mono shadow-none">
          <DialogHeader>
            <DialogTitle className="text-sm uppercase tracking-wider font-mono font-semibold text-foreground">Add Bank Account</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground font-mono">Add a new personal bank account or credit card.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddAccount} className="space-y-4 py-2">
            <div className="space-y-1">
              <Label htmlFor="acc-name" className="text-xs font-mono text-muted-foreground">Account Name</Label>
              <Input
                id="acc-name"
                placeholder="e.g. Chase Saver"
                value={newAccount.name}
                onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-type" className="text-xs font-mono text-muted-foreground">Account Type</Label>
              <Select
                value={newAccount.type}
                onValueChange={(val) => setNewAccount({ ...newAccount, type: val as BankAccount['type'] })}
              >
                <SelectTrigger id="acc-type" className="bg-background/50 border border-border/40 rounded-lg h-9 text-xs font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-lg border border-border/40 bg-popover text-xs font-mono">
                  <SelectItem value="checking">Checking</SelectItem>
                  <SelectItem value="savings">Savings</SelectItem>
                  <SelectItem value="credit">Credit Card</SelectItem>
                  <SelectItem value="investment">Investment</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-issuer" className="text-xs font-mono text-muted-foreground">Issuer / Bank</Label>
              <Input
                id="acc-issuer"
                placeholder="e.g. Chase Bank"
                value={newAccount.issuer}
                onChange={(e) => setNewAccount({ ...newAccount, issuer: e.target.value })}
                className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-balance" className="text-xs font-mono text-muted-foreground">
                {newAccount.type === 'investment' ? 'Uninvested Cash Balance (£)' : 'Balance (£)'}
              </Label>
              <Input
                id="acc-balance"
                type="number"
                step="0.01"
                placeholder={newAccount.type === 'investment' ? 'e.g. 250.00 cash not invested' : 'e.g. 5200 (Use negative for credit balance)'}
                value={newAccount.balance}
                onChange={(e) => setNewAccount({ ...newAccount, balance: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
                className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                required
              />
              {newAccount.type === 'investment' && (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Cash only here; positions go in Investments.
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-fee" className="text-xs font-mono text-muted-foreground">Annual Fee (£)</Label>
              <Input
                id="acc-fee"
                type="number"
                placeholder="e.g. 195"
                value={newAccount.annualFee}
                onChange={(e) => setNewAccount({ ...newAccount, annualFee: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
                className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
              />
            </div>
            {newAccount.type === 'credit' && (
              <div className="space-y-1">
                <Label htmlFor="acc-limit" className="text-xs font-mono text-muted-foreground">Credit Limit (£)</Label>
                <Input
                  id="acc-limit"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Leave blank if unknown"
                  value={newAccount.creditLimit ?? ''}
                  onChange={(e) => setNewAccount({ ...newAccount, creditLimit: parseCreditLimit(e.target.value) })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                />
              </div>
            )}
            {hasRate(newAccount.type) && (
              <div className="space-y-1">
                <Label htmlFor="acc-rate" className="text-xs font-mono text-muted-foreground">Interest (AER %)</Label>
                <Input
                  id="acc-rate"
                  inputMode="decimal"
                  placeholder="4.5"
                  value={newRateText}
                  onChange={(e) => setNewRateText(e.target.value)}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="acc-opened" className="text-xs font-mono text-muted-foreground">Opened Date (optional)</Label>
              <Input
                id="acc-opened"
                type="date"
                value={newAccount.openedOn || ''}
                onChange={(e) => setNewAccount({ ...newAccount, openedOn: e.target.value || null })}
                className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-use" className="text-xs font-mono text-muted-foreground">Primary Use Case</Label>
              <Input
                id="acc-use"
                placeholder="e.g. Salary deposits, tech purchases"
                value={newAccount.useCase}
                onChange={(e) => setNewAccount({ ...newAccount, useCase: e.target.value })}
                className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="acc-emoji" className="text-xs font-mono text-muted-foreground">Emoji Icon</Label>
                <Input
                  id="acc-emoji"
                  placeholder="e.g. 🏦"
                  value={newAccount.emoji || ''}
                  onChange={(e) => setNewAccount({ ...newAccount, emoji: e.target.value })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-center text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="acc-color" className="text-xs font-mono text-muted-foreground">Accent Color</Label>
                <div className="flex gap-2">
                  <Input
                    id="acc-color"
                    type="color"
                    value={newAccount.color || 'hsl(var(--muted-foreground))'}
                    onChange={(e) => setNewAccount({ ...newAccount, color: e.target.value })}
                    className="rounded-lg h-9 w-12 border border-border/40 bg-background/50 p-1 cursor-pointer"
                  />
                  <Input
                    type="text"
                    value={newAccount.color || 'hsl(var(--muted-foreground))'}
                    onChange={(e) => setNewAccount({ ...newAccount, color: e.target.value })}
                    className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs uppercase flex-1"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="pt-4 gap-2 sm:gap-0">
              <Button variant="outline" type="button" disabled={savingAccount} onClick={closeAddAccount} className="rounded-lg h-9 px-4 text-xs font-mono border-border/40">Cancel</Button>
              <Button type="submit" disabled={savingAccount} className="rounded-lg h-9 px-4 text-xs font-mono bg-primary text-primary-foreground">Save Account</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG: Edit Account */}
      <Dialog open={isEditAccountOpen} onOpenChange={setIsEditAccountOpen}>
        <DialogContent className="sm:rounded-lg border border-border/40 bg-card max-w-sm font-mono shadow-none">
          <DialogHeader>
            <DialogTitle className="text-sm uppercase tracking-wider font-mono font-semibold text-foreground">Edit Account</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground font-mono">Update account metrics.</DialogDescription>
          </DialogHeader>
          {activeAccount && (
            <form onSubmit={handleEditAccount} className="space-y-4 py-2">
              <div className="space-y-1">
                <Label htmlFor="edit-acc-name" className="text-xs font-mono text-muted-foreground">Account Name</Label>
                <Input
                  id="edit-acc-name"
                  value={activeAccount.name}
                  onChange={(e) => setActiveAccount({ ...activeAccount, name: e.target.value })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-sort" className="text-xs font-mono text-muted-foreground">Sort Code</Label>
                  <Input
                    id="edit-acc-sort"
                    inputMode="numeric"
                    autoComplete="off"
                    pattern="\d{6}"
                    title="Six digits"
                    placeholder="123456"
                    value={activeAccount.sortCode ?? ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, sortCode: e.target.value.replace(/\D/g, '').slice(0, 6) || null })}
                    className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-last4" className="text-xs font-mono text-muted-foreground">Account / Card Last 4</Label>
                  <Input
                    id="edit-acc-last4"
                    inputMode="numeric"
                    autoComplete="off"
                    pattern="\d{4}"
                    title="Last four digits"
                    placeholder="1234"
                    value={activeAccount.accountNumberLast4 ?? ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, accountNumberLast4: e.target.value.replace(/\D/g, '').slice(-4) || null })}
                    className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-balance" className="text-xs font-mono text-muted-foreground">
                  {activeAccount.type === 'investment' ? 'Uninvested Cash Balance (£)' : 'Balance (£)'}
                </Label>
                <Input
                  id="edit-acc-balance"
                  type="number"
                  step="0.01"
                  value={activeAccount.balance}
                  onChange={(e) => setActiveAccount({ ...activeAccount, balance: parseFloat(e.target.value) || 0 })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                  required
                />
                {activeAccount.type === 'investment' && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Cash only here; positions go in Investments.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-fee" className="text-xs font-mono text-muted-foreground">Annual Fee (£)</Label>
                <Input
                  id="edit-acc-fee"
                  type="number"
                  value={activeAccount.annualFee}
                  onChange={(e) => setActiveAccount({ ...activeAccount, annualFee: parseFloat(e.target.value) || 0 })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                />
              </div>
              {activeAccount.type === 'credit' && (
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-limit" className="text-xs font-mono text-muted-foreground">Credit Limit (£)</Label>
                  <Input
                    id="edit-acc-limit"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Leave blank if unknown"
                    value={activeAccount.creditLimit ?? ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, creditLimit: parseCreditLimit(e.target.value) })}
                    className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                  />
                </div>
              )}
              {hasRate(activeAccount.type) && (
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-rate" className="text-xs font-mono text-muted-foreground">Interest (AER %)</Label>
                  <Input
                    id="edit-acc-rate"
                    inputMode="decimal"
                    placeholder="4.5"
                    value={editRateText}
                    onChange={(e) => setEditRateText(e.target.value)}
                    className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="edit-acc-opened" className="text-xs font-mono text-muted-foreground">Opened Date (optional)</Label>
                <Input
                  id="edit-acc-opened"
                  type="date"
                  value={activeAccount.openedOn || ''}
                  onChange={(e) => setActiveAccount({ ...activeAccount, openedOn: e.target.value || null })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-closed" className="text-xs font-mono text-muted-foreground">Closed Date (hides account, keeps history)</Label>
                <Input
                  id="edit-acc-closed"
                  type="date"
                  value={activeAccount.closedOn || ''}
                  onChange={(e) => setActiveAccount({ ...activeAccount, closedOn: e.target.value || null })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-use" className="text-xs font-mono text-muted-foreground">Primary Use Case</Label>
                <Input
                  id="edit-acc-use"
                  value={activeAccount.useCase || ''}
                  onChange={(e) => setActiveAccount({ ...activeAccount, useCase: e.target.value })}
                  className="rounded-lg h-9 border border-border/40 bg-background/50 text-xs font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-emoji" className="text-xs font-mono text-muted-foreground">Emoji Icon</Label>
                  <Input
                    id="edit-acc-emoji"
                    placeholder="e.g. 🏦"
                    value={activeAccount.emoji || ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, emoji: e.target.value })}
                    className="rounded-lg h-9 border border-border/40 bg-background/50 text-center text-sm font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-color" className="text-xs font-mono text-muted-foreground">Accent Color</Label>
                  <div className="flex gap-2">
                    <Input
                      id="edit-acc-color"
                      type="color"
                      value={activeAccount.color || 'hsl(var(--muted-foreground))'}
                      onChange={(e) => setActiveAccount({ ...activeAccount, color: e.target.value })}
                      className="rounded-lg h-9 w-12 border border-border/40 bg-background/50 p-1 cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={activeAccount.color || 'hsl(var(--muted-foreground))'}
                      onChange={(e) => setActiveAccount({ ...activeAccount, color: e.target.value })}
                      className="rounded-lg h-9 border border-border/40 bg-background/50 font-mono text-xs uppercase flex-1"
                    />
                  </div>
                </div>
              </div>
              <DialogFooter className="pt-4 gap-2 sm:gap-0">
                <Button variant="outline" type="button" onClick={() => setIsEditAccountOpen(false)} className="rounded-lg h-9 px-4 text-xs font-mono border-border/40">Cancel</Button>
                <Button type="submit" disabled={savingAccount} className="rounded-lg h-9 px-4 text-xs font-mono bg-primary text-primary-foreground">Save Changes</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      {deleteDialog}
    </>
  );
}
