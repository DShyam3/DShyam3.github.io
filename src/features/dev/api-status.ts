/**
 * API status for the private /dev board.
 *
 * The board answers one question per API -- what is it doing right now -- and
 * keeps the counts and charts behind a History button. Everything here is a
 * rule over recorded calls and limits, so the status a card shows is
 * reproducible and tested rather than eyeballed.
 *
 * Rows are batched before they are written: the browser flushes every 15s and
 * each Edge Function run writes one row per (endpoint, outcome, status). A row
 * therefore stands for `request_count` calls with an average `duration_ms`.
 */

import { REST_REQUEST_LIMIT_MS } from '@/integrations/supabase/rest-timeout-fetch';
import type { Database } from '@/integrations/supabase/types';

export type UsageOutcome = 'ok' | 'rate_limited' | 'error';

export interface UsageRow {
  id: number;
  occurred_at: string;
  provider: string;
  endpoint: string;
  source: string;
  status_code: number | null;
  outcome: string;
  duration_ms: number | null;
  request_count: number;
  error_message?: string | null;
  trace_id?: string | null;
}

export type ServiceId =
  | 'tmdb'
  | 'tmdb_proxy'
  | 'omdb'
  | 'wikidata'
  | 'supabase'
  | 'truelayer'
  | 'trading212'
  | 'brandfetch'
  | 'bank_holidays'
  | 'books'
  | 'streaming'
  | 'news'
  | 'web'
  | 'assets';

export interface ServiceDefinition {
  id: ServiceId;
  name: string;
  description: string;
  howUsed: string;
  whyUsed: string;
  providers: string[];
  limitLabel: string;
  /** The request timeout the code sets, used to tell a timeout from a dropped connection. Null where none is set. */
  timeoutMs: number | null;
  timeoutLabel: string;
  /** An answer slower than this, on average across the latest calls, reads as Slow. */
  slowMs: number;
  rateLimitPrefix?: string;
  rateLimitCap?: number;
  windowSeconds?: number;
  budgetPeriod?: 'day' | 'month';
}

export const SERVICES: ServiceDefinition[] = [
  {
    id: 'tmdb',
    name: 'TMDB',
    description: 'Films, TV shows, posters, collections and recommendations.',
    howUsed: 'Called through tmdb-proxy while you browse Watchlist, Discover and Franchises, and by watchlist-cron-sync every night.',
    whyUsed: 'Keeps the TMDB key server-side and fills in release dates, episodes, collections and suggestions.',
    providers: ['tmdb'],
    limitLabel: 'See Watchlist proxy for visitor limits',
    timeoutMs: 15_000,
    timeoutLabel: '15 s',
    slowMs: 2_000,
  },
  {
    id: 'tmdb_proxy',
    name: 'Watchlist proxy',
    description: 'Local refusals and errors before Watchlist gets an answer.',
    howUsed: 'The meter shows the visitor closest to a limit. History includes only failures at the proxy.',
    whyUsed: 'Local limits keep the shared API available without counting refusals as provider calls.',
    providers: ['tmdb_proxy'],
    limitLabel: 'Per visitor, 120 general or 60 detail requests per minute, 6 universe or 12 spin-off requests per ten minutes',
    timeoutMs: null,
    timeoutLabel: 'Local checks',
    slowMs: 2_000,
    rateLimitPrefix: 'tmdb-proxy:',
    rateLimitCap: 120,
    windowSeconds: 60,
  },
  {
    id: 'omdb',
    name: 'OMDb',
    description: 'IMDb, Metascore and Rotten Tomatoes ratings.',
    howUsed: 'Called by watchlist-cron-sync with each title’s IMDb ID and TV season number to refresh title and episode ratings.',
    whyUsed: 'TMDB has no IMDb or Rotten Tomatoes scores; OMDb supplies them.',
    providers: ['omdb'],
    limitLabel: '900 reservations per UTC day, including requests that may never be sent',
    rateLimitPrefix: 'budget:omdb',
    rateLimitCap: 900,
    budgetPeriod: 'day',
    timeoutMs: 15_000,
    timeoutLabel: '15 s',
    slowMs: 3_000,
  },
  {
    id: 'wikidata',
    name: 'Wikidata',
    description: 'Links TV series to their spin-offs and shared universes, and gives Rotten Tomatoes and Metacritic page links and Tomatometer scores.',
    howUsed: 'Queried by tmdb-proxy with your library’s TV IDs, cached for 24 hours.',
    whyUsed: 'TMDB groups films into collections but not TV; Wikidata links connected series. OMDb has mostly stopped returning Rotten Tomatoes scores and gives no page links.',
    providers: ['wikidata'],
    limitLabel: 'Counts towards the TMDB proxy limit',
    timeoutMs: null,
    timeoutLabel: 'TV spin-offs · 30 s live, up to 60 s overnight',
    // Bulk nightly SPARQL batches across the whole library routinely take 10–20s.
    slowMs: 25_000,
  },
  {
    id: 'supabase',
    name: 'Supabase',
    description: 'Database, RPCs, Edge Functions, sign-in and file storage.',
    howUsed: 'Called from the browser for all app data, sign-in and Edge Function calls.',
    whyUsed: 'Provides the database, row-level security, storage and the server-side proxies for this static site.',
    providers: ['supabase_rest', 'supabase_rpc', 'supabase_functions', 'supabase_auth', 'supabase_storage'],
    limitLabel: 'No call limit on this plan',
    timeoutMs: REST_REQUEST_LIMIT_MS,
    timeoutLabel: `${REST_REQUEST_LIMIT_MS / 1000} s for table reads`,
    slowMs: 2_000,
  },
  {
    id: 'truelayer',
    name: 'TrueLayer',
    description: 'Open Banking access to your bank accounts and cards.',
    howUsed: 'Called by truelayer-sync on the 05:00 cron and when you press Sync in Finance.',
    whyUsed: 'Imports balances and transactions without storing banking credentials.',
    providers: ['truelayer'],
    limitLabel: '15 minutes between manual syncs',
    timeoutMs: null,
    timeoutLabel: 'None set',
    slowMs: 5_000,
    rateLimitPrefix: 'truelayer-sync:',
  },
  {
    id: 'trading212',
    name: 'Trading 212',
    description: 'The shares, prices and cash in your Trading 212 account.',
    howUsed: 'Called by trading212-sync when you press Update from Trading 212 on Investments.',
    whyUsed: 'Gives shares and their worth in pounds, with a key that can only view.',
    providers: ['trading212'],
    limitLabel: 'A minute between updates',
    timeoutMs: 20_000,
    timeoutLabel: '20 s',
    slowMs: 5_000,
    rateLimitPrefix: 'trading212-sync:',
  },
  {
    id: 'brandfetch',
    name: 'Merchant logos',
    description: 'Brandfetch, then the App Store, then the brand’s own site icon.',
    howUsed: 'Called by merchant-logo-cache once per new merchant, after a sync and nightly at 05:20; the logo is kept in Storage.',
    whyUsed: 'Your spending never goes to a logo host on each Finance page view.',
    providers: ['brandfetch', 'app_store', 'site_icon'],
    limitLabel: 'Each logo fetched once, then cached',
    timeoutMs: 8_000,
    timeoutLabel: '8 s',
    slowMs: 3_000,
  },
  {
    id: 'bank_holidays',
    name: 'UK Bank Holidays',
    description: 'GOV.UK bank holiday feed.',
    howUsed: 'Fetched by sync-bank-holidays every quarter, or by hand, into uk_bank_holidays.',
    whyUsed: 'Moves paydays and bill dates off weekends and bank holidays in Finance.',
    providers: ['bank_holidays'],
    limitLabel: 'Quarterly, or by hand',
    timeoutMs: null,
    timeoutLabel: 'None set',
    slowMs: 3_000,
  },
  {
    id: 'books',
    name: 'Book Catalogues',
    description: 'Open Library and Google Books metadata.',
    howUsed: 'Asked when you search for a book to add or fill in, and by books-nightly-fill for what your books are missing.',
    whyUsed: 'Fills in titles, authors, covers, page counts and publication dates.',
    providers: ['open_library', 'google_books'],
    limitLabel: 'One request a second at night',
    timeoutMs: 15_000,
    timeoutLabel: '15 s',
    slowMs: 3_000,
  },
  {
    id: 'streaming',
    name: 'Streaming Availability (RapidAPI)',
    description: 'Where a title can be watched in the UK, with direct watch links.',
    howUsed: 'Called by watchlist-cron-sync for direct watch links.',
    whyUsed: 'TMDB lists the services but not the link to the title on each one.',
    providers: ['streaming_availability'],
    limitLabel: '990 reservations per billing month, including requests that may never be sent',
    rateLimitPrefix: 'budget:streaming_availability',
    rateLimitCap: 990,
    budgetPeriod: 'month',
    timeoutMs: 8_000,
    timeoutLabel: '8 s',
    slowMs: 3_000,
  },
  {
    id: 'news',
    name: 'News sources',
    description: 'Model leaderboards and RSS feeds shown on News.',
    howUsed: 'Called by news-sync every hour: LMArena, OpenRouter, Hugging Face and Epoch AI, then the RSS feeds.',
    whyUsed: 'Keeps News current without the browser calling each source.',
    providers: ['lmarena', 'openrouter', 'huggingface', 'epoch', 'rss'],
    limitLabel: 'Every hour',
    timeoutMs: 20_000,
    timeoutLabel: 'LMArena 12 s per page with one 20 s retry per board, Epoch 20 s, feeds 15 s',
    slowMs: 5_000,
  },
  {
    id: 'web',
    name: 'Saved links and images',
    description: 'Link checks, link previews and item images.',
    howUsed: 'links-check runs nightly; links-metadata and item-image run when you add an item.',
    whyUsed: 'Flags dead links and fills in titles and pictures for saved items.',
    providers: ['link_check', 'link_metadata', 'item_image'],
    limitLabel: 'Nightly, and when you add an item',
    timeoutMs: 10_000,
    timeoutLabel: '10 s for checks and images, 8 s for previews',
    slowMs: 3_000,
  },
  {
    id: 'assets',
    name: 'Images and map tiles (browser)',
    description: 'Posters, flags, covers, map tiles and analytics loaded by the browser. Cross-origin loads show counts and timings but not failures.',
    howUsed: 'Counted from the browser’s resource timings on any page that loads them.',
    whyUsed: 'Shows which outside hosts the site leans on, which no server log can.',
    providers: ['tmdb_images', 'map_tiles', 'flagcdn', 'open_library_covers', 'umami', 'other_hosts'],
    limitLabel: 'No limit tracked',
    timeoutMs: null,
    timeoutLabel: 'None set',
    slowMs: 3_000,
  },
];

const PROVIDER_LABELS: Record<string, string> = {
  tmdb: 'TMDB',
  tmdb_proxy: 'Watchlist proxy',
  omdb: 'OMDb',
  wikidata: 'Wikidata',
  bank_holidays: 'UK Bank Holidays',
  truelayer: 'TrueLayer',
  trading212: 'Trading 212',
  brandfetch: 'Brandfetch',
  app_store: 'App Store',
  site_icon: 'Site icons',
  open_library: 'Open Library',
  google_books: 'Google Books',
  streaming_availability: 'Streaming Availability',
  lmarena: 'LMArena',
  epoch: 'Epoch AI',
  openrouter: 'OpenRouter',
  huggingface: 'Hugging Face',
  rss: 'RSS feeds',
  link_check: 'Link checks',
  link_metadata: 'Link previews',
  item_image: 'Item images',
  tmdb_images: 'TMDB images',
  map_tiles: 'Map tiles',
  flagcdn: 'Flag images',
  open_library_covers: 'Open Library covers',
  umami: 'Umami analytics',
  other_hosts: 'Other image hosts',
  supabase_rest: 'Supabase tables',
  supabase_rpc: 'Supabase RPC',
  supabase_functions: 'Edge Functions',
  supabase_auth: 'Supabase sign-in',
  supabase_storage: 'Supabase Storage',
};

export const labelForProvider = (provider: string): string => PROVIDER_LABELS[provider] ?? provider;

export const serviceForProvider = (provider: string): ServiceDefinition | undefined =>
  SERVICES.find(svc => svc.providers.includes(provider));

/** Calls a row stands for. Never below one, so an old row without a count still counts. */
export const callsIn = (row: Pick<UsageRow, 'request_count'>): number => Math.max(1, row.request_count || 1);

const outcomeOf = (row: Pick<UsageRow, 'outcome'>): UsageOutcome =>
  row.outcome === 'rate_limited' || row.outcome === 'error' ? row.outcome : 'ok';

type TimedCall = Pick<UsageRow, 'outcome' | 'status_code' | 'duration_ms'> & Partial<Pick<UsageRow, 'provider' | 'request_count'>>;

/** Infer the likely limit from the batch mean. LMArena retries and older rows use 20 seconds. */
function timeoutReached(row: TimedCall, timeoutMs: number | null): number | 'batch' | null {
  if (outcomeOf(row) !== 'error' || row.status_code != null || timeoutMs == null || row.duration_ms == null) return null;
  if (row.provider === 'lmarena' && row.duration_ms >= 12_000 * 0.9) {
    if ((row.request_count ?? 1) > 1) return 'batch';
    return row.duration_ms >= timeoutMs * 0.9 ? timeoutMs : 12_000;
  }
  if (row.duration_ms >= timeoutMs * 0.9) return timeoutMs;
  return null;
}

export const isTimeout = (row: TimedCall, timeoutMs: number | null) => timeoutReached(row, timeoutMs) != null;

const formatSeconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;

export const formatDuration = (ms: number | null): string =>
  ms == null ? '' : ms < 1000 ? `${Math.round(ms)} ms` : formatSeconds(ms);

const missingMetadata = (row: TimedCall) => row.provider === 'huggingface' && row.outcome === 'error'
  && [401, 403, 404, 410].includes(row.status_code ?? 0);

/** One short phrase for what a call came back with. */
export function describeResult(row: TimedCall, timeoutMs: number | null): string {
  const outcome = outcomeOf(row);
  const limit = timeoutReached(row, timeoutMs);
  if (limit === 'batch') return 'Timed out';
  if (limit != null) return `Timed out after ${formatSeconds(limit)}`;
  if (outcome === 'error' && row.status_code == null) return 'No response';
  if (outcome === 'rate_limited') return `Rate limited (${row.status_code ?? 429})`;
  if (missingMetadata(row)) return `Metadata unavailable (${row.status_code})`;
  if (outcome === 'error') return `Error ${row.status_code}`;
  return row.status_code != null ? `OK (${row.status_code})` : 'OK';
}

/** Plain-English explanation of an error or rate-limit row for the Dev error log. */
export function explainError(
  row: TimedCall & Pick<UsageRow, 'error_message'>,
  timeoutMs: number | null,
): string {
  if (row.provider === 'item_image' && row.status_code === 403) return 'The source website refused the image or page request (HTTP 403).';
  if (missingMetadata(row)) return `Hugging Face refused access or could not find this model file (HTTP ${row.status_code}).`;
  if (row.error_message) return row.error_message;
  const outcome = outcomeOf(row);
  const limit = timeoutReached(row, timeoutMs);
  if (limit === 'batch') return 'The batch includes calls that timed out. Individual limits can differ on retry.';
  if (limit != null) return `Request took longer than the ${formatSeconds(limit)} timeout.`;
  if (outcome === 'rate_limited' || row.status_code === 429) return 'Provider rate limit hit; requests were throttled.';
  const code = row.status_code;
  if (code == null) return 'Network failure or dropped connection before a response arrived.';
  if (code === 401 || code === 403) return `Auth or permission rejected (HTTP ${code}) — check API key or token.`;
  if (code === 404) return 'Requested endpoint or resource was not found (HTTP 404).';
  if (code >= 500 && code < 600) return `Upstream server error (HTTP ${code}) — provider side issue.`;
  return `Request failed with HTTP ${code}.`;
}

/** Short, actionable next step for debugging a failed or rate-limited API call. */
export function debugHint(
  row: TimedCall & Pick<UsageRow, 'source' | 'provider'>,
  timeoutMs: number | null,
): string {
  if (missingMetadata(row)) return 'News keeps the last known details for this repository and waits a week before checking again.';
  const outcome = outcomeOf(row);
  const limit = timeoutReached(row, timeoutMs);
  if (limit === 'batch') return 'Check the next LMArena sync. The batch can include both page requests and retries.';
  if (limit != null) {
    return `Exceeded the ${formatSeconds(limit)} timeout. Check if ${labelForProvider(row.provider)} is degraded or if the request payload is too large.`;
  }
  if (outcome === 'rate_limited' || row.status_code === 429) {
    if (row.provider === 'google_books') return 'Search uses Open Library while Google Books is rate limited.';
    return `Rate limit hit from ${row.source}. Check for burst retries or wait for the rate-limit window to reset.`;
  }
  const code = row.status_code;
  if (row.provider === 'item_image' && code === 403) {
    return 'Check the original image in your browser. If the host blocks copying, choose a different source.';
  }
  if (code == null) {
    return row.source === 'client'
      ? 'Browser network error, offline state, or CORS/blocked host.'
      : 'DNS/TLS failure or connection dropped before a response arrived.';
  }
  if (code === 401 || code === 403) {
    return row.source === 'client'
      ? 'Session expired or RLS policy denied access. Check auth state and table policies.'
      : 'Upstream rejected credentials. Verify the API key or OAuth token in Supabase secrets.';
  }
  if (code === 404) {
    return 'Check the endpoint path or resource ID — the upstream route may have moved or been deleted.';
  }
  if (code >= 500 && code < 600) {
    return `Temporary failure on ${labelForProvider(row.provider)}'s side. Check their status page or retry later.`;
  }
  if (code >= 400 && code < 500) {
    return 'Bad request parameters or schema mismatch — inspect the caller payload for this endpoint.';
  }
  return 'Call completed normally.';
}

export type ApiHealth = 'ok' | 'slow' | 'near-limit' | 'some-errors' | 'rate-limited' | 'timed-out' | 'failing' | 'idle' | 'paused' | 'unconfirmed' | 'partial';

export const HEALTH_LABELS: Record<ApiHealth, string> = {
  ok: 'OK',
  slow: 'Slow',
  'near-limit': 'Near limit',
  'some-errors': 'Some errors',
  'rate-limited': 'Rate limited',
  'timed-out': 'Timing out',
  failing: 'Failing',
  idle: 'No calls yet',
  paused: 'Paused',
  unconfirmed: 'Quota unknown',
  partial: 'Missing metadata',
};

/** How each state reads at a glance: good, a warning, or a problem. */
export const HEALTH_TONE: Record<ApiHealth, 'good' | 'warning' | 'problem' | 'neutral'> = {
  ok: 'good',
  slow: 'warning',
  'near-limit': 'warning',
  'some-errors': 'warning',
  'rate-limited': 'problem',
  'timed-out': 'problem',
  failing: 'problem',
  idle: 'neutral',
  paused: 'neutral',
  unconfirmed: 'neutral',
  partial: 'warning',
};

export interface LiveWindow {
  count: number;
  cap: number;
  resetsInSec: number | null;
  bucket?: string;
  budgetResetsAt?: number;
  recorded?: number;
  reported?: { used: number; at: number };
}

export interface ServiceStatus {
  health: ApiHealth;
  /** Why the health reads as it does, in one line. */
  reason: string;
  lastCall: UsageRow | null;
  /** The newest call that was not OK, among the rows looked at. */
  lastProblem: UsageRow | null;
  /** Average answer time across the latest activity, OK calls only. */
  latestAvgMs: number | null;
}

/** Rows written within this long of the newest one belong to the same burst of activity. */
export const LATEST_ACTIVITY_WINDOW_MS = 60_000;

/**
 * What an API is doing now, from its newest rows (newest first).
 *
 * "Now" is the latest burst of activity rather than a fixed clock window:
 * the bank holiday feed is called four times a year, and its last answer is
 * still its current state. A single failure among many good calls is
 * "Some errors"; most of the burst failing is "Failing" or "Timing out".
 */
export function serviceStatus(
  rowsNewestFirst: readonly UsageRow[],
  service: Pick<ServiceDefinition, 'timeoutMs' | 'slowMs' | 'budgetPeriod'>,
  live?: LiveWindow | null,
): ServiceStatus {
  const lastCall = rowsNewestFirst[0] ?? null;
  const lastProblem = rowsNewestFirst.find(row => outcomeOf(row) !== 'ok') ?? null;

  if (service.budgetPeriod && !live) {
    const paused = live === null && service.budgetPeriod === 'month';
    const reason = paused ? 'Waiting for billing period confirmation'
      : live === null ? 'Daily count starts at the first reservation' : 'No current quota reading';
    return { health: paused ? 'paused' : 'unconfirmed', reason, lastCall, lastProblem, latestAvgMs: null };
  }

  const limitReason = live && live.count >= Math.round(live.cap * 0.75)
    ? live.budgetResetsAt
      ? `${live.count} of ${live.cap} requests reserved`
      : `${live.count} of ${live.cap} calls used ${live.bucket ?? 'this minute'}`
    : null;
  if (limitReason && live.count >= live.cap) {
    return { health: 'rate-limited', reason: limitReason, lastCall, lastProblem, latestAvgMs: null };
  }
  if (!lastCall && limitReason) {
    return { health: 'near-limit', reason: limitReason, lastCall, lastProblem, latestAvgMs: null };
  }
  if (lastCall?.provider === 'tmdb_proxy' && lastCall.status_code === 429 && live && live.count < live.cap * 0.75) {
    return { health: 'ok', reason: 'No visitor near a limit', lastCall, lastProblem, latestAvgMs: null };
  }
  if (!lastCall) {
    return { health: 'idle', reason: 'Nothing recorded yet', lastCall, lastProblem, latestAvgMs: null };
  }

  const newestMs = Date.parse(lastCall.occurred_at);
  const burst = rowsNewestFirst.filter(row => newestMs - Date.parse(row.occurred_at) <= LATEST_ACTIVITY_WINDOW_MS);
  let total = 0;
  let rateLimited = 0;
  let timedOut = 0;
  let failed = 0;
  let missing = 0;
  let okDurationSum = 0;
  let okDurationN = 0;
  for (const row of burst) {
    const n = callsIn(row);
    total += n;
    const outcome = outcomeOf(row);
    if (outcome === 'rate_limited') rateLimited += n;
    else if (missingMetadata(row)) missing += n;
    else if (outcome === 'error') {
      failed += n;
      if (isTimeout(row, service.timeoutMs)) timedOut += n;
    } else if (row.duration_ms != null) {
      okDurationSum += row.duration_ms * n;
      okDurationN += n;
    }
  }
  const latestAvgMs = okDurationN > 0 ? Math.round(okDurationSum / okDurationN) : null;
  const result = (health: ApiHealth, reason: string): ServiceStatus => ({ health, reason, lastCall, lastProblem, latestAvgMs });
  if (total === 0) return result('idle', 'Latest call timestamp could not be read');
  const ofLatest = (n: number) => `${n} of the latest ${total} call${total === 1 ? '' : 's'}`;

  if (rateLimited > 0) {
    if (burst.some(r => r.provider === 'google_books' && outcomeOf(r) === 'rate_limited')
      && burst.some(r => r.provider === 'open_library' && r.endpoint === 'search.json' && outcomeOf(r) === 'ok')) {
      return result('rate-limited', 'Google Books returned 429. Open Library answered a search.');
    }
    const refusal = burst.find(r => outcomeOf(r) === 'rate_limited');
    return result('rate-limited', refusal?.status_code === 429
      ? `${ofLatest(rateLimited)} refused with 429`
      : `${ofLatest(rateLimited)} reached the provider limit`);
  }
  if (failed && failed * 2 >= total - missing) {
    if (burst.every(r => r.provider === 'item_image' && r.status_code === 403)) {
      return result('failing', 'The source website refused image access (403).');
    }
    return timedOut * 2 >= failed
      ? result('timed-out', `${ofLatest(timedOut)} timed out`)
      : result('failing', `${ofLatest(failed)} failed`);
  }
  if (failed > 0) return result('some-errors', `${ofLatest(failed)} failed`);
  if (missing > 0) return result('partial', `${ofLatest(missing)} could not retrieve model details`);
  if (limitReason) return result('near-limit', limitReason);
  if (latestAvgMs != null && latestAvgMs >= service.slowMs) {
    return result('slow', `Answering in ${formatDuration(latestAvgMs)}, slow above ${formatDuration(service.slowMs)}`);
  }
  return result('ok', latestAvgMs != null ? `Answering in ${formatDuration(latestAvgMs)}` : 'Latest calls succeeded');
}

/**
 * The open rate-limit window for a service, from `get_active_rate_limits`:
 * one billing window per provider or the busiest open visitor window.
 */
export function liveWindow(
  service: Pick<ServiceDefinition, 'rateLimitPrefix' | 'rateLimitCap' | 'windowSeconds' | 'budgetPeriod'>,
  limits: ReadonlyArray<{ key: string; window_start: string; count: number }>,
  nowMs: number,
): LiveWindow | null {
  if (!service.rateLimitPrefix || !service.rateLimitCap) return null;
  if (service.budgetPeriod) {
    const budget = limits.find(limit => limit.key === service.rateLimitPrefix);
    if (!budget || !Number.isSafeInteger(budget.count) || budget.count < 0) return null;
    const start = new Date(budget.window_start);
    if (!Number.isFinite(start.getTime()) || start.getTime() > nowMs) return null;
    if (service.budgetPeriod === 'month' && start.getUTCDate() > 28) return null;
    const startsAt = start.getTime();
    const budgetResetsAt = service.budgetPeriod === 'month'
      ? start.setUTCMonth(start.getUTCMonth() + 1)
      : start.setUTCDate(start.getUTCDate() + 1);
    // At rollover wait for the new reservation count, even if the card still has last month's row.
    if (budgetResetsAt <= nowMs) return null;
    const live: LiveWindow = { count: budget.count, cap: service.rateLimitCap, budgetResetsAt, resetsInSec: null };
    const provider = budget.key.slice('budget:'.length);
    for (const row of limits) {
      if (!Number.isSafeInteger(row.count) || row.count < 0) continue;
      const at = Date.parse(row.window_start);
      if (row.key === 'recorded:' + provider && at === startsAt) live.recorded = row.count;
      if (row.key === 'provider:' + provider && at >= startsAt && at < budgetResetsAt && row.count <= 1000) {
        live.reported = { used: row.count, at };
      }
    }
    return live;
  }
  if (!service.windowSeconds) return null;
  let live: LiveWindow = { count: 0, cap: service.rateLimitCap, resetsInSec: null };
  for (const limit of limits) {
    if (!limit.key.startsWith(service.rateLimitPrefix)) continue;
    const special = limit.key.endsWith(':details') ? { cap: 60, seconds: 60, bucket: 'for details per minute' }
      : limit.key.endsWith(':tv-spinoffs') ? { cap: 12, seconds: 600, bucket: 'for spin-offs per 10 min' }
      : limit.key.endsWith(':film-universes') ? { cap: 6, seconds: 600, bucket: 'for universes per 10 min' }
      : null;
    const cap = special?.cap ?? service.rateLimitCap;
    const endMs = Date.parse(limit.window_start) + (special?.seconds ?? service.windowSeconds) * 1000;
    if (endMs > nowMs && limit.count / cap > live.count / live.cap) {
      live = { count: limit.count, cap, resetsInSec: Math.ceil((endMs - nowMs) / 1000), bucket: special?.bucket };
    }
  }
  return live;
}

export type TimeRange = '1h' | '24h' | '7d' | '30d';

export const RANGE_MS: Record<TimeRange, number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

const BUCKET_MS: Record<TimeRange, number> = {
  '1h': 5 * 60 * 1000,
  '24h': 60 * 60 * 1000,
  '7d': 24 * 60 * 60 * 1000,
  '30d': 24 * 60 * 60 * 1000,
};

/** Start of the bucket holding `ms`: 5 minutes, an hour, or a local day. */
export function bucketStart(ms: number, range: TimeRange): number {
  const d = new Date(ms);
  if (range === '1h') d.setMinutes(Math.floor(d.getMinutes() / 5) * 5, 0, 0);
  else if (range === '24h') d.setMinutes(0, 0, 0);
  else d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export interface CallBucket {
  start: number;
  ok: number;
  rate_limited: number;
  error: number;
}

/**
 * Calls per bucket across the whole range, oldest first, with empty buckets
 * kept: a quiet hour is a gap on the axis, not a missing tick. The first
 * bucket is partial, so every row the range query returns lands in one.
 */
export function callBuckets(rows: readonly UsageRow[], range: TimeRange, nowMs: number): CallBucket[] {
  const step = BUCKET_MS[range];
  const first = bucketStart(nowMs - RANGE_MS[range], range);
  const last = bucketStart(nowMs, range);
  const buckets = new Map<number, CallBucket>();
  // Day buckets step by date, not by 24h, so a clock change cannot skip a day.
  // Sub-day buckets step directly by `step` so a sub-hour DST shift cannot loop.
  for (let start = first; start <= last;) {
    buckets.set(start, { start, ok: 0, rate_limited: 0, error: 0 });
    if (step >= BUCKET_MS['7d']) {
      const next = new Date(start);
      next.setDate(next.getDate() + 1);
      start = bucketStart(next.getTime(), range);
    } else {
      start += step;
    }
  }
  for (const row of rows) {
    const ms = Date.parse(row.occurred_at);
    if (Number.isNaN(ms)) continue;
    const bucket = buckets.get(bucketStart(ms, range));
    if (bucket) bucket[outcomeOf(row)] += callsIn(row);
  }
  return [...buckets.values()];
}

export interface RangeSummary {
  calls: number;
  rateLimited: number;
  errors: number;
  avgMs: number | null;
}

export function summarise(rows: readonly UsageRow[]): RangeSummary {
  let calls = 0;
  let rateLimited = 0;
  let errors = 0;
  let durationSum = 0;
  let durationN = 0;
  for (const row of rows) {
    const n = callsIn(row);
    calls += n;
    const outcome = outcomeOf(row);
    if (outcome === 'rate_limited') rateLimited += n;
    else if (outcome === 'error') errors += n;
    if (row.duration_ms != null) {
      durationSum += row.duration_ms * n;
      durationN += n;
    }
  }
  return { calls, rateLimited, errors, avgMs: durationN > 0 ? Math.round(durationSum / durationN) : null };
}

export interface EndpointSummary extends RangeSummary {
  key: string;
  provider: string;
  endpoint: string;
  source: string;
  lastSeen: string;
}

/** The busiest endpoints in the range, most calls first. */
export function topEndpoints(rows: readonly UsageRow[], limit = 30): EndpointSummary[] {
  const groups = new Map<string, UsageRow[]>();
  for (const row of rows) {
    const key = `${row.provider}|${row.endpoint}|${row.source}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      provider: group[0].provider,
      endpoint: group[0].endpoint,
      source: group[0].source,
      lastSeen: group.reduce((newest, row) => {
        const rowMs = Date.parse(row.occurred_at);
        const newestMs = Date.parse(newest);
        if (!Number.isNaN(rowMs) && (Number.isNaN(newestMs) || rowMs > newestMs)) return row.occurred_at;
        return newest;
      }, group[0].occurred_at),
      ...summarise(group),
    }))
    .sort((a, b) => b.calls - a.calls)
    .slice(0, limit);
}

export type UsageDayRow = Database['public']['Views']['api_usage_by_day']['Row'];

/**
 * A daily roll-up row as a UsageRow, stamped with its day's last call. Rows
 * without one fall back to local noon, so day bucketing never slips across a
 * clock change.
 */
export function usageRowFromDay(row: UsageDayRow, index: number): UsageRow {
  const [y, m, d] = (row.day ?? '').split('-').map(Number);
  const timed = row.timed_requests ?? 0;
  return {
    id: -(index + 1),
    occurred_at: row.last_at ?? new Date(y, m - 1, d, 12).toISOString(),
    provider: row.provider ?? '',
    endpoint: row.endpoint ?? '',
    source: row.source ?? '',
    status_code: row.status_code,
    outcome: row.outcome ?? 'ok',
    duration_ms: timed > 0 ? Math.round((row.duration_total_ms ?? 0) / timed) : null,
    request_count: row.requests ?? 0,
  };
}
