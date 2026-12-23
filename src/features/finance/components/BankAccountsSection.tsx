import React, { useMemo, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useFinanceData } from '../FinanceDataContext';
import { useAskedToAdd } from '../next/add/useAskedToAdd';
import { editedFields } from '../save-safety';
import { useTrueLayer } from '../useTrueLayer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BankAccount } from '@/features/finance/finance-types';
import { getAccountDefaultColor, getAccountDefaultEmoji } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import { formatRelativeTime } from '@/lib/format-date';
import { accountWorth, bankOf, groupByBank } from '@/lib/finance/bank-groups';
import { toISODate } from '@/lib/finance/dates';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { bankLink, linksByBank, plural } from '../next/accounts/accounts-model';
import { BankList } from '../next/accounts/BankList';
import { CARD } from '../next/ui';
import { AccountInspector } from './AccountInspector';
import { BankLogo } from './BankLogo';
import { BankSyncStatus } from './BankSyncStatus';
import { ArrowUpRight, Clock, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';

/** Every account under its bank, the bank connections, and the forms that add and change an account. */
export default function BankAccountsSection() {
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const {
    bankAccounts,
    investmentHoldings,
    currentLoadGenerations,
    saveDataToSupabase,
    deleteFinanceRows,
    setBankAccounts,
    fetchSupabaseData,
    refreshAfterBankSync,
    unloaded,
  } = useFinanceData();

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
  useAskedToAdd(() => setIsAddAccountOpen(true));
  const [isEditAccountOpen, setIsEditAccountOpen] = useState(false);
  const [isConnectionsOpen, setIsConnectionsOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  /** Where focus goes when the row that opened a card has left the page. */
  const addButton = React.useRef<HTMLButtonElement>(null);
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
    // A failed delete reloads the account, and its card must not open again by itself.
    setOpenId(null);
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
      returnFocusTo: () => addButton.current,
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

  const openEdit = (account: BankAccount) => {
    setActiveAccount(account);
    setEditBase(account);
    setEditRateText(account.interestRate == null ? '' : String(account.interestRate));
    setIsEditAccountOpen(true);
  };

  const closed = useMemo(() => bankAccounts.filter(a => a.closedOn).map(a => accountWorth(a, investmentHoldings)), [bankAccounts, investmentHoldings]);
  const banks = useMemo(() => groupByBank(bankAccounts.filter(a => !a.closedOn), investmentHoldings), [bankAccounts, investmentHoldings]);
  const looseShares = useMemo(() => {
    // With no accounts read, every share would look loose.
    if (unloaded.includes('bank_accounts')) return 0;
    const ids = new Set(bankAccounts.map(a => a.id));
    return holdingsMarketValue(investmentHoldings.filter(h => !h.accountId || !ids.has(h.accountId)));
  }, [bankAccounts, investmentHoldings, unloaded]);

  const connections = trueLayerStatus?.connections ?? [];
  const hasConnections = Boolean(trueLayerStatus?.connected && connections.length > 0);
  const now = Date.now();
  const links = linksByBank(connections, now);
  const needYou = [...links.values()].filter(link => link.state !== 'ok').length;
  const lastSynced = connections.map(c => c.last_synced_at ?? '').sort().at(-1);
  const synced = isSyncingTrueLayer ? 'Syncing…' : lastSynced ? formatRelativeTime(lastSynced, now) : 'Not synced';
  const connectionsLabel = `Bank connections, ${lastSynced && !isSyncingTrueLayer ? `synced ${synced}` : synced}${needYou > 0 ? `, ${plural(needYou, 'bank')} to reconnect or renew` : ''}`;

  const opened = bankAccounts.find(a => a.id === openId);
  const renew = (connectionId: string) => { void connectTrueLayer({ newTab: true, connectionId }); };

  return (
    <>
      <section aria-label="Accounts" className={cn(CARD, 'min-w-0 px-4 pb-2 pt-4 [container-type:inline-size] sm:px-5')}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">Accounts</h2>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              className="whitespace-nowrap"
              aria-label={hasConnections ? connectionsLabel : undefined}
              onClick={() => setIsConnectionsOpen(true)}
            >
              <RefreshCw className={cn(isSyncingTrueLayer && 'animate-spin')} aria-hidden="true" />
              {hasConnections ? synced : 'Connect a bank'}
              {needYou > 0 && <span aria-hidden="true" className="size-2 rounded-full bg-chart-4" />}
            </Button>
            <Button ref={addButton} onClick={() => setIsAddAccountOpen(true)}><Plus aria-hidden="true" />Add<span className="sr-only"> an account</span></Button>
          </div>
        </div>

        {bankAccounts.length === 0 && (
          <p className="py-4 text-sm text-muted-foreground">
            {unloaded.includes('bank_accounts') ? 'Your accounts did not load. Reload to try again.' : 'No accounts yet. Connect a bank, or add one by hand.'}
          </p>
        )}
        <BankList banks={banks} closed={closed} looseShares={looseShares} links={links} onOpen={setOpenId} onRenew={renew} renewing={isConnectingTrueLayer} />
      </section>

      <AccountInspector
        account={opened}
        link={opened && links.get(bankOf(opened.issuer || opened.name).key)}
        onRenew={renew}
        renewing={isConnectingTrueLayer}
        saving={savingAccount}
        focusIfGone={() => addButton.current}
        onClose={() => setOpenId(null)}
        onEdit={openEdit}
        onToggleClosed={account => { void handleToggleClosedAccount(account); }}
        onDelete={handleDeleteAccount}
      />

      {/* DIALOG: TrueLayer Open Banking Connections */}
      <Dialog open={isConnectionsOpen} onOpenChange={setIsConnectionsOpen}>
        <PillCardContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Open Banking connections
            </DialogTitle>
            <DialogDescription>
              {hasConnections
                ? `${connections.length} ${connections.length === 1 ? 'bank' : 'banks'} linked via TrueLayer.`
                : 'Link your UK banks to sync balances and transactions automatically.'}
            </DialogDescription>
          </DialogHeader>

          {hasConnections ? (
            <div className="space-y-4">
              <div className="divide-y divide-border overflow-hidden">
                {connections.map(conn => {
                  const providerName = bankOf(conn.provider_name).name;
                  const { daysLeft, state } = bankLink(conn, now);

                  return (
                    <div key={conn.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 gap-3 hover:bg-muted/60 transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <BankLogo name={providerName} className="h-10 w-10" />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-foreground truncate">{providerName}</div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1">
                            {conn.last_synced_at ? (
                              <span>Synced: {new Date(conn.last_synced_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                            ) : (
                              <span>Awaiting sync</span>
                            )}
                            {daysLeft !== null && (
                              <span className={cn('inline-flex items-center gap-1', state !== 'ok' ? 'text-chart-4 font-semibold' : 'text-muted-foreground')}>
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
                            'h-8 px-2 text-xs hover:bg-muted/40',
                            state !== 'ok' ? 'text-chart-4 font-semibold' : 'text-muted-foreground hover:text-foreground',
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
                          className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10"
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
              <p className="text-xs text-muted-foreground leading-relaxed">
                Connect your UK banks via TrueLayer to fetch balances and transactions automatically.
              </p>
              <Button
                onClick={() => connectTrueLayer()}
                disabled={isConnectingTrueLayer}
                className="shrink-0"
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
        </PillCardContent>
      </Dialog>

      {/* DIALOG: Add Account */}
      <Dialog open={isAddAccountOpen} onOpenChange={open => { if (!open && !savingAccount) closeAddAccount(); }}>
        <PillCardContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Bank Account</DialogTitle>
            <DialogDescription>Add a new personal bank account or credit card.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddAccount} className="space-y-4 py-2">
            <div className="space-y-1">
              <Label htmlFor="acc-name" className="text-xs text-muted-foreground">Account Name</Label>
              <Input
                id="acc-name"
                placeholder="e.g. Chase Saver"
                value={newAccount.name}
                onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-type" className="text-xs text-muted-foreground">Account Type</Label>
              <Select
                value={newAccount.type}
                onValueChange={(val) => setNewAccount({ ...newAccount, type: val as BankAccount['type'] })}
              >
                <SelectTrigger id="acc-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="checking">Checking</SelectItem>
                  <SelectItem value="savings">Savings</SelectItem>
                  <SelectItem value="credit">Credit Card</SelectItem>
                  <SelectItem value="investment">Investment</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-issuer" className="text-xs text-muted-foreground">Issuer / Bank</Label>
              <Input
                id="acc-issuer"
                placeholder="e.g. Chase Bank"
                value={newAccount.issuer}
                onChange={(e) => setNewAccount({ ...newAccount, issuer: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-balance" className="text-xs text-muted-foreground">
                {newAccount.type === 'investment' ? 'Uninvested Cash Balance (£)' : 'Balance (£)'}
              </Label>
              <Input
                id="acc-balance"
                type="number"
                step="0.01"
                placeholder={newAccount.type === 'investment' ? 'e.g. 250.00 cash not invested' : 'e.g. 5200 (Use negative for credit balance)'}
                value={newAccount.balance}
                onChange={(e) => setNewAccount({ ...newAccount, balance: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
                required
              />
              {newAccount.type === 'investment' && (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Cash only here; positions go in Investments.
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-fee" className="text-xs text-muted-foreground">Annual Fee (£)</Label>
              <Input
                id="acc-fee"
                type="number"
                placeholder="e.g. 195"
                value={newAccount.annualFee}
                onChange={(e) => setNewAccount({ ...newAccount, annualFee: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
              />
            </div>
            {newAccount.type === 'credit' && (
              <div className="space-y-1">
                <Label htmlFor="acc-limit" className="text-xs text-muted-foreground">Credit Limit (£)</Label>
                <Input
                  id="acc-limit"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Leave blank if unknown"
                  value={newAccount.creditLimit ?? ''}
                  onChange={(e) => setNewAccount({ ...newAccount, creditLimit: parseCreditLimit(e.target.value) })}
                />
              </div>
            )}
            {hasRate(newAccount.type) && (
              <div className="space-y-1">
                <Label htmlFor="acc-rate" className="text-xs text-muted-foreground">Interest (AER %)</Label>
                <Input
                  id="acc-rate"
                  inputMode="decimal"
                  placeholder="4.5"
                  value={newRateText}
                  onChange={(e) => setNewRateText(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="acc-opened" className="text-xs text-muted-foreground">Opened Date (optional)</Label>
              <Input
                id="acc-opened"
                type="date"
                value={newAccount.openedOn || ''}
                onChange={(e) => setNewAccount({ ...newAccount, openedOn: e.target.value || null })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="acc-use" className="text-xs text-muted-foreground">Primary Use Case</Label>
              <Input
                id="acc-use"
                placeholder="e.g. Salary deposits, tech purchases"
                value={newAccount.useCase}
                onChange={(e) => setNewAccount({ ...newAccount, useCase: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="acc-emoji" className="text-xs text-muted-foreground">Emoji Icon</Label>
                <Input
                  id="acc-emoji"
                  placeholder="e.g. 🏦"
                  value={newAccount.emoji || ''}
                  onChange={(e) => setNewAccount({ ...newAccount, emoji: e.target.value })}
                  className="text-center"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="acc-color" className="text-xs text-muted-foreground">Accent Color</Label>
                <div className="flex gap-2">
                  <Input
                    id="acc-color"
                    type="color"
                    value={newAccount.color || 'hsl(var(--muted-foreground))'}
                    onChange={(e) => setNewAccount({ ...newAccount, color: e.target.value })}
                    className="w-12 p-1 cursor-pointer"
                  />
                  <Input
                    type="text"
                    value={newAccount.color || 'hsl(var(--muted-foreground))'}
                    onChange={(e) => setNewAccount({ ...newAccount, color: e.target.value })}
                    className="flex-1"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="pt-4">
              <Button variant="outline" type="button" disabled={savingAccount} onClick={closeAddAccount}>Cancel</Button>
              <Button type="submit" disabled={savingAccount}>Save Account</Button>
            </DialogFooter>
          </form>
        </PillCardContent>
      </Dialog>

      {/* DIALOG: Edit Account */}
      <Dialog open={isEditAccountOpen} onOpenChange={setIsEditAccountOpen}>
        <PillCardContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Account</DialogTitle>
            <DialogDescription>Update account metrics.</DialogDescription>
          </DialogHeader>
          {activeAccount && (
            <form onSubmit={handleEditAccount} className="space-y-4 py-2">
              <div className="space-y-1">
                <Label htmlFor="edit-acc-name" className="text-xs text-muted-foreground">Account Name</Label>
                <Input
                  id="edit-acc-name"
                  value={activeAccount.name}
                  onChange={(e) => setActiveAccount({ ...activeAccount, name: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-sort" className="text-xs text-muted-foreground">Sort Code</Label>
                  <Input
                    id="edit-acc-sort"
                    inputMode="numeric"
                    autoComplete="off"
                    pattern="\d{6}"
                    title="Six digits"
                    placeholder="123456"
                    value={activeAccount.sortCode ?? ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, sortCode: e.target.value.replace(/\D/g, '').slice(0, 6) || null })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-last4" className="text-xs text-muted-foreground">Account / Card Last 4</Label>
                  <Input
                    id="edit-acc-last4"
                    inputMode="numeric"
                    autoComplete="off"
                    pattern="\d{4}"
                    title="Last four digits"
                    placeholder="1234"
                    value={activeAccount.accountNumberLast4 ?? ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, accountNumberLast4: e.target.value.replace(/\D/g, '').slice(-4) || null })}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-balance" className="text-xs text-muted-foreground">
                  {activeAccount.type === 'investment' ? 'Uninvested Cash Balance (£)' : 'Balance (£)'}
                </Label>
                <Input
                  id="edit-acc-balance"
                  type="number"
                  step="0.01"
                  value={activeAccount.balance}
                  onChange={(e) => setActiveAccount({ ...activeAccount, balance: parseFloat(e.target.value) || 0 })}
                  required
                />
                {activeAccount.type === 'investment' && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Cash only here; positions go in Investments.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-fee" className="text-xs text-muted-foreground">Annual Fee (£)</Label>
                <Input
                  id="edit-acc-fee"
                  type="number"
                  value={activeAccount.annualFee}
                  onChange={(e) => setActiveAccount({ ...activeAccount, annualFee: parseFloat(e.target.value) || 0 })}
                />
              </div>
              {activeAccount.type === 'credit' && (
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-limit" className="text-xs text-muted-foreground">Credit Limit (£)</Label>
                  <Input
                    id="edit-acc-limit"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Leave blank if unknown"
                    value={activeAccount.creditLimit ?? ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, creditLimit: parseCreditLimit(e.target.value) })}
                  />
                </div>
              )}
              {hasRate(activeAccount.type) && (
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-rate" className="text-xs text-muted-foreground">Interest (AER %)</Label>
                  <Input
                    id="edit-acc-rate"
                    inputMode="decimal"
                    placeholder="4.5"
                    value={editRateText}
                    onChange={(e) => setEditRateText(e.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="edit-acc-opened" className="text-xs text-muted-foreground">Opened Date (optional)</Label>
                <Input
                  id="edit-acc-opened"
                  type="date"
                  value={activeAccount.openedOn || ''}
                  onChange={(e) => setActiveAccount({ ...activeAccount, openedOn: e.target.value || null })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-closed" className="text-xs text-muted-foreground">Closed Date (hides account, keeps history)</Label>
                <Input
                  id="edit-acc-closed"
                  type="date"
                  value={activeAccount.closedOn || ''}
                  onChange={(e) => setActiveAccount({ ...activeAccount, closedOn: e.target.value || null })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-acc-use" className="text-xs text-muted-foreground">Primary Use Case</Label>
                <Input
                  id="edit-acc-use"
                  value={activeAccount.useCase || ''}
                  onChange={(e) => setActiveAccount({ ...activeAccount, useCase: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-emoji" className="text-xs text-muted-foreground">Emoji Icon</Label>
                  <Input
                    id="edit-acc-emoji"
                    placeholder="e.g. 🏦"
                    value={activeAccount.emoji || ''}
                    onChange={(e) => setActiveAccount({ ...activeAccount, emoji: e.target.value })}
                    className="text-center"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit-acc-color" className="text-xs text-muted-foreground">Accent Color</Label>
                  <div className="flex gap-2">
                    <Input
                      id="edit-acc-color"
                      type="color"
                      value={activeAccount.color || 'hsl(var(--muted-foreground))'}
                      onChange={(e) => setActiveAccount({ ...activeAccount, color: e.target.value })}
                      className="w-12 p-1 cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={activeAccount.color || 'hsl(var(--muted-foreground))'}
                      onChange={(e) => setActiveAccount({ ...activeAccount, color: e.target.value })}
                      className="flex-1"
                    />
                  </div>
                </div>
              </div>
              <DialogFooter className="pt-4">
                <Button variant="outline" type="button" onClick={() => setIsEditAccountOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={savingAccount}>Save Changes</Button>
              </DialogFooter>
            </form>
          )}
        </PillCardContent>
      </Dialog>
      {deleteDialog}
    </>
  );
}
