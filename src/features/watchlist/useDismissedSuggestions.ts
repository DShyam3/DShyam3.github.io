import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { useAuth } from '@/contexts/AuthContext';
import { discoveryKey, type DiscoveryMedia } from './discovery';
import {
  SKIP_MS,
  answersHandover,
  hiddenFromSuggestionKeys,
  isDismissReason,
  isDismissSource,
  mergeAnswers,
  nextSkipExpiry,
  notInterestedKeys,
  parseStoredAnswers,
  titleFacts,
  type DismissalAnswer,
  type DismissReason,
  type DismissSource,
} from './discovery-answers';

/** A title being answered, with whatever TMDB facts the caller has. */
export interface AnswerTarget {
  media: DiscoveryMedia;
  id: number;
  genre_ids?: readonly number[] | null;
  original_language?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
}

const ANSWERS_KEY = 'watchlist-discovery-answers-v2';
/** Bare keys, all Not interested; read once and folded into the list above. */
const LEGACY_DISMISSED_KEY = 'watchlist-discovery-dismissed-v1';
const DISMISSED_QUERY_KEY = ['watchlist', 'dismissed-suggestions'] as const;

const readJson = (key: string): unknown => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};
function writeAnswers(answers: ReadonlyMap<string, DismissalAnswer>) {
  try {
    if (answers.size > 0) localStorage.setItem(ANSWERS_KEY, JSON.stringify([...answers]));
    else localStorage.removeItem(ANSWERS_KEY);
  } catch { /* Still works for this visit. */ }
  // On its own: if the write above fails, the old list must still go, or
  // every load would read its keys again as new answers.
  try { localStorage.removeItem(LEGACY_DISMISSED_KEY); } catch { /* Nothing more to do. */ }
}
function readAnswers(): Map<string, DismissalAnswer> {
  const legacy = readJson(LEGACY_DISMISSED_KEY);
  const answers = parseStoredAnswers(readJson(ANSWERS_KEY), legacy, new Date().toISOString());
  if (legacy !== null) writeAnswers(answers);
  return answers;
}

export const dismissedSuggestionsQuery = {
  queryKey: DISMISSED_QUERY_KEY,
  staleTime: 5 * 60 * 1000,
  retry: false,
  queryFn: async () => {
    // Keep the same cutoff across pages and retries so expiry cannot shift offsets.
    const cutoff = new Date(Date.now() - SKIP_MS).toISOString();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('watchlist_dismissed_suggestions')
      .select('id, media, tmdb_id, reason, source, answered_at, genre_ids, original_language, release_year', { count: 'exact' })
      .or(`reason.eq.not_interested,answered_at.gt.${cutoff}`)
      .order('id', { ascending: true })
      .range(from, to), (row) => String(row.id));
    if (error) throw new Error(error.message);
    // A plain array, not a Map: TanStack Query keeps an unchanged result's
    // identity only for plain data, and the handover effect below re-runs
    // whenever the result's identity changes.
    return data.map((row): [string, DismissalAnswer] => {
      const facts = titleFacts({
        genre_ids: row.genre_ids,
        original_language: row.original_language,
        year: row.release_year,
      });
      return [discoveryKey(row.media as DiscoveryMedia, row.tmdb_id), {
        reason: isDismissReason(row.reason) ? row.reason : 'not_interested',
        source: isDismissSource(row.source) ? row.source : 'unknown',
        answeredAt: row.answered_at,
        ...(facts ? { facts } : {}),
      }];
    });
  },
};

/**
 * Titles turned down in Discover, as `media:tmdbId` keys with why and where:
 * this browser's copy plus, once it is reachable, the owner's table shared
 * across devices. See `DismissReason` for what each answer hides.
 */
export function useDismissedSuggestions() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [localAnswers, setLocalAnswers] = useState(readAnswers);

  // The owner's answers, shared across devices. If the read fails the
  // browser copy carries on.
  const remote = useQuery(dismissedSuggestionsQuery);
  const ownerSynced = isAdmin && remote.isSuccess;
  // Read, failed, or paused offline and left to the browser copy: what
  // Discover's taste profile waits for before it is built.
  const answersSettled = remote.status !== 'pending' || remote.fetchStatus === 'paused';
  const remoteAnswers = useMemo(() => (remote.data ? new Map(remote.data) : undefined), [remote.data]);
  // Where both copies have a title, the stronger answer wins (see `outranks`).
  const answers = useMemo(() => mergeAnswers(remoteAnswers ?? new Map(), localAnswers), [remoteAnswers, localAnswers]);
  const notInterested = useMemo(() => notInterestedKeys(answers), [answers]);
  const [now, setNow] = useState(Date.now);
  const hiddenFromSuggestions = useMemo(() => hiddenFromSuggestionKeys(answers, now), [answers, now]);
  useEffect(() => {
    const next = nextSkipExpiry(answers, now);
    if (!Number.isFinite(next)) return;
    // A clock ahead on another device can exceed the browser's timer range.
    const delay = Math.max(0, Math.min(next - Date.now(), 2_147_483_647));
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [answers, now]);

  // Once the owner's table is reachable, this browser's own answers move
  // into it, so a reset on one device clears them on every device.
  // An answer stays in the browser copy until a read confirms it or its skip expires.
  const sendingRef = useRef(new Set<string>());
  // Writes still in flight, so a reset can wait for them: a write landing
  // after the reset's delete would bring its rows back.
  const writesRef = useRef(new Set<Promise<unknown>>());
  useEffect(() => {
    if (!ownerSynced || localAnswers.size === 0) return;
    const { release, send } = answersHandover(localAnswers, remoteAnswers, sendingRef.current);
    if (release.size > 0) {
      setLocalAnswers((prev) => {
        // Only an answer unchanged since this pass looked: one given since
        // is not what the table confirmed.
        const next = new Map([...prev].filter(([key, answer]) => !(release.has(key) && answer === localAnswers.get(key))));
        writeAnswers(next);
        return next;
      });
    }
    if (send.length === 0) return;
    const keys = send.map((row) => discoveryKey(row.media, row.tmdb_id));
    for (const key of keys) sendingRef.current.add(key);
    // The table's trigger keeps whichever answer outranks the other: a skip
    // given again restarts its timer, and Not interested outranks a skip.
    const write = Promise.resolve(supabase.from('watchlist_dismissed_suggestions').upsert(send, { onConflict: 'media,tmdb_id' })
      .then(({ error }) => {
        for (const key of keys) sendingRef.current.delete(key);
        // Re-read, cancelling any read that started before this write; the
        // next pass releases what the fresh read confirms. On an error the
        // answers stay in the browser and go on the next visit.
        if (!error) void queryClient.invalidateQueries({ queryKey: DISMISSED_QUERY_KEY });
      }));
    writesRef.current.add(write);
    void write.finally(() => { writesRef.current.delete(write); });
  }, [ownerSynced, localAnswers, remoteAnswers, queryClient]);

  // Kept in the browser first, so it holds even if the table write fails;
  // the effect above moves it into the table for the owner.
  const dismissMany = (
    items: ReadonlyArray<AnswerTarget>,
    reason: DismissReason,
    source: DismissSource,
  ) => {
    if (items.length === 0) return;
    const answeredAt = new Date().toISOString();
    const batch = new Map<string, DismissalAnswer>();
    for (const item of items) {
      const facts = titleFacts(item);
      batch.set(discoveryKey(item.media, item.id), { reason, source, answeredAt, ...(facts ? { facts } : {}) });
    }
    setLocalAnswers((prev) => {
      const next = mergeAnswers(prev, batch);
      writeAnswers(next);
      return next;
    });
  };
  const undismiss = async (media: DiscoveryMedia, id: number) => {
    const key = discoveryKey(media, id);
    setLocalAnswers((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      writeAnswers(next);
      return next;
    });
    if (!ownerSynced) return;
    await Promise.allSettled([...writesRef.current]);
    const { error } = await supabase
      .from('watchlist_dismissed_suggestions')
      .delete()
      .eq('media', media)
      .eq('tmdb_id', id);
    await queryClient.invalidateQueries({ queryKey: DISMISSED_QUERY_KEY });
    if (error) throw new Error(error.message);
  };
  // Visitors can only reset their own browser's answers; the owner's table
  // is theirs alone to clear.
  const resetDismissed = async () => {
    setLocalAnswers(new Map());
    writeAnswers(new Map());
    if (ownerSynced) {
      await Promise.allSettled([...writesRef.current]);
      const { error } = await supabase.from('watchlist_dismissed_suggestions').delete().gt('id', 0);
      await queryClient.invalidateQueries({ queryKey: DISMISSED_QUERY_KEY });
      if (error) throw new Error(error.message);
    }
  };
  const resettableMap = useMemo(
    () => (ownerSynced ? answers : localAnswers),
    [ownerSynced, answers, localAnswers],
  );
  const resettableNotInterested = useMemo(
    () => notInterestedKeys(resettableMap).size,
    [resettableMap],
  );
  const resettableActiveSkips = useMemo(
    () => Math.max(0, hiddenFromSuggestionKeys(resettableMap, now).size - resettableNotInterested),
    [resettableMap, resettableNotInterested, now],
  );
  const resettable = resettableNotInterested + resettableActiveSkips;

  return {
    answers,
    answersSettled,
    notInterested,
    hiddenFromSuggestions,
    dismissMany,
    undismiss,
    resetDismissed,
    resettable,
    resettableNotInterested,
    resettableActiveSkips,
    ownerSynced,
  };
}

/**
 * The titles marked Not interested, for lists that mark such a title rather
 * than drop it. Empty unless a page provides it.
 */
export const DismissedContext = createContext<ReadonlySet<string>>(new Set());
export const useDismissedKeys = () => useContext(DismissedContext);
