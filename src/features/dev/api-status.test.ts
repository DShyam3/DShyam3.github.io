import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RANGE_MS,
  SERVICES,
  callBuckets,
  debugHint,
  describeResult,
  explainError,
  isTimeout,
  liveWindow,
  serviceStatus,
  summarise,
  topEndpoints,
  usageRowFromDay,
  type UsageRow,
} from './api-status';

const NOW = Date.parse('2026-11-20T12:30:00Z');
let nextId = 1;

const row = (overrides: Partial<UsageRow> & { minsAgo?: number }): UsageRow => {
  const { minsAgo = 0, ...rest } = overrides;
  return {
    id: nextId++,
    occurred_at: new Date(NOW - minsAgo * 60_000).toISOString(),
    provider: 'tmdb',
    endpoint: 'movie/:id',
    source: 'edge',
    status_code: 200,
    outcome: 'ok',
    duration_ms: 300,
    request_count: 1,
    ...rest,
  };
};

const service = { timeoutMs: 15_000, slowMs: 2_000 };

describe('isTimeout', () => {
  it('distinguishes the shorter LMArena page timeout from retries and other boards', () => {
    const page = row({ provider: 'lmarena', outcome: 'error', status_code: null, duration_ms: 12_002 });
    expect(describeResult(page, 20_000)).toBe('Timed out after 12 s');
    expect(explainError(page, 20_000)).toContain('12 s timeout');
    expect(debugHint(page, 20_000)).toContain('12 s timeout');
    expect(describeResult({ ...page, duration_ms: 20_002 }, 20_000)).toBe('Timed out after 20 s');
    const batch = { ...page, request_count: 2, duration_ms: 16_001 };
    expect(describeResult(batch, 20_000)).toBe('Timed out');
    expect(explainError(batch, 20_000)).toContain('Individual limits');
    expect(debugHint(batch, 20_000)).toContain('retries');
    expect(isTimeout({ ...page, provider: 'epoch' }, 20_000)).toBe(false);
  });
  it('needs an error with no status that used most of the timeout', () => {
    expect(isTimeout(row({ outcome: 'error', status_code: null, duration_ms: 14_900 }), 15_000)).toBe(true);
    expect(isTimeout(row({ outcome: 'error', status_code: null, duration_ms: 400 }), 15_000)).toBe(false);
    expect(isTimeout(row({ outcome: 'error', status_code: 504, duration_ms: 15_000 }), 15_000)).toBe(false);
    expect(isTimeout(row({ outcome: 'error', status_code: null, duration_ms: 30_000 }), null)).toBe(false);
  });
});

describe('describeResult', () => {
  it('names each kind of answer', () => {
    expect(describeResult(row({}), 15_000)).toBe('OK (200)');
    expect(describeResult(row({ outcome: 'rate_limited', status_code: 429 }), 15_000)).toBe('Rate limited (429)');
    expect(describeResult(row({ outcome: 'error', status_code: 502 }), 15_000)).toBe('Error 502');
    expect(describeResult(row({ outcome: 'error', status_code: null, duration_ms: 25_000 }), 25_000)).toBe('Timed out after 25 s');
    expect(describeResult(row({ outcome: 'error', status_code: null, duration_ms: 50 }), 25_000)).toBe('No response');
  });
});

describe('serviceStatus', () => {
  it('separates a confirmed pause from unreadable quotas and old successful calls', () => {
    const last = row({ provider: 'streaming_availability' });
    const streaming = SERVICES.find(s => s.id === 'streaming')!;
    const omdb = SERVICES.find(s => s.id === 'omdb')!;
    expect(serviceStatus([last], streaming, null)).toMatchObject({ health: 'paused', lastCall: last });
    expect(serviceStatus([last], streaming, undefined).health).toBe('unconfirmed');
    expect(serviceStatus([], omdb, null).health).toBe('unconfirmed');
    expect(serviceStatus([last], streaming, { count: 0, cap: 990, resetsInSec: null }).health).toBe('ok');
  });
  it('distinguishes refused model files while preserving failures and raw call totals', () => {
    const missing = row({ provider: 'huggingface', outcome: 'error', status_code: 401, request_count: 8 });
    const outage = row({ provider: 'lmarena', outcome: 'error', status_code: 502 });
    expect(serviceStatus([missing], service).health).toBe('partial');
    expect(describeResult(missing, null)).toContain('Metadata unavailable');
    expect(debugHint(missing, null)).toContain('week');
    expect(serviceStatus([outage, missing], service).health).toBe('failing');
    expect(serviceStatus([{ ...missing, provider: 'tmdb' }], service).health).toBe('failing');
    expect(summarise([missing, outage])).toMatchObject({ calls: 9, errors: 9 });
  });
  it('keeps a Google limit visible and reports a successful Open Library search in the same burst', () => {
    const limited = row({ provider: 'google_books', outcome: 'rate_limited', status_code: 429 });
    const ok = row({ provider: 'open_library', endpoint: 'search.json' });
    expect(serviceStatus([ok, limited], service)).toMatchObject({ health: 'rate-limited', reason: expect.stringContaining('Open Library') });
    expect(serviceStatus([limited, { ...ok, endpoint: 'works/:id.json' }], service).reason).not.toContain('Open Library');
    expect(debugHint(limited, 15_000)).toContain('Open Library');
  });

  it('identifies an image host refusal separately from a failed sign-in or saved link check', () => {
    const refusal = row({ provider: 'item_image', source: 'edge', status_code: 403, outcome: 'error', error_message: 'HTTP 403' });
    expect(serviceStatus([refusal], service)).toMatchObject({ health: 'failing', reason: expect.stringContaining('403') });
    expect(explainError(refusal, null)).toContain('source website');
    expect(debugHint(refusal, null)).toContain('different source');
  });

  it('is idle with no rows', () => {
    expect(serviceStatus([], service).health).toBe('idle');
  });

  it('is OK when the latest calls succeeded quickly, whatever failed long ago', () => {
    const status = serviceStatus([row({}), row({ minsAgo: 300, outcome: 'error', status_code: 500 })], service);
    expect(status.health).toBe('ok');
    expect(status.lastProblem?.status_code).toBe(500);
    expect(status.latestAvgMs).toBe(300);
  });

  it('judges only the latest burst, even when it is old', () => {
    const rows = [row({ minsAgo: 60 * 24 * 40, outcome: 'error', status_code: null, duration_ms: 15_000 })];
    expect(serviceStatus(rows, service).health).toBe('timed-out');
  });

  it('weights rows by the calls they stand for', () => {
    const rows = [row({ request_count: 99 }), row({ outcome: 'error', status_code: 500 })];
    const status = serviceStatus(rows, service);
    expect(status.health).toBe('some-errors');
    expect(status.reason).toBe('1 of the latest 100 calls failed');
  });

  it('is failing when most of the latest calls failed', () => {
    const rows = [row({ outcome: 'error', status_code: 500, request_count: 3 }), row({})];
    expect(serviceStatus(rows, service).health).toBe('failing');
  });

  it('reads timeouts as timing out rather than failing', () => {
    const rows = [row({ outcome: 'error', status_code: null, duration_ms: 15_000, request_count: 2 })];
    expect(serviceStatus(rows, service).health).toBe('timed-out');
  });

  it('puts a 429 ahead of everything else', () => {
    const rows = [row({ outcome: 'rate_limited', status_code: 429 }), row({ request_count: 50 })];
    expect(serviceStatus(rows, service).health).toBe('rate-limited');
  });

  it('is slow when OK answers average above the threshold', () => {
    const status = serviceStatus([row({ duration_ms: 2_500 })], service);
    expect(status.health).toBe('slow');
    expect(status.reason).toBe('Answering in 2.5 s, slow above 2 s');
  });

  it('uses the live window for near-limit and rate-limited', () => {
    expect(serviceStatus([row({})], service, { count: 50, cap: 60, resetsInSec: 10 }).health).toBe('near-limit');
    expect(serviceStatus([], service, { count: 60, cap: 60, resetsInSec: 10 }).health).toBe('rate-limited');
  });
});

describe('liveWindow', () => {
  const tmdb = { rateLimitPrefix: 'tmdb-proxy:', rateLimitCap: 60, windowSeconds: 60 };

  it('takes the busiest open window for the service', () => {
    const limits = [
      { key: 'tmdb-proxy:a', window_start: new Date(NOW - 30_000).toISOString(), count: 12 },
      { key: 'tmdb-proxy:b', window_start: new Date(NOW - 50_000).toISOString(), count: 20 },
      { key: 'tmdb-proxy:c', window_start: new Date(NOW - 90_000).toISOString(), count: 59 },
      { key: 'truelayer-sync:x', window_start: new Date(NOW - 10_000).toISOString(), count: 1 },
    ];
    expect(liveWindow(tmdb, limits, NOW)).toEqual({ count: 20, cap: 60, resetsInSec: 10 });
  });

  it('separates proxy refusals and compares the share of each visitor limit', () => {
    const proxy = SERVICES.find(s => s.id === 'tmdb_proxy')!;
    const rows = [
      { key: 'tmdb-proxy:a', window_start: new Date(NOW - 10_000).toISOString(), count: 80 },
      { key: 'tmdb-proxy:b:details', window_start: new Date(NOW - 10_000).toISOString(), count: 60 },
      { key: 'tmdb-proxy:a:film-universes', window_start: new Date(NOW - 360_000).toISOString(), count: 6 },
    ];
    expect(liveWindow(proxy, rows, NOW)).toMatchObject({ count: 60, cap: 60, resetsInSec: 50 });
    expect(liveWindow(proxy, rows, NOW + 51_000)).toMatchObject({ count: 6, cap: 6, resetsInSec: 189 });
    expect(SERVICES.find(s => s.id === 'tmdb')!.providers).not.toContain('tmdb_proxy');
  });

  it('shows reserved calls even before a usage batch arrives, with the next UTC billing date', () => {
    const streaming = SERVICES.find(s => s.id === 'streaming')!;
    const period = { key: 'budget:streaming_availability', window_start: '2028-02-21T17:40:00Z', count: 989 };
    const now = Date.parse('2028-03-12T00:00:00Z');
    const end = Date.parse('2028-03-21T17:40:00Z');
    const live = liveWindow(streaming, [period], now);
    expect(live).toEqual({ count: 989, cap: 990, resetsInSec: null, budgetResetsAt: end });
    expect(serviceStatus([], streaming, live)).toMatchObject({ health: 'near-limit', reason: '989 of 990 requests reserved' });
    expect(serviceStatus([row({})], streaming, live).health).toBe('near-limit');
    const full = liveWindow(streaming, [{ ...period, count: 990 }], now);
    expect(serviceStatus([], streaming, full)).toMatchObject({ health: 'rate-limited', reason: '990 of 990 requests reserved' });
    expect(liveWindow(streaming, [period], end)).toBeNull();
    expect(liveWindow(streaming, [period], Date.parse(period.window_start) - 1)).toBeNull();
    expect(liveWindow(streaming, [{ ...period, key: period.key + ':other' }], now)).toBeNull();
  });

  it('keeps reserved, logged and provider counts distinct and drops stale readings', () => {
    const streaming = SERVICES.find(s => s.id === 'streaming')!;
    const period = { key: 'budget:streaming_availability', window_start: '2026-11-05T10:00:00Z', count: 721 };
    const provider = { key: 'provider:streaming_availability', window_start: new Date(NOW).toISOString(), count: 720 };
    const recorded = { ...period, key: 'recorded:streaming_availability', count: 710 };
    expect(liveWindow(streaming, [period, provider, recorded], NOW)).toMatchObject({
      count: 721, recorded: 710, reported: { used: 720, at: NOW },
    });
    const next = { ...period, window_start: '2026-12-05T10:00:00Z', count: 0 };
    const fresh = liveWindow(streaming, [next, provider, recorded], Date.parse(next.window_start));
    expect(fresh?.recorded).toBeUndefined();
    expect(fresh?.reported).toBeUndefined();
  });

  it('distinguishes a missing budget from zero or exhausted OMDb reservations', () => {
    const omdb = SERVICES.find(s => s.id === 'omdb')!;
    const period = { key: 'budget:omdb', window_start: '2026-11-20T00:00:00Z', count: 0 };
    expect(liveWindow(omdb, [], NOW)).toBeNull();
    expect(liveWindow(omdb, [{ ...period, count: -1 }], NOW)).toBeNull();
    expect(liveWindow(omdb, [period], NOW)).toMatchObject({ count: 0, budgetResetsAt: Date.parse('2026-11-21T00:00:00Z') });
    const full = liveWindow(omdb, [{ ...period, count: 900 }], NOW);
    expect(serviceStatus([], omdb, full)).toMatchObject({ health: 'rate-limited', reason: '900 of 900 requests reserved' });
  });

  it('is null for a service without a per-minute cap', () => {
    expect(liveWindow({ rateLimitPrefix: 'truelayer-sync:' }, [], NOW)).toBeNull();
  });
});

describe('callBuckets', () => {
  it('keeps empty buckets so the time axis is continuous', () => {
    const buckets = callBuckets([row({ minsAgo: 1 }), row({ minsAgo: 1, outcome: 'error', status_code: 500, request_count: 3 })], '24h', NOW);
    expect(buckets.length).toBe(25);
    expect(buckets.filter(b => b.ok + b.error + b.rate_limited > 0)).toHaveLength(1);
    expect(buckets.at(-1)).toMatchObject({ ok: 1, error: 3, rate_limited: 0 });
  });

  it('places every row the range query returns', () => {
    const oldest = row({ minsAgo: RANGE_MS['7d'] / 60_000 - 1 });
    const buckets = callBuckets([oldest], '7d', NOW);
    expect(buckets.reduce((sum, b) => sum + b.ok, 0)).toBe(1);
    expect(buckets.length).toBe(8);
  });
});

describe('summarise and topEndpoints', () => {
  it('counts calls, not rows', () => {
    const rows = [
      row({ request_count: 4, duration_ms: 100 }),
      row({ endpoint: 'search/multi', outcome: 'rate_limited', status_code: 429, duration_ms: 300 }),
    ];
    expect(summarise(rows)).toEqual({ calls: 5, rateLimited: 1, errors: 0, avgMs: 140 });
    expect(topEndpoints(rows).map(e => [e.endpoint, e.calls])).toEqual([['movie/:id', 4], ['search/multi', 1]]);
  });
});

describe('usageRowFromDay', () => {
  const day = { day: '2026-03-29', provider: 'tmdb', source: 'edge', endpoint: 'movie/:id', outcome: 'ok', status_code: 200, requests: 10, duration_total_ms: 1000, timed_requests: 4, last_at: null };

  it('stamps local noon, averages timed calls and gives a negative id', () => {
    const out = usageRowFromDay(day, 0);
    const at = new Date(out.occurred_at);
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours()]).toEqual([2026, 2, 29, 12]);
    expect(out).toMatchObject({ id: -1, request_count: 10, duration_ms: 250, provider: 'tmdb', status_code: 200 });
  });

  it("uses the day's last call when it has one", () => {
    expect(usageRowFromDay({ ...day, last_at: '2026-03-29T18:05:00.000Z' }, 1).occurred_at).toBe('2026-03-29T18:05:00.000Z');
  });

  it('has no duration when nothing was timed', () => {
    expect(usageRowFromDay({ ...day, timed_requests: 0 }, 4)).toMatchObject({ id: -5, duration_ms: null });
  });
});

describe('explainError', () => {
  it('prefers stored error_message and explains common HTTP/timeout failures in plain English', () => {
    expect(explainError({ outcome: 'error', status_code: 502, duration_ms: 200, error_message: 'HTTP 502 Bad Gateway' }, 15_000))
      .toBe('HTTP 502 Bad Gateway');
    expect(explainError({ outcome: 'error', status_code: null, duration_ms: 15_000 }, 15_000))
      .toContain('15 s timeout');
    expect(explainError({ outcome: 'rate_limited', status_code: 429, duration_ms: 80 }, 15_000))
      .toContain('rate limit');
    expect(explainError({ outcome: 'error', status_code: 401, duration_ms: 90 }, 15_000))
      .toContain('HTTP 401');
    expect(explainError({ outcome: 'error', status_code: 503, duration_ms: 110 }, 15_000))
      .toContain('HTTP 503');
  });
});

describe('debugHint', () => {
  it('gives actionable next steps by failure class and source', () => {
    expect(debugHint({ outcome: 'error', status_code: 401, duration_ms: 50, source: 'edge', provider: 'truelayer' }, null))
      .toContain('Supabase secrets');
    expect(debugHint({ outcome: 'error', status_code: 403, duration_ms: 50, source: 'client', provider: 'supabase_rest' }, null))
      .toContain('RLS');
    expect(debugHint({ outcome: 'rate_limited', status_code: 429, duration_ms: 40, source: 'cron', provider: 'tmdb' }, 15_000))
      .toContain('Rate limit');
    expect(debugHint({ outcome: 'error', status_code: null, duration_ms: 15_000, source: 'edge', provider: 'omdb' }, 15_000))
      .toContain('timeout');
  });
});

describe('get_api_status', () => {
  it('takes every card and its providers', () => {
    const sql = readFileSync('supabase/schemas/03_api_usage.sql', 'utf8');
    const maxCards = Number(sql.match(/jsonb_array_length\(p_groups\) > (\d+)/)?.[1]);
    const maxProviders = Number(sql.match(/jsonb_array_length\(g\.providers\) > (\d+)/)?.[1]);
    expect(SERVICES.length).toBeLessThanOrEqual(maxCards);
    // Each card can return 50 rows, and one response holds 1,000.
    expect(maxCards * 50).toBeLessThanOrEqual(1000);
    expect(Math.max(...SERVICES.map((svc) => svc.providers.length))).toBeLessThanOrEqual(maxProviders);
  });
});
