/**
 * One quiet bank sync when Finance is opened and the last is hours old.
 *
 * Only Finance's own page starts it (FinancePage). The warm-up and the Today card mount the same
 * provider and read the same queries, so nothing down there may.
 */

import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { BankSyncLogRow } from './bank-sync-history';
import type { TrueLayerConnection } from './finance-types';
import { bankLink } from './next/accounts/accounts-model';
import { TRUE_LAYER_CONNECT_PARAM } from './truelayer-oauth';
import { bankSyncLogQuery } from './useBankSyncLog';
import { trueLayerConnectionQuery } from './useTrueLayer';

/**
 * Many banks answer four requests a day when nobody is there to ask (TrueLayer, Data API errors). A request
 * the owner starts is outside that, and the server marks these as theirs, but a bank that counted them
 * anyway would still see no more than four in a day when each is this far from the last.
 */
export const BANK_REFRESH_AFTER_MS = 6 * 60 * 60_000;

/** A time ahead of the clock by more than this was written before the clock was put right, and counts as old. */
const recent = (time: number, now: number) => Math.abs(now - time) <= BANK_REFRESH_AFTER_MS;

/** When a bank last answered. Linking one clears its time and keeps only the day, and the tab that linked it is about to sync. */
const answered = ({ last_synced_at, backfilled_from, created_at }: TrueLayerConnection, now: number): number =>
  (last_synced_at ? Date.parse(last_synced_at)
    : (backfilled_from ?? created_at)?.slice(0, 10) === new Date(now).toISOString().slice(0, 10) ? now : NaN);

/**
 * Whether a sync is worth starting. One bank answering lately is enough to wait, since a sync asks them all.
 * Tries count as well as successes, or a bank that always fails would be asked on every visit. The nightly
 * run's failures do not: the first visit after a failed night is when asking again helps.
 */
export function bankRefreshDue({ connections, runs, tried, now }: {
  connections: readonly TrueLayerConnection[];
  runs: readonly Pick<BankSyncLogRow, 'synced_at' | 'trigger'>[];
  /** When this browser last started one by itself. */
  tried: readonly number[];
  now: number;
}): boolean {
  const sharing = connections.filter(connection => bankLink(connection, now).state !== 'stopped');
  if (sharing.length === 0) return false;
  return ![
    ...sharing.map(connection => answered(connection, now)),
    ...runs.filter(run => run.trigger === 'manual').map(run => Date.parse(run.synced_at)),
    ...tried,
  ].some(time => recent(time, now));
}

const TRIED_KEY = 'finance-bank-refresh-tried';
/** For a browser that refuses storage. */
let triedHere = 0;

const readTried = (): number[] => {
  try { return [triedHere, Number(localStorage.getItem(TRIED_KEY))]; } catch { return [triedHere]; }
};
/** Written before the sync starts, so another tab, a reload or a remount finds it. */
const noteTry = (now: number) => {
  triedHere = now;
  try { localStorage.setItem(TRIED_KEY, String(now)); } catch { /* This page still knows. */ }
};

/** Looks now, and again whenever the page comes back into view or online. Returns the stop. */
export function refreshWhileOpen({ client, busy, sync }: {
  client: QueryClient;
  /** A sync or a bank link is already under way. */
  busy: () => boolean;
  sync: () => void;
}): () => void {
  let stopped = false;
  const blocked = () => stopped || document.visibilityState !== 'visible' || !navigator.onLine || busy();
  const look = async () => {
    if (blocked()) return;
    try {
      // A check that failed is kept as null, which would pass for no banks until it went stale.
      const failed = client.getQueryData(trueLayerConnectionQuery.queryKey) === null;
      const connections = (await client.fetchQuery(failed ? { ...trueLayerConnectionQuery, staleTime: 0 } : trueLayerConnectionQuery))?.connections ?? [];
      const due = (runs: readonly BankSyncLogRow[]) => bankRefreshDue({ connections, runs, tried: readTried(), now: Date.now() });
      if (!due([])) return;
      // Without the log a bank that keeps failing cannot be told from one not asked, so a failed read asks nothing.
      const runs = await client.fetchQuery(bankSyncLogQuery);
      if (blocked() || !due(runs)) return;
    } catch {
      return;
    }
    noteTry(Date.now());
    sync();
  };
  const onLook = () => { void look(); };
  onLook();
  document.addEventListener('visibilitychange', onLook);
  window.addEventListener('online', onLook);
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onLook);
    window.removeEventListener('online', onLook);
  };
}

/** Whether the page was opened as a step of linking a bank, which syncs by itself once linked. */
export const isBankLinkStep = (search: string): boolean => {
  const params = new URLSearchParams(search);
  return params.has('code') || params.has(TRUE_LAYER_CONNECT_PARAM) || (params.has('error') && params.has('state'));
};

/** `ready` is that the owner's own profile is on screen with its rows loaded. */
export function useRefreshOnOpen(ready: boolean, busy: () => boolean, sync: () => void) {
  const client = useQueryClient();
  // As opened: the link step is taken out of the address at once.
  const [linking] = useState(() => isBankLinkStep(window.location.search));
  const latest = useRef({ busy, sync });
  latest.current = { busy, sync };
  useEffect(() => {
    if (!ready || linking) return;
    return refreshWhileOpen({ client, busy: () => latest.current.busy(), sync: () => latest.current.sync() });
  }, [client, ready, linking]);
}
