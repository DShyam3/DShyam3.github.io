/**
 * The TrueLayer connection: status, connect, disconnect and sync.
 *
 * Both the Home and Wealth surfaces offer a "Sync Bank" control, so this was
 * the last thing keeping them tied to FinancePage (docs/finance/HISTORY.md 7.2c-i). As
 * a hook backed by a shared React Query entry, every mounted surface reads the
 * same cached connection status without firing duplicate `check_connection`
 * Edge Function calls on route or tab switches.
 *
 * `onSynced` is how a caller refreshes the ledger afterwards -- the provider's
 * fetch, in practice -- rather than this hook reaching back into it. The
 * latest one is called, not the one from when the sync started: that one is
 * bound to the profile shown then, and after a switch mid-sync it refused to
 * run, leaving the profile now shown on pre-sync rows.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useCooldown } from '@/hooks/useCooldown';
import type { TrueLayerStatus } from '@/features/finance/finance-types';
import {
  onTrueLayerLink,
  rememberTrueLayerConnectIntent,
  rememberTrueLayerOAuthState,
  TRUE_LAYER_CONNECT_PARAM,
  TRUE_LAYER_OAUTH_STATE_TTL_MS,
} from './truelayer-oauth';
import { BANK_SYNC_LOG_QUERY_KEY } from './useBankSyncLog';
import { MERCHANT_LOGOS_QUERY_KEY } from './useMerchantLogos';

/**
 * When this tab sent a bank link off to a tab of its own, or 0, so the ledger
 * is refreshed once when that link's first sync finishes, not once per
 * mounted instance. Module scope, because the instance that opened the tab
 * may have unmounted by then.
 */
let linkSentAt = 0;

/**
 * The sync this page is running. Module scope, as the cooldown is: one that starts by itself is begun by the
 * page, and the Accounts buttons have to say so too rather than offer another the server would refuse.
 */
let syncRun: { syncing: boolean; failed: boolean; lastSynced: string } = { syncing: false, failed: false, lastSynced: '' };
const syncRunListeners = new Set<() => void>();
const setSyncRun = (next: Partial<typeof syncRun>) => {
  syncRun = { ...syncRun, ...next };
  syncRunListeners.forEach(listener => listener());
};
const onSyncRun = (listener: () => void) => {
  syncRunListeners.add(listener);
  return () => { syncRunListeners.delete(listener); };
};

/** A refused call, carrying the server's `retry_after` when it sent one. */
class TrueLayerCallError extends Error {
  status: number;
  retryAfter?: number;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function callTrueLayerEdgeFunction(action: string, payload: Record<string, unknown> = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    throw new Error("User session not found. Please log in again.");
  }

  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/truelayer-sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session.access_token}`,
      'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({
      action,
      ...payload,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new TrueLayerCallError(
      data.error || `Server returned status ${response.status}`,
      response.status,
      typeof data.retry_after === 'number' ? data.retry_after : undefined,
    );
  }
  return data;
}

export const TRUELAYER_CONNECTION_QUERY_KEY = ['finance', 'truelayer-connection'] as const;

export const trueLayerConnectionQuery = queryOptions<TrueLayerStatus | null>({
  queryKey: TRUELAYER_CONNECTION_QUERY_KEY,
  staleTime: 10 * 60_000,
  // The site turns this off. A tab left open for days would say a bank has not synced when it has.
  refetchOnWindowFocus: true,
  queryFn: async () => {
    try {
      const data = await callTrueLayerEdgeFunction('check_connection');
      return (data ?? null) as TrueLayerStatus | null;
    } catch (err) {
      console.error('Error checking TrueLayer connection:', err);
      return null;
    }
  },
});

const newestSync = (status: TrueLayerStatus | null | undefined): string =>
  (status?.connections ?? []).reduce((newest, { last_synced_at: at }) => (at && at > newest ? at : newest), '');

export function useTrueLayer(onSynced: () => void | Promise<void>) {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const onSyncedRef = useRef(onSynced);
  onSyncedRef.current = onSynced;

  const { data: trueLayerStatus = null } = useQuery({
    ...trueLayerConnectionQuery,
    enabled: isAdmin,
  });

  const { syncing: isSyncingTrueLayer, failed: syncFailed } = useSyncExternalStore(onSyncRun, () => syncRun);
  // The server holds a cooldown between manual syncs; this is only so the
  // button can say when the next one is allowed.
  const { until: syncAvailableAt, start: startSyncCooldown } = useCooldown('truelayer-sync');

  const [isConnectingTrueLayer, setIsConnectingTrueLayer] = useState(false);

  const checkTrueLayerConnection = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: TRUELAYER_CONNECTION_QUERY_KEY });
  }, [queryClient]);

  // Every instance keeps its connection list current when a link lands in
  // another tab; the ledger is refreshed once, by whichever hears it first.
  useEffect(() => onTrueLayerLink(event => {
    void checkTrueLayerConnection();
    if (event === 'synced' && linkSentAt) {
      linkSentAt = 0;
      void onSyncedRef.current();
    }
  }), [checkTrueLayerConnection]);

  // A phone may pause this tab while the link runs in another, and a message
  // sent meanwhile is not promised to arrive, so coming back re-reads the
  // connections as well.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && linkSentAt) void checkTrueLayerConnection();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [checkTrueLayerConnection]);

  // A phone that locks drops the answer, not always the sync. Once the banks show one that came after, the break is
  // over, and the rows it brought are read by whichever instance sees it first. The two can arrive in either order.
  const newest = newestSync(trueLayerStatus);
  useEffect(() => {
    if (!syncRun.failed || newest <= syncRun.lastSynced) return;
    setSyncRun({ failed: false });
    void onSyncedRef.current();
  }, [newest, syncFailed]);

  /**
   * `newTab` runs the bank's consent in a tab of its own and leaves this one
   * where it was. The tab opens at `/finance?connect_bank=1` (or the id of the
   * connection `connectionId` renews), inside the
   * click, and fetches the auth URL itself (FinancePage), which it does only
   * when this tab has just noted the intent. Opened after an
   * await, the click's user activation has lapsed and Safari blocks it as a
   * popup; and filled in from here, iOS may pause this tab once the new one
   * takes the screen, leaving it blank. A blocked popup falls back to the
   * same tab rather than failing.
   */
  const connectTrueLayer = async ({ newTab = false, connectionId }: { newTab?: boolean; connectionId?: string } = {}) => {
    if (newTab) {
      rememberTrueLayerConnectIntent(window.localStorage);
      // The new tab learns which bank to renew from the address; `1` is a new bank.
      const target = encodeURIComponent(connectionId ?? '1');
      const tab = window.open(`${window.location.origin}/finance?${TRUE_LAYER_CONNECT_PARAM}=${target}`, '_blank');
      if (tab) {
        // The bank's pages, which the new tab goes on to, have no business
        // reaching back into this one.
        tab.opener = null;
        linkSentAt = Date.now();
        return;
      }
    }
    setIsConnectingTrueLayer(true);
    try {
      const redirectUri = `${window.location.origin}/finance`;
      const data = await callTrueLayerEdgeFunction('get_auth_url', {
        redirect_uri: redirectUri,
        ...(connectionId ? { connection_id: connectionId } : {}),
      });

      if (typeof data?.url !== 'string' || typeof data?.state !== 'string') {
        throw new Error('Failed to get auth URL');
      }

      rememberTrueLayerOAuthState(window.localStorage, data.state);
      window.location.href = data.url;
    } catch (err) {
      console.error('Error connecting to TrueLayer:', err);
      toast({
        title: "Connection Failed",
        description: (err instanceof Error ? err.message : '') || "Failed to initiate TrueLayer connection",
        variant: "destructive"
      });
    } finally {
      setIsConnectingTrueLayer(false);
    }
  };

  const disconnectTrueLayer = async (connectionId?: string) => {
    try {
      await callTrueLayerEdgeFunction('disconnect', connectionId ? { connection_id: connectionId } : {});
      toast({
        title: "Disconnected",
        description: connectionId ? "Bank connection removed." : "Bank connections removed.",
      });
      void checkTrueLayerConnection();
    } catch (err) {
      console.error('Error disconnecting TrueLayer:', err);
      toast({
        title: "Disconnection Failed",
        description: (err instanceof Error ? err.message : '') || "Failed to disconnect",
        variant: "destructive"
      });
    }
  };

  /**
   * Top the merchant-logo cache up after a sync.
   *
   * A sync is the only thing that introduces merchants, so it is the only
   * moment the cache can be out of date. Fire-and-forget and silent on
   * failure: a logo is decoration, every row already draws a monogram without
   * it, and a toast about a missing supermarket icon would be noise on top of
   * a sync the person actually asked for.
   */
  const refreshMerchantLogos = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/merchant-logo-cache`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({}),
      });
      if (response.ok) {
        void queryClient.invalidateQueries({ queryKey: MERCHANT_LOGOS_QUERY_KEY });
      }
    } catch (err) {
      console.error('Error refreshing merchant logos:', err);
    }
  };

  /** `quiet` is a sync nobody pressed for: the sync status says how it went, and no message pops up. */
  const runSync = async (quiet: boolean) => {
    if (syncRun.syncing) return;
    setSyncRun({ syncing: true, failed: false, lastSynced: newestSync(queryClient.getQueryData(TRUELAYER_CONNECTION_QUERY_KEY)) });
    let failed = false;
    try {
      const data = await callTrueLayerEdgeFunction('sync_transactions');
      startSyncCooldown(data.retry_after);

      const banksDesc = data.connections_synced > 1
        ? ` across ${data.connections_synced} banks`
        : '';
      if (!quiet) {
        toast({
          title: "Sync Completed",
          description: `Successfully synced ${data.synced_accounts} accounts and ${data.synced_transactions} transactions${banksDesc}.`,
        });
      }

      if (!quiet && data.errors?.length) {
        toast({
          title: "Partial Sync Warnings",
          description: data.errors.map((e: { provider: string; error: string }) => `${e.provider}: ${e.error}`).join('; '),
          variant: "destructive",
        });
      }

      await onSyncedRef.current();
      void refreshMerchantLogos();
    } catch (err) {
      console.error('Error syncing TrueLayer:', err);
      const refused = err instanceof TrueLayerCallError && err.status === 429;
      if (refused) startSyncCooldown(err.retryAfter);
      failed = !refused;
      if (!quiet) {
        toast({
          title: refused ? "Sync Not Run" : "Sync Failed",
          description: (err instanceof Error ? err.message : '') || "Failed to synchronize transactions",
          variant: "destructive"
        });
      }
    } finally {
      setSyncRun({ syncing: false, failed });
      // A run logs itself whether it succeeded or not; the connections'
      // last-synced times move only when it did.
      void queryClient.invalidateQueries({ queryKey: BANK_SYNC_LOG_QUERY_KEY });
      void checkTrueLayerConnection();
    }
  };

  return {
    trueLayerStatus,
    isSyncingTrueLayer,
    /** The last sync from this page broke off. One the server logged shows in the history too. */
    syncFailed,
    syncAvailableAt,
    isConnectingTrueLayer,
    setIsConnectingTrueLayer,
    checkTrueLayerConnection,
    connectTrueLayer,
    disconnectTrueLayer,
    syncTrueLayer: () => runSync(false),
    syncQuietly: () => runSync(true),
    /** A sync now would repeat one under way, or take the turn of a bank being linked. A link given up on says nothing, so it is waited for only as long as it could still finish. */
    bankBusy: () => syncRun.syncing || Date.now() - linkSentAt < TRUE_LAYER_OAUTH_STATE_TTL_MS || isConnectingTrueLayer,
    callTrueLayerEdgeFunction,
  };
}
