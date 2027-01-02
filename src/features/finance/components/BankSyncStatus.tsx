/**
 * Bank sync status: when each bank last synced, the run history, and any
 * nightly run that never landed.
 *
 * The nightly pg_cron job is otherwise invisible -- the banks' last-synced
 * times move on a manual press too -- so this is where to check it is still
 * doing its job. The Transactions tab and Wealth both show it; the host owns
 * the `useTrueLayer` state and passes it in, so opening this costs no second
 * connection check.
 */

import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Timer, XCircle } from '@/components/ui/icons';
import { SyncHistoryIcon } from '@/components/shared/SyncHistoryIcon';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Tracker } from './tracker';
import { cn } from '@/lib/utils';
import { formatRelativeTime } from '@/lib/format-date';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import type { TrueLayerStatus } from '../finance-types';
import { buildBankSyncHistory, nextScheduledSync, type BankSyncHistoryEntry } from '../bank-sync-history';
import { useBankSyncLog } from '../useBankSyncLog';

/** A consent this close to expiry is worth renewing before a nightly run fails on it. */
const CONSENT_WARNING_DAYS = 14;

interface BankSyncStatusProps {
  status: TrueLayerStatus | null;
  isSyncing: boolean;
  /** The last sync from this page broke off, which the history cannot show when the server was never reached. */
  unfinished: boolean;
  syncAvailableAt: number | null;
  onSync: () => void;
  className?: string;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today 18:57", "Yesterday 05:00", "22 Sep 05:00" -- short enough for one row. */
const formatRunTime = (iso: string, now: Date) => {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysAgo = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (daysAgo === 0) return `Today ${time}`;
  if (daysAgo === 1) return `Yesterday ${time}`;
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${time}`;
};

/* One short phrase per run; the banks are listed above, so the row only says
   what changed. Bank count and duration stay on hover. */
const runSummary = (entry: BankSyncHistoryEntry) => {
  if (entry.status === 'missed') return 'No run recorded';
  if (entry.status === 'error' && entry.error_message) return entry.error_message;
  return `${entry.transactions_new} new`;
};

const runDetail = (entry: BankSyncHistoryEntry) =>
  entry.status === 'missed'
    ? 'The nightly sync left no record for this night'
    : `${entry.connections_synced} bank${entry.connections_synced === 1 ? '' : 's'} · ${entry.transactions_synced} transactions read · ${(entry.duration_ms / 1000).toFixed(1)}s`;

export function BankSyncStatus({ status, isSyncing, unfinished, syncAvailableAt, onSync, className }: BankSyncStatusProps) {
  const [open, setOpen] = useState(false);
  // Reset on each open, so "missed" and "next sync" reflect when the card
  // was looked at rather than when the page loaded.
  const [now, setNow] = useState(() => new Date());
  const connections = useMemo(() => status?.connections ?? [], [status]);
  const { data: rows = [], isError } = useBankSyncLog(connections.length > 0);
  const history = useMemo(() => buildBankSyncHistory(rows, now), [rows, now]);

  const handleOpenChange = (next: boolean) => {
    if (next) setNow(new Date());
    setOpen(next);
  };

  if (connections.length === 0) return null;

  const lastSynced = connections.reduce<string | null>(
    (newest, connection) =>
      connection.last_synced_at && (!newest || connection.last_synced_at > newest) ? connection.last_synced_at : newest,
    null,
  );
  // The newest run, and separately the newest nightly one: a manual press
  // every morning must not hide a nightly job that has stopped. An old failure
  // since fixed is history and raises nothing.
  const latest = history[0];
  const latestNightly = history.find(entry => entry.trigger === 'scheduled');
  const needsAttention = unfinished || [latest, latestNightly].some(entry => entry !== undefined && entry.status !== 'success');

  const triggerButton = (
    <Button
      variant="outline"
      size="sm"
      className={cn('border-transparent bg-card text-xs shadow-card', className)}
      aria-label={needsAttention ? 'Bank sync status, last run needs attention' : 'Bank sync status'}
    >
      <SyncHistoryIcon spinning={isSyncing} className="h-3.5 w-3.5" />
      <span>{isSyncing ? 'Syncing…' : lastSynced ? `Synced ${formatRelativeTime(lastSynced)}` : 'Not synced'}</span>
      {needsAttention && <span className="h-2 w-2 rounded-full bg-destructive" />}
    </Button>
  );

  const panelBody = (
    <>
        <SheetTitle>Bank sync</SheetTitle>
        <Button
          variant="secondary"
          onClick={onSync}
          // The server refuses inside its cooldown whatever the button
          // says; disabling it only tells you before you ask.
          disabled={isSyncing || syncAvailableAt !== null}
          className="self-start"
        >
          <RefreshCw className={cn(isSyncing && 'animate-spin')} aria-hidden="true" />
          {isSyncing
            ? 'Syncing…'
            : syncAvailableAt !== null
              ? <CooldownCountdown until={syncAvailableAt} />
              : 'Sync now'}
        </Button>
        {unfinished && <p className="text-xs text-destructive">The last sync did not finish.</p>}

        <ul className="shrink-0 space-y-1" aria-label="Banks">
          {connections.map(connection => {
            const consentEnds = connection.consent_expires_at ? new Date(connection.consent_expires_at) : null;
            const consentSoon = consentEnds !== null
              && consentEnds.getTime() - now.getTime() < CONSENT_WARNING_DAYS * 24 * 60 * 60 * 1000;
            return (
              <li key={connection.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-foreground">{connection.provider_name}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                  {consentSoon && (
                    <span className="text-destructive">
                      {consentEnds.getTime() < now.getTime()
                        ? 'Consent expired'
                        : `Consent ends ${consentEnds.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`}
                    </span>
                  )}
                  <span>{connection.last_synced_at ? formatRelativeTime(connection.last_synced_at, now.getTime()) : 'Never'}</span>
                </span>
              </li>
            );
          })}
        </ul>

        <div className="space-y-2 border-t border-border pt-4">
          {isError ? (
            <p className="py-2 text-center text-xs text-muted-foreground">Could not load sync history</p>
          ) : history.length === 0 ? (
            <p className="py-2 text-center text-xs text-muted-foreground">No runs logged yet</p>
          ) : (
            <>
              <Tracker
                ariaLabel="Recent bank sync runs"
                className="h-3.5 pb-1"
                data={history
                  .slice(0, 14)
                  .reverse()
                  .map(entry => ({
                    key: entry.id,
                    tone:
                      entry.status === 'missed' || entry.status === 'error'
                        ? 'error'
                        : entry.status === 'partial'
                          ? 'warn'
                          : 'ok',
                    label: `${formatRunTime(entry.synced_at, now)} — ${runSummary(entry)}`,
                  }))}
              />
              <ul className="space-y-2" aria-label="Sync history">
              {history.map(entry => {
                const failed = entry.status === 'missed' || entry.status === 'error';
                const failedBanks = entry.banks.filter(bank => bank.status === 'failed');
                return (
                  <li
                    key={entry.id}
                    title={runDetail(entry)}
                    className={cn(
                      'rounded-xl px-3 py-2 text-xs',
                      failed
                        ? 'bg-destructive/10'
                        : entry.status === 'partial'
                          ? 'bg-chart-4/10'
                          : 'bg-well',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        {failed ? (
                          <XCircle className="h-3 w-3 shrink-0 text-destructive" />
                        ) : entry.status === 'partial' ? (
                          <AlertTriangle className="h-3 w-3 shrink-0 text-chart-4" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                        )}
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 text-xs font-semibold',
                            failed ? 'border border-destructive/40 text-destructive' : 'bg-secondary text-muted-foreground',
                          )}
                        >
                          {entry.status === 'missed' ? 'Missed' : entry.trigger === 'scheduled' ? 'Nightly' : 'Manual'}
                        </span>
                        <span className={cn('truncate', failed ? 'text-destructive' : 'text-muted-foreground')}>
                          {runSummary(entry)}
                        </span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                        {formatRunTime(entry.synced_at, now)}
                      </span>
                    </div>
                    {failedBanks.length > 0 && (
                      <ul className="mt-1 space-y-1 pl-5 text-xs text-muted-foreground">
                        {failedBanks.map((bank, index) => (
                          <li key={`${bank.name}-${index}`}>
                            <span className="text-foreground">{bank.name}</span>: {bank.error ?? 'Sync failed'}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
              </ul>
            </>
          )}
        </div>

        <p className="shrink-0 flex items-center gap-1 border-t border-border pt-4 text-xs text-muted-foreground">
          <Timer className="h-3 w-3" />
          Next nightly sync{' '}
          {nextScheduledSync(now).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
        </p>
    </>
  );

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>{triggerButton}</SheetTrigger>
      <PillCardContent aria-describedby={undefined} className="max-w-sm">{panelBody}</PillCardContent>
    </Sheet>
  );
}
