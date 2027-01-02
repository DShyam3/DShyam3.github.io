import React, { useMemo, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useFinanceData } from '../FinanceDataContext';
import { useAskedToAdd } from '../next/add/useAskedToAdd';
import { editedFields } from '../save-safety';
import { useTrueLayer } from '../useTrueLayer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet } from '@/components/ui/sheet';
import { BankAccount } from '@/features/finance/finance-types';
import { sanitizeBankAccounts } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import { formatRelativeTime } from '@/lib/format-date';
import { accountWorth, bankOf, groupByBank } from '@/lib/finance/bank-groups';
import { toISODate } from '@/lib/finance/dates';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { bankLink, filesByBank, followedAccounts, lastPayments, linksByBank, plural } from '../next/accounts/accounts-model';
import { BankList } from '../next/accounts/BankList';
import { useSaveAccounts } from '../next/accounts/useSaveAccounts';
import { CashStrip } from '../next/accounts/CashStrip';
import { CARD } from '../next/ui';
import { AccountForm } from './AccountForm';
import { AccountInspector } from './AccountInspector';
import { BankLogo } from './BankLogo';
import { BankSyncStatus } from './BankSyncStatus';
import { ArrowUpRight, Clock, Loader2, Plus, RefreshCw, Trash2 } from '@/components/ui/icons';

/** Every account under its bank, the bank connections, and the forms that add and change an account. */
export default function BankAccountsSection() {
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const {
    bankAccounts,
    investmentHoldings,
    deleteFinanceRows,
    setBankAccounts,
    fetchSupabaseData,
    refreshAfterBankSync,
    unloaded,
    mockTransactions,
  } = useFinanceData();
  const { saveAccounts, savingAccount } = useSaveAccounts();

  const {
    trueLayerStatus,
    isSyncingTrueLayer,
    syncFailed,
    syncAvailableAt,
    isConnectingTrueLayer,
    connectTrueLayer,
    disconnectTrueLayer,
    syncTrueLayer,
  } = useTrueLayer(refreshAfterBankSync);

  /** The account card: one being added, one being changed as it was when opened, or shut. */
  const [form, setForm] = useState<'new' | BankAccount | null>(null);
  useAskedToAdd(() => setForm('new'));
  const [isConnectionsOpen, setIsConnectionsOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  /** Where focus goes when the row that opened a card has left the page. */
  const addButton = React.useRef<HTMLButtonElement>(null);
  const draftId = React.useRef<string | null>(null);
  const closeForm = () => { draftId.current = null; setForm(null); };
  const saveForm = async (typed: Omit<BankAccount, 'id'>) => {
    if (form === 'new') {
      const created = sanitizeBankAccounts([{ ...typed, id: draftId.current ??= 'a_' + crypto.randomUUID() }])[0]!;
      if (!(await saveAccounts([...bankAccounts.filter(a => a.id !== created.id), created]))) return;
      toast({ title: 'Account added', description: created.name });
    } else if (form) {
      if (!bankAccounts.some(a => a.id === form.id)) {
        toast({ title: 'Account no longer available', variant: 'destructive' });
        return;
      }
      // Only what was changed in the card, applied to the account as it is now:
      // a bank sync since it opened may have moved the balance.
      const changed = editedFields(form, { ...typed, id: form.id });
      if (!(await saveAccounts(bankAccounts.map(a => a.id === form.id ? { ...a, ...changed } : a)))) return;
      toast({ title: 'Account saved' });
    }
    closeForm();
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

  const closed = useMemo(() => bankAccounts.filter(a => a.closedOn).map(a => accountWorth(a, investmentHoldings)), [bankAccounts, investmentHoldings]);
  const banks = useMemo(() => groupByBank(bankAccounts.filter(a => !a.closedOn), investmentHoldings), [bankAccounts, investmentHoldings]);
  const followed = useMemo(() => followedAccounts(bankAccounts, mockTransactions), [bankAccounts, mockTransactions]);
  const today = toISODate(new Date());
  const last = useMemo(() => (unloaded.includes('transactions') ? null : lastPayments(mockTransactions, today)), [unloaded, mockTransactions, today]);
  const sharesKnown = !unloaded.includes('investment_holdings');
  const files = useMemo(() => filesByBank(bankAccounts, last), [bankAccounts, last]);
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
  // A sync writes back the keys it started with, which could undo a renewal that finished meanwhile.
  const linkBusy = isConnectingTrueLayer || isSyncingTrueLayer;
  const renew = (connectionId: string) => { void connectTrueLayer({ newTab: true, connectionId }); };

  return (
    <>
      <section aria-label="Accounts" className={cn(CARD, 'min-w-0 px-4 pb-2 pt-4 [container-type:inline-size] sm:px-6')}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">Accounts</h2>
          {/* Between the title and the buttons where there is room, else a line of its own under them. */}
          {bankAccounts.length > 0 && <CashStrip className="order-last w-full max-w-md py-2 [@container(min-width:46rem)]:order-none [@container(min-width:46rem)]:w-96 [@container(min-width:46rem)]:py-0" />}
          <div className="flex flex-wrap items-center gap-2">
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
            <Button ref={addButton} onClick={() => setForm('new')}><Plus aria-hidden="true" />Add<span className="sr-only"> an account</span></Button>
          </div>
        </div>

        {bankAccounts.length === 0 && (
          <p className="py-4 text-sm text-muted-foreground">
            {unloaded.includes('bank_accounts') ? 'Your accounts did not load. Reload to try again.' : 'No accounts yet. Connect a bank, or add one by hand.'}
          </p>
        )}
        <BankList banks={banks} closed={closed} looseShares={looseShares} links={links} feeds={{ linksKnown: trueLayerStatus !== null, followed, last, sharesKnown, files, today }} onOpen={setOpenId} onRenew={renew} renewing={linkBusy} />
      </section>

      <AccountInspector
        account={opened}
        link={opened && links.get(bankOf(opened.issuer || opened.name).key)}
        linksKnown={trueLayerStatus !== null}
        followed={opened !== undefined && followed.has(opened.id)}
        last={opened && last?.get(opened.id)}
        lastKnown={last !== null}
        sharesKnown={sharesKnown}
        files={files}
        onRenew={renew}
        renewing={linkBusy}
        saving={savingAccount}
        focusIfGone={() => addButton.current}
        onClose={() => setOpenId(null)}
        onEdit={setForm}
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
                    <div key={conn.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 gap-4 hover:bg-muted/60 transition-colors">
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
                          disabled={linkBusy}
                          className={cn(
                            'h-8 px-2 text-xs hover:bg-muted/40',
                            state !== 'ok' ? 'text-chart-4 font-semibold' : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          <RefreshCw className="w-3 h-3" />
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
                          <Trash2 className="w-3 h-3" />
                          Disconnect
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-2">
                <Button
                  onClick={() => connectTrueLayer({ newTab: true })}
                  disabled={linkBusy}
                  variant="outline"
                >
                  {isConnectingTrueLayer ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Connect another bank
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <BankSyncStatus
                    status={trueLayerStatus}
                    isSyncing={isSyncingTrueLayer}
                    unfinished={syncFailed}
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
                disabled={linkBusy}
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

      <Sheet open={form !== null} onOpenChange={open => { if (!open && !savingAccount) closeForm(); }}>
        <PillCardContent aria-describedby={undefined}>
          {form && (
            <AccountForm
              account={form === 'new' ? undefined : form}
              fromBank={form !== 'new' && form.id.startsWith('tl_') && (links.get(bankOf(form.issuer || form.name).key)?.state ?? 'stopped') !== 'stopped'}
              saving={savingAccount}
              onSave={typed => { void saveForm(typed); }}
              onClose={closeForm}
            />
          )}
        </PillCardContent>
      </Sheet>
      {deleteDialog}
    </>
  );
}
