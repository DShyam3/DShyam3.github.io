import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { saveRating, withRating, type RatingRow, type RatingTarget } from './ratings-query';
import { localNoonIso, type SetWatchedArgs, type WatchedWhen } from './watched-when';
import type { WatchlistItem } from './WatchlistContext';

/**
 * Watched marks and personal ratings made with no connection, kept on this
 * device until a signed-in session can send them.
 *
 * Each entry is the state a row should end in, never a toggle: marking an
 * episode and unmarking it offline leaves one entry saying unwatched, and
 * sending an entry twice changes nothing. A watch marked "now" offline keeps
 * the moment it was made (`set_watched`'s 'at'), not the moment it reaches
 * the database, so the diary puts it on the right day.
 *
 * localStorage rather than IndexedDB: a handful of small entries, read
 * synchronously whenever a library read is put on screen.
 */
const STORAGE_KEY = 'watchlist-offline-edits';
/** Offline edits older than 30 days are dropped rather than replayed stale. */
export const MAX_OFFLINE_EDIT_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type WatchMode = SetWatchedArgs['p_when'];

export interface QueuedWatch {
  kind: 'episode' | 'movie';
  id: number;
  watched: boolean;
  when: WatchMode;
  at: string | null;
  queuedAt?: number;
}

export interface QueuedRating {
  target: RatingTarget;
  rating: number | null;
  queuedAt?: number;
}

export interface OfflineEdits {
  userId?: string | null;
  watched: Record<string, QueuedWatch>;
  ratings: Record<string, QueuedRating>;
}

const empty = (): OfflineEdits => ({ watched: {}, ratings: {} });

function readRawOfflineEdits(): OfflineEdits {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<OfflineEdits> | null;
    return stored && typeof stored === 'object'
      ? {
          ...(stored.userId ? { userId: stored.userId } : {}),
          watched: stored.watched ?? {},
          ratings: stored.ratings ?? {},
        }
      : empty();
  } catch {
    return empty();
  }
}

export function pruneExpiredOfflineEdits(
  edits: OfflineEdits,
  now = Date.now(),
): { edits: OfflineEdits; expired: number } {
  let expired = 0;
  const fresh = <T extends { queuedAt?: number }>(rows: Record<string, T>) =>
    Object.fromEntries(
      Object.entries(rows).filter(([, row]) => {
        if (typeof row.queuedAt === 'number' && now - row.queuedAt > MAX_OFFLINE_EDIT_AGE_MS) {
          expired += 1;
          return false;
        }
        return true;
      }),
    );
  const next: OfflineEdits = {
    ...(edits.userId ? { userId: edits.userId } : {}),
    watched: fresh(edits.watched),
    ratings: fresh(edits.ratings),
  };
  return { edits: next, expired };
}

export function readOfflineEdits(userId?: string | null, now = Date.now()): OfflineEdits {
  const raw = readRawOfflineEdits();
  if (userId && raw.userId && raw.userId !== userId) return empty();
  return pruneExpiredOfflineEdits(raw, now).edits;
}

function writeOfflineEdits(edits: OfflineEdits) {
  if (countOfflineEdits(edits) === 0) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(edits));
}

export const countOfflineEdits = (edits: OfflineEdits) =>
  Object.keys(edits.watched).length + Object.keys(edits.ratings).length;

/** The entries for one watched change. Unwatching needs no date. */
export function queuedWatches(
  kind: QueuedWatch['kind'],
  ids: number[],
  watched: boolean,
  when: WatchedWhen | undefined,
  now = new Date(),
): QueuedWatch[] {
  const at = !watched ? null
    : !when || when.mode === 'now' ? now.toISOString()
      : when.mode === 'at' ? localNoonIso(when.date)
        : null;
  const mode: WatchMode = !watched ? 'now' : at ? 'at' : when!.mode;
  return ids.map((id) => ({ kind, id, watched, when: mode, at }));
}

/** Keeps a watched change for later; returns what was kept. */
export function queueWatched(
  kind: QueuedWatch['kind'],
  ids: number[],
  watched: boolean,
  when?: WatchedWhen,
  userId?: string | null,
  now = Date.now(),
): QueuedWatch[] {
  const raw = readRawOfflineEdits();
  const edits = userId && raw.userId && raw.userId !== userId ? empty() : raw;
  if (userId) edits.userId = userId;
  const queued = queuedWatches(kind, ids, watched, when, new Date(now)).map((entry) => ({
    ...entry,
    queuedAt: now,
  }));
  for (const entry of queued) edits.watched[`${kind}:${entry.id}`] = entry;
  writeOfflineEdits(edits);
  return queued;
}

const ratingKey = (target: RatingTarget) => {
  const [[column, id]] = Object.entries(target);
  return `${column}:${id}`;
};

/** Keeps a score for later; null clears it. */
export function queueRating(
  target: RatingTarget,
  rating: number | null,
  userId?: string | null,
  now = Date.now(),
) {
  const raw = readRawOfflineEdits();
  const edits = userId && raw.userId && raw.userId !== userId ? empty() : raw;
  if (userId) edits.userId = userId;
  edits.ratings[ratingKey(target)] = { target, rating, queuedAt: now };
  writeOfflineEdits(edits);
}

/**
 * Drops what a write that did reach the database has overtaken: an older
 * queued state sent later would undo it.
 */
export function forgetQueued(watched: { kind: QueuedWatch['kind']; ids: number[] } | null, rating: RatingTarget | null = null) {
  const edits = readOfflineEdits();
  if (countOfflineEdits(edits) === 0) return;
  for (const id of watched?.ids ?? []) delete edits.watched[`${watched!.kind}:${id}`];
  if (rating) delete edits.ratings[ratingKey(rating)];
  writeOfflineEdits(edits);
}

/** Scores read from the database with queued ones laid over, so a read taken before they were sent does not undo them. */
export function withQueuedRatings(rows: RatingRow[], edits: OfflineEdits): RatingRow[] {
  const queued = Object.values(edits.ratings);
  return queued.reduce((acc, entry) => withRating(acc, entry.target, entry.rating), rows);
}

/**
 * The library with queued watched marks laid over it, so a read taken before
 * they were sent does not show them undone. Unchanged rows keep their
 * objects, and an unchanged list is returned as it came.
 */
export function withOfflineEdits(items: WatchlistItem[], edits: OfflineEdits): WatchlistItem[] {
  const queued = Object.values(edits.watched);
  if (queued.length === 0) return items;
  const movies = new Map(queued.filter((entry) => entry.kind === 'movie').map((entry) => [String(entry.id), entry]));
  const episodes = new Map(queued.filter((entry) => entry.kind === 'episode').map((entry) => [entry.id, entry]));
  let changed = false;
  const next = items.map((item) => {
    if (item.category === 'Movies') {
      const entry = movies.get(item.id);
      if (!entry || Boolean(item.watched) === entry.watched) return item;
      changed = true;
      return { ...item, watched: entry.watched, watched_at: entry.at };
    }
    if (!item.seasons || episodes.size === 0) return item;
    let showChanged = false;
    const seasons = item.seasons.map((season) => {
      let seasonChanged = false;
      const seasonEpisodes = season.episodes.map((ep) => {
        const entry = ep.id == null ? undefined : episodes.get(ep.id);
        if (!entry || Boolean(ep.watched) === entry.watched) return ep;
        seasonChanged = true;
        return { ...ep, watched: entry.watched };
      });
      if (!seasonChanged) return season;
      showChanged = true;
      return { ...season, episodes: seasonEpisodes };
    });
    if (!showChanged) return item;
    changed = true;
    return { ...item, seasons };
  });
  return changed ? next : items;
}

interface WriteError { code?: string; message?: string }

/**
 * A write that never reached the database. postgrest-js reports a rejected
 * fetch with an empty code; every answer from the server carries one.
 */
export function isNetworkFailure(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return typeof error === 'object' && error !== null && (error as WriteError).code === '';
}

/**
 * Refused for good: the data itself is wrong (22xxx, a bad date) or points at
 * a row that has gone (23xxx). Anything else -- no connection, no session yet,
 * a gateway page with no code, a timeout -- is sent again later, so a passing
 * outage never deletes an edit.
 */
const refusedForGood = (error: WriteError) => /^2[23]/.test(error.code ?? '');

/** Watched entries that `set_watched` can take in one call: same kind, state and date. */
export function groupWatches(watched: Record<string, QueuedWatch>): [string, QueuedWatch][][] {
  const groups = new Map<string, [string, QueuedWatch][]>();
  for (const pair of Object.entries(watched)) {
    const { kind, watched: isWatched, when, at } = pair[1];
    const group = `${kind}|${isWatched}|${when}|${at}`;
    groups.set(group, [...(groups.get(group) ?? []), pair]);
  }
  return [...groups.values()];
}

/** The queue less what was settled, keeping any entry changed since it was read. */
export function withoutSettled(current: OfflineEdits, settled: OfflineEdits): OfflineEdits {
  const keep = <T>(rows: Record<string, T>, done: Record<string, T>) => Object.fromEntries(
    Object.entries(rows).filter(([key, row]) => !(key in done) || JSON.stringify(done[key]) !== JSON.stringify(row)),
  );
  return {
    ...(current.userId ? { userId: current.userId } : {}),
    watched: keep(current.watched, settled.watched),
    ratings: keep(current.ratings, settled.ratings),
  };
}

export interface SendResult {
  sent: number;
  /** Refused by the database for good (a removed episode, a bad date), so not kept. */
  refused: number;
  /** Dropped because the queued edit was older than 30 days. */
  expired?: number;
}

/**
 * Sends the queue and removes what the database settled.
 * Refuses to replay a queue bound to a different user id, drops entries older
 * than 30 days with a toast, and stops at the first transient failure.
 */
export async function sendOfflineEdits(userId?: string | null, now = Date.now()): Promise<SendResult> {
  const activeUserId =
    userId !== undefined
      ? userId
      : (await supabase.auth?.getSession?.())?.data?.session?.user?.id ?? null;

  const raw = readRawOfflineEdits();
  if (activeUserId && raw.userId && raw.userId !== activeUserId) {
    return { sent: 0, refused: 0 };
  }

  const { edits, expired } = pruneExpiredOfflineEdits(raw, now);
  if (expired > 0) {
    writeOfflineEdits(edits);
    toast.info(`Dropped ${expired} offline watchlist ${expired === 1 ? 'edit' : 'edits'} older than 30 days.`);
  }

  const settled = empty();
  const result: SendResult = expired > 0 ? { sent: 0, refused: 0, expired } : { sent: 0, refused: 0 };
  const settle = (error: WriteError | null, count: number) => {
    if (error) result.refused += count;
    else result.sent += count;
  };
  try {
    for (const group of groupWatches(edits.watched)) {
      const [, first] = group[0];
      const { error } = await supabase.rpc('set_watched', {
        p_kind: first.kind,
        p_ids: group.map(([, entry]) => entry.id),
        p_watched: first.watched,
        p_when: first.when,
        p_at: first.at,
      });
      if (error && !refusedForGood(error)) return result;
      for (const [key, entry] of group) settled.watched[key] = entry;
      settle(error, group.length);
    }
    for (const [key, entry] of Object.entries(edits.ratings)) {
      const { error } = await saveRating(entry.target, entry.rating);
      if (error && !refusedForGood(error)) return result;
      settled.ratings[key] = entry;
      settle(error, 1);
    }
    return result;
  } finally {
    writeOfflineEdits(withoutSettled(readRawOfflineEdits(), settled));
  }
}
